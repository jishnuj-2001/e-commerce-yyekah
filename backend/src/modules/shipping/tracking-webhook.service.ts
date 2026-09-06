import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import {
  FulfillmentPackStatus,
  OrderStatus,
  Prisma,
  RefundStatus,
  RefundTicketSource,
  ShipmentStatus,
  SupportTicketCategory,
  SupportTicketStatus,
  SupportTicketType,
  TicketMessageAuthor,
} from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { InventoryService } from '../inventory/inventory.service';
import { NotificationsService } from '../notifications/notifications.service';
import { remainingRefundablePaise } from '../orders/refund-remaining.util';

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
    private readonly inventory: InventoryService,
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
      // Reverse / RVP AWBs are stored on SupportTicket, not Shipment
      const status = statusBlock.Status.trim();
      const statusType = statusBlock.StatusType?.trim() || null;
      const lower = status.toLowerCase();
      const isDelivered =
        statusType === 'DL' ||
        lower === 'delivered' ||
        lower.includes('delivered');
      if (isDelivered) {
        const ticket = await this.prisma.supportTicket.findFirst({
          where: {
            returnLabelAwb: awb,
            type: 'RETURN',
            status: 'AWAITING_SHIPMENT',
          },
        });
        if (ticket) {
          await this.prisma.supportTicket.update({
            where: { id: ticket.id },
            data: {
              status: 'RECEIVED',
              receivedAt: new Date(),
              rvpStatus: 'DELIVERED_TO_WAREHOUSE',
            },
          });
          await this.prisma.supportTicketMessage.create({
            data: {
              ticketId: ticket.id,
              authorKind: 'SYSTEM',
              body: 'Reverse shipment delivered to warehouse (tracking). Awaiting inspection.',
            },
          });
          return { ok: true, rvpReceived: true, ticketId: ticket.id };
        }
      }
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
    const isRto =
      statusType === 'RT' ||
      lower.includes('rto') ||
      lower.includes('returned to origin') ||
      lower.includes('return to origin');

    if (isRto) {
      return this.handleForwardRto({
        shipment,
        order,
        awb,
        instructions,
      });
    }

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
    } else if (
      isInTransit &&
      (order.status === OrderStatus.PACKED ||
        order.status === OrderStatus.CONFIRMED ||
        order.status === OrderStatus.PARTIALLY_SHIPPED)
    ) {
      const nextStatus =
        multi && !allShipped
          ? OrderStatus.PARTIALLY_SHIPPED
          : OrderStatus.SHIPPED;
      await this.prisma.$transaction(async (tx) => {
        await tx.shipment.update({
          where: { id: shipment.id },
          data: { status: ShipmentStatus.SHIPPED },
        });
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
      if (nextStatus === OrderStatus.SHIPPED && order.email) {
        void this.notifications
          .sendOrderShipped({
            email: order.email,
            orderNumber: order.orderNumber,
            trackingNumber: order.trackingNumber || awb,
            courier: order.courier || shipment.courierName || 'Delhivery',
          })
          .catch((e) =>
            this.logger.warn(
              `Ship email failed for ${order.orderNumber}: ${(e as Error).message}`,
            ),
          );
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

  /** Undelivered forward shipment → restock pack + Finance refund ticket. */
  private async handleForwardRto(params: {
    shipment: {
      id: string;
      fulfillmentPackId: string | null;
      warehouseId: string;
    };
    order: {
      id: string;
      orderNumber: string;
      status: OrderStatus;
      userId: string | null;
      email: string;
      totalPaise: number;
      refundStatus: RefundStatus;
      refundAmountPaise: number | null;
      marketId: string | null;
    };
    awb: string;
    instructions: string | null;
  }) {
    const { shipment, order, awb, instructions } = params;
    if (!order.userId) {
      this.logger.warn(`RTO for ${awb} but order has no userId`);
      return { ok: true, rto: true, skipped: 'no_user' as const };
    }

    const existing = await this.prisma.supportTicket.findFirst({
      where: {
        orderId: order.id,
        type: SupportTicketType.REFUND_REQUEST,
        refundSource: RefundTicketSource.RTO,
        status: {
          in: [
            SupportTicketStatus.OPEN,
            SupportTicketStatus.IN_PROGRESS,
            SupportTicketStatus.RESOLVED,
          ],
        },
        message: { contains: awb },
      },
    });
    if (existing) {
      return { ok: true, rto: true, duplicate: true, ticketId: existing.id };
    }

    const pack = shipment.fulfillmentPackId
      ? await this.prisma.fulfillmentPack.findUnique({
          where: { id: shipment.fulfillmentPackId },
          include: {
            lines: {
              include: {
                orderItem: {
                  select: {
                    variantId: true,
                    productName: true,
                    size: true,
                    unitPaise: true,
                  },
                },
              },
            },
            warehouse: { select: { id: true, code: true } },
          },
        })
      : null;

    const stockLines =
      pack?.lines
        .filter((l) => l.orderItem.variantId)
        .map((l) => ({
          variantId: l.orderItem.variantId as string,
          quantity: l.quantity,
        })) ?? [];

    let refundPaise = 0;
    if (pack) {
      for (const l of pack.lines) {
        refundPaise += l.orderItem.unitPaise * l.quantity;
      }
      refundPaise += pack.shippingPaise;
    } else {
      refundPaise = order.totalPaise;
    }

    const refundTickets = await this.prisma.supportTicket.findMany({
      where: { orderId: order.id },
      select: {
        id: true,
        type: true,
        status: true,
        refundAmountPaise: true,
        razorpayRefundId: true,
      },
    });
    const remaining = remainingRefundablePaise(order.totalPaise, refundTickets);
    const capped = Math.min(refundPaise, remaining);
    if (capped <= 0) {
      return { ok: true, rto: true, skipped: 'nothing_refundable' as const };
    }

    const n = await this.prisma.supportTicket.count();
    const ticketNumber = `TKT-RTO-${String(n + 1).padStart(5, '0')}`;
    const packLabel = pack
      ? `Pack ${pack.sequence} (${pack.warehouse.code})`
      : 'Shipment';

    const ticketId = await this.prisma.$transaction(async (tx) => {
      if (stockLines.length) {
        await this.inventory.restock(
          tx,
          stockLines,
          pack?.warehouseId ?? shipment.warehouseId,
        );
      }
      if (pack) {
        await tx.fulfillmentPack.update({
          where: { id: pack.id },
          data: {
            status: FulfillmentPackStatus.EXCEPTION,
            exceptionNote: `RTO · AWB ${awb}`,
          },
        });
      }
      await tx.shipment.update({
        where: { id: shipment.id },
        data: { status: ShipmentStatus.CANCELLED },
      });
      const ticket = await tx.supportTicket.create({
        data: {
          ticketNumber,
          userId: order.userId!,
          orderId: order.id,
          type: SupportTicketType.REFUND_REQUEST,
          category: SupportTicketCategory.DELIVERY_ISSUE,
          message: `${packLabel} RTO · AWB ${awb}${instructions ? ` · ${instructions}` : ''}`,
          status: SupportTicketStatus.OPEN,
          refundAmountPaise: capped,
          refundSource: RefundTicketSource.RTO,
          marketId: order.marketId,
        },
      });
      await tx.supportTicketMessage.create({
        data: {
          ticketId: ticket.id,
          authorKind: TicketMessageAuthor.SYSTEM,
          body: `Forward shipment returned to origin (RTO). Inventory restocked. Refund ₹${(capped / 100).toFixed(2)} awaiting Finance · ${ticketNumber}.`,
        },
      });
      const nextRefundTotal =
        (order.refundStatus === RefundStatus.NONE
          ? 0
          : order.refundAmountPaise ?? 0) + capped;
      await tx.order.update({
        where: { id: order.id },
        data: {
          refundStatus: RefundStatus.PENDING,
          refundAmountPaise: nextRefundTotal,
        },
      });
      await tx.orderStatusEvent.create({
        data: {
          orderId: order.id,
          status: order.status,
          note: `RTO · AWB ${awb} · refund ticket ${ticketNumber}`,
        },
      });
      return ticket.id;
    });

    this.logger.log(`RTO handled for AWB ${awb} → ticket ${ticketId}`);
    return { ok: true, rto: true, ticketId };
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
