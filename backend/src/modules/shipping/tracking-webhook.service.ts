import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { OrderStatus, Prisma, ShipmentStatus } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';

export type DelhiveryScanPayload = {
  Shipment?: {
    AWB?: string;
    Status?: {
      Status?: string;
      StatusDateTime?: string;
      StatusType?: string;
      StatusLocation?: string;
      Instructions?: string;
    };
    PickUpDate?: string;
    ReferenceNo?: string;
    NSLCode?: string;
    Sortcode?: string;
  };
};

export type ShipmentScanView = {
  status: string;
  statusType: string | null;
  location: string | null;
  instructions: string | null;
  at: string;
  source: string;
};

@Injectable()
export class TrackingWebhookService {
  private readonly logger = new Logger(TrackingWebhookService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  async ingestDelhiveryPayload(
    payload: DelhiveryScanPayload,
    source: 'webhook' | 'sim' | 'manual' = 'webhook',
  ) {
    const ship = payload.Shipment;
    const awb = ship?.AWB?.trim();
    const statusBlock = ship?.Status;
    if (!awb || !statusBlock?.Status) {
      return { ok: false, reason: 'missing_awb_or_status' as const };
    }

    const shipment = await this.prisma.shipment.findFirst({
      where: { awbCode: awb },
      orderBy: { createdAt: 'desc' },
      include: { order: true },
    });
    if (!shipment) {
      this.logger.warn(`Scan for unknown AWB ${awb}`);
      return { ok: false, reason: 'shipment_not_found' as const };
    }

    const scannedAt = statusBlock.StatusDateTime
      ? new Date(statusBlock.StatusDateTime)
      : new Date();
    const status = statusBlock.Status.trim();
    const statusType = statusBlock.StatusType?.trim() || null;
    const location = statusBlock.StatusLocation?.trim() || null;
    const instructions = statusBlock.Instructions?.trim() || null;

    const idempotencyKey = `delhivery:${awb}:${status}:${statusType || ''}:${scannedAt.toISOString()}`;
    try {
      await this.prisma.processedWebhookEvent.create({
        data: { id: idempotencyKey, source: 'delhivery' },
      });
    } catch {
      return { ok: true, duplicate: true, shipmentId: shipment.id };
    }

    await this.prisma.shipmentScan.create({
      data: {
        shipmentId: shipment.id,
        awbCode: awb,
        status,
        statusType,
        location,
        instructions,
        scannedAt: Number.isNaN(scannedAt.getTime()) ? new Date() : scannedAt,
        source,
        rawJson: payload as Prisma.InputJsonValue,
      },
    });

    const order = shipment.order;
    const lower = status.toLowerCase();
    const isDelivered =
      statusType === 'DL' ||
      lower === 'delivered' ||
      lower.includes('delivered');
    const isInTransit =
      statusType === 'UD' ||
      lower.includes('transit') ||
      lower.includes('dispatched') ||
      lower.includes('pending') ||
      lower.includes('manifest') ||
      lower.includes('picked') ||
      lower.includes('in transit');

    if (shipment.fulfillmentPackId) {
      if (isDelivered) {
        await this.prisma.fulfillmentPack.update({
          where: { id: shipment.fulfillmentPackId },
          data: { status: 'DELIVERED' },
        });
      } else if (isInTransit) {
        await this.prisma.fulfillmentPack.update({
          where: { id: shipment.fulfillmentPackId },
          data: { status: 'SHIPPED' },
        });
      }
    }

    const packs = await this.prisma.fulfillmentPack.findMany({
      where: { orderId: order.id },
    });
    const multi = packs.length > 1;
    const packDone = (s: string) =>
      s === 'SHIPPED' ||
      s === 'DELIVERED' ||
      s === 'CANCELLED' ||
      s === 'EXCEPTION';
    const packDeliveredOrClosed = (s: string) =>
      s === 'DELIVERED' || s === 'CANCELLED' || s === 'EXCEPTION';
    const allShipped =
      packs.length > 0 && packs.every((p) => packDone(p.status));
    const allDelivered =
      packs.length > 0 &&
      packs.every((p) => packDeliveredOrClosed(p.status));
    const someShipped = packs.some(
      (p) => p.status === 'SHIPPED' || p.status === 'DELIVERED',
    );

    if (isDelivered) {
      await this.prisma.$transaction(async (tx) => {
        await tx.shipment.update({
          where: { id: shipment.id },
          data: { status: ShipmentStatus.SHIPPED },
        });
        if (!multi || allDelivered) {
          if (
            order.status === OrderStatus.SHIPPED ||
            order.status === OrderStatus.PARTIALLY_SHIPPED
          ) {
            await tx.order.update({
              where: { id: order.id },
              data: {
                status: OrderStatus.DELIVERED,
                deliveredAt: new Date(),
              },
            });
            await tx.orderStatusEvent.create({
              data: {
                orderId: order.id,
                status: OrderStatus.DELIVERED,
                note: instructions || `Delivered · AWB ${awb}`,
              },
            });
          }
        } else if (someShipped) {
          await tx.order.update({
            where: { id: order.id },
            data: { status: OrderStatus.PARTIALLY_SHIPPED },
          });
          await tx.orderStatusEvent.create({
            data: {
              orderId: order.id,
              status: OrderStatus.PARTIALLY_SHIPPED,
              note: `Pack delivered · AWB ${awb} — other packs in progress`,
            },
          });
        }
      });
      if (!multi || allDelivered) {
        void this.notifications
          .sendOrderDelivered({
            email: order.email,
            orderNumber: order.orderNumber,
          })
          .catch(() => {});
      }
    } else if (
      isInTransit &&
      (order.status === OrderStatus.PACKED ||
        order.status === OrderStatus.CONFIRMED ||
        order.status === OrderStatus.PARTIALLY_SHIPPED)
    ) {
      await this.prisma.$transaction(async (tx) => {
        await tx.shipment.update({
          where: { id: shipment.id },
          data: { status: ShipmentStatus.SHIPPED },
        });
        const nextStatus =
          multi && !allShipped
            ? OrderStatus.PARTIALLY_SHIPPED
            : OrderStatus.SHIPPED;
        await tx.order.update({
          where: { id: order.id },
          data: {
            status: nextStatus,
            trackingNumber: order.trackingNumber || awb,
            courier: order.courier || shipment.courierName || 'Delhivery',
          },
        });
        await tx.orderStatusEvent.create({
          data: {
            orderId: order.id,
            status: nextStatus,
            note: `Shipped · AWB ${awb}${location ? ` · ${location}` : ''}${
              multi && !allShipped ? ' — more packs pending' : ''
            }`,
          },
        });
      });
      if (!multi || allShipped) {
        void this.notifications
          .sendOrderShipped({
            email: order.email,
            orderNumber: order.orderNumber,
            trackingNumber: order.trackingNumber || awb,
            courier: order.courier || shipment.courierName || 'Delhivery',
          })
          .catch(() => {});
      }
    } else if (
      isInTransit &&
      shipment.status !== ShipmentStatus.SHIPPED &&
      (order.status === OrderStatus.SHIPPED ||
        order.status === OrderStatus.PARTIALLY_SHIPPED)
    ) {
      await this.prisma.shipment.update({
        where: { id: shipment.id },
        data: { status: ShipmentStatus.SHIPPED },
      });
    }

    return { ok: true, shipmentId: shipment.id, awb, status };
  }

  async scansForOrder(orderId: string): Promise<ShipmentScanView[]> {
    const shipment = await this.prisma.shipment.findFirst({
      where: { orderId },
      orderBy: { createdAt: 'desc' },
      include: {
        scans: { orderBy: { scannedAt: 'asc' } },
      },
    });
    if (!shipment) return [];
    return shipment.scans.map((s) => ({
      status: s.status,
      statusType: s.statusType,
      location: s.location,
      instructions: s.instructions,
      at: s.scannedAt.toISOString(),
      source: s.source,
    }));
  }

  async getShipmentWithScans(orderIdOrNumber: string) {
    const order = await this.prisma.order.findFirst({
      where: {
        OR: [{ id: orderIdOrNumber }, { orderNumber: orderIdOrNumber }],
      },
    });
    if (!order) throw new NotFoundException('Order not found');
    const shipment = await this.prisma.shipment.findFirst({
      where: { orderId: order.id },
      orderBy: { createdAt: 'desc' },
      include: {
        scans: { orderBy: { scannedAt: 'asc' } },
      },
    });
    if (!shipment) throw new NotFoundException('Shipment not found');
    return shipment;
  }
}
