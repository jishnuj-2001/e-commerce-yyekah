import { Injectable, Logger, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { timingSafeEqual } from 'crypto';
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
  RvpStatus,
} from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { InventoryService } from '../inventory/inventory.service';
import { InwardService } from '../inventory/inward.service';
import { NotificationsService } from '../notifications/notifications.service';
import { ORDER_EMAIL_COPY } from '../notifications/email-layout';
import { remainingRefundablePaise } from '../orders/refund-remaining.util';
import { packLineShippableQty } from '../orders/pack-line.util';
import {
  allocatePackRefund,
  formatRefundBreakupText,
  loadQualifyingProductIdsForRefund,
} from '../orders/pack-refund.util';
import { rollupOrderStatusFromPacks } from '../orders/order-status-rollup.util';
import { DelhiveryApiService } from './delhivery-api.service';

export type DelhiveryStatusBlock = {
  Status?: string;
  StatusDateTime?: string;
  StatusType?: string;
  StatusLocation?: string;
  Instructions?: string;
  StatusCode?: string;
};

export type DelhiveryScanDetail = {
  Scan?: string;
  ScanType?: string;
  ScanDateTime?: string;
  StatusDateTime?: string;
  ScannedLocation?: string;
  Instructions?: string;
  StatusCode?: string;
};

export type DelhiveryShipmentBlock = {
  AWB?: string;
  Status?: DelhiveryStatusBlock;
  Scans?: Array<{ ScanDetail?: DelhiveryScanDetail } | DelhiveryScanDetail>;
  PickUpDate?: string;
  ReferenceNo?: string;
  NSLCode?: string;
  Sortcode?: string;
};

export type DelhiveryScanPayload = {
  Shipment?: DelhiveryShipmentBlock;
  ShipmentData?: Array<{ Shipment?: DelhiveryShipmentBlock }>;
};

/** Real collect / move — not Manifested, Not Picked, or hub Pending. */
function isCollectOrMoveScan(status: string, pickedUpAt?: string | null): boolean {
  const lower = status.toLowerCase();
  if (
    lower.includes('not picked') ||
    lower.includes('not-picked') ||
    lower.includes('manifest')
  ) {
    return false;
  }
  if (lower === 'pending' || lower.includes('pending')) {
    return false;
  }
  if (
    /\bpicked up\b/.test(lower) ||
    lower === 'pickedup' ||
    lower.includes('in transit') ||
    lower.includes('transit') ||
    lower.includes('dispatched')
  ) {
    return true;
  }
  return Boolean(pickedUpAt?.trim());
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return v && typeof v === 'object' && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : null;
}

function shipmentBlocksFromUnknown(raw: unknown): DelhiveryShipmentBlock[] {
  const obj = asRecord(raw);
  if (!obj) return [];
  const out: DelhiveryShipmentBlock[] = [];
  const direct = asRecord(obj.Shipment);
  if (direct) out.push(direct as DelhiveryShipmentBlock);
  const data = obj.ShipmentData;
  if (Array.isArray(data)) {
    for (const row of data) {
      const ship = asRecord(asRecord(row)?.Shipment) ?? asRecord(row);
      if (ship && (ship.AWB || ship.Status || ship.Scans)) {
        out.push(ship as DelhiveryShipmentBlock);
      }
    }
  }
  return out;
}

function scanDetailOf(
  sc: { ScanDetail?: DelhiveryScanDetail } | DelhiveryScanDetail,
): DelhiveryScanDetail {
  if (sc && typeof sc === 'object' && 'ScanDetail' in sc && sc.ScanDetail) {
    return sc.ScanDetail;
  }
  return sc as DelhiveryScanDetail;
}

/** Flatten live push + Track API shapes into one Status payload per scan. */
export function expandDelhiveryTrackingBody(raw: unknown): DelhiveryScanPayload[] {
  const chunks = Array.isArray(raw) ? raw : [raw];
  const out: DelhiveryScanPayload[] = [];
  for (const chunk of chunks) {
    let blocks = shipmentBlocksFromUnknown(chunk);
    const rec = asRecord(chunk);
    if (!blocks.length && rec?.AWB) {
      blocks = [rec as DelhiveryShipmentBlock];
    }
    for (const ship of blocks) {
      const awb = ship.AWB?.trim();
      if (!awb) continue;
      const scans = Array.isArray(ship.Scans) ? ship.Scans : [];
      for (const sc of scans) {
        const d = scanDetailOf(sc);
        const status = (d.Scan || d.StatusCode || '').trim();
        if (!status) continue;
        out.push({
          Shipment: {
            AWB: awb,
            Status: {
              Status: status,
              StatusType: d.ScanType,
              StatusDateTime: d.ScanDateTime || d.StatusDateTime,
              StatusLocation: d.ScannedLocation,
              Instructions: d.Instructions,
              StatusCode: d.StatusCode,
            },
          },
        });
      }
      const st = ship.Status?.Status?.trim();
      if (st) {
        out.push({
          Shipment: {
            AWB: awb,
            Status: ship.Status,
          },
        });
      }
    }
  }
  return out;
}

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
  private readonly hydrateAt = new Map<string, number>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly inventory: InventoryService,
    private readonly inward: InwardService,
    private readonly config: ConfigService,
    private readonly delhiveryApi: DelhiveryApiService,
  ) {}

  webhookTokenConfigured(): string {
    return this.config.get<string>('DELHIVERY_WEBHOOK_TOKEN')?.trim() || '';
  }

  assertWebhookToken(provided?: string | null) {
    const expected = this.webhookTokenConfigured();
    if (!expected) return;
    const got = (provided || '').trim();
    const a = Buffer.from(expected);
    const b = Buffer.from(got);
    if (a.length !== b.length || !got || !timingSafeEqual(a, b)) {
      throw new UnauthorizedException('Invalid tracking webhook token');
    }
  }

  private liveHydrateEnabled() {
    const provider = (
      this.config.get<string>('SHIPPING_PROVIDER') || 'simulator'
    ).toLowerCase();
    if (provider !== 'delhivery') return false;
    const sim = (
      this.config.get<string>('DELHIVERY_SIM_AFTER_PICKUP') || 'false'
    ).toLowerCase();
    return sim !== 'true' && sim !== '1' && sim !== 'yes';
  }

  async ingestRawBody(
    raw: unknown,
    source: 'webhook' | 'sim' | 'manual' = 'webhook',
  ) {
    const payloads = expandDelhiveryTrackingBody(raw);
    if (!payloads.length) {
      return [{ ok: false as const, reason: 'missing_awb_or_status' as const }];
    }
    const results = [];
    for (const payload of payloads) {
      results.push(await this.ingestDelhiveryPayload(payload, source));
    }
    return results;
  }

  async hydrateAwb(awb: string, force = false) {
    const code = awb.trim();
    if (!code || !this.liveHydrateEnabled()) {
      return { ok: false as const, skipped: true as const };
    }
    const now = Date.now();
    const prev = this.hydrateAt.get(code) ?? 0;
    if (!force && now - prev < 3 * 60 * 1000) {
      return { ok: true as const, throttled: true as const };
    }
    this.hydrateAt.set(code, now);
    const json = await this.delhiveryApi.trackAwb(code);
    if (!json) return { ok: false as const, reason: 'track_failed' as const };
    const results = await this.ingestRawBody(json, 'manual');
    return { ok: true as const, results };
  }

  async hydrateOrderShipments(orderId: string) {
    if (!this.liveHydrateEnabled()) return;
    const shipments = await this.prisma.shipment.findMany({
      where: {
        orderId,
        awbCode: { not: null },
        status: { not: ShipmentStatus.CANCELLED },
      },
      select: { awbCode: true, fulfillmentPack: { select: { status: true } } },
    });
    for (const s of shipments) {
      const packStatus = s.fulfillmentPack?.status;
      if (
        packStatus === 'DELIVERED' ||
        packStatus === 'EXCEPTION' ||
        packStatus === 'CANCELLED'
      ) {
        continue;
      }
      if (s.awbCode) {
        await this.hydrateAwb(s.awbCode).catch((e) => {
          this.logger.warn(
            `Track hydrate ${s.awbCode}: ${(e as Error).message}`,
          );
        });
      }
    }
  }

  /**
   * Live + sim RVP: AWB lives on SupportTicket. Intermediate scans → IN_TRANSIT.
   * Delivered (DL) → RECEIVED + Inventory Inward (warehouse QA), same as production.
   */
  private async ingestReverseAwbScan(params: {
    awb: string;
    statusBlock: DelhiveryStatusBlock;
    source: 'webhook' | 'sim' | 'manual';
  }) {
    const { awb, statusBlock } = params;
    const status = statusBlock.Status!.trim();
    const statusType = statusBlock.StatusType?.trim() || null;
    const lower = status.toLowerCase();
    const isDelivered =
      statusType === 'DL' ||
      lower === 'delivered' ||
      lower.includes('delivered');
    const instructions = (statusBlock.Instructions || '').toLowerCase();
    const isPickupFailed =
      !isDelivered &&
      (lower.includes('pickup fail') ||
        lower.includes('failed') ||
        (lower.includes('cancelled') && lower.includes('pickup')) ||
        instructions.includes('pickup failed') ||
        instructions.includes('cancelled by courier'));

    const ticket = await this.prisma.supportTicket.findFirst({
      where: { returnLabelAwb: awb, type: SupportTicketType.RETURN },
      orderBy: { updatedAt: 'desc' },
    });
    if (!ticket) {
      this.logger.warn(`Scan for unknown AWB ${awb}`);
      return { ok: false, reason: 'shipment_not_found' as const };
    }

    const scannedAt = statusBlock.StatusDateTime
      ? new Date(statusBlock.StatusDateTime)
      : new Date();
    const idempotencyKey = `delhivery-rvp:${awb}:${status}:${statusType || ''}:${Number.isNaN(scannedAt.getTime()) ? 'now' : scannedAt.toISOString()}`;
    try {
      await this.prisma.processedWebhookEvent.create({
        data: { id: idempotencyKey, source: 'delhivery' },
      });
    } catch {
      return { ok: true, duplicate: true, rvp: true, ticketId: ticket.id };
    }

    if (isPickupFailed) {
      if (
        ticket.rvpStatus === RvpStatus.DELIVERED_TO_WAREHOUSE ||
        ticket.rvpStatus === RvpStatus.CANCELLED
      ) {
        return { ok: true, rvpFailed: true, already: true, ticketId: ticket.id };
      }
      if (ticket.rvpStatus !== RvpStatus.FAILED) {
        await this.prisma.supportTicket.update({
          where: { id: ticket.id },
          data: { rvpStatus: RvpStatus.FAILED },
        });
        await this.prisma.supportTicketMessage.create({
          data: {
            ticketId: ticket.id,
            authorKind: TicketMessageAuthor.SYSTEM,
            body: `Reverse pickup failed (${status}${statusBlock.StatusLocation ? ` · ${statusBlock.StatusLocation}` : ''}). Retry RVP or ask the customer to self-ship.`,
          },
        });
      }
      return { ok: true, rvpFailed: true, ticketId: ticket.id, status };
    }

    if (!isDelivered) {
      if (
        ticket.status === SupportTicketStatus.AWAITING_SHIPMENT &&
        ticket.rvpStatus !== RvpStatus.DELIVERED_TO_WAREHOUSE &&
        ticket.rvpStatus !== RvpStatus.CANCELLED &&
        ticket.rvpStatus !== RvpStatus.FAILED
      ) {
        const firstTransit = ticket.rvpStatus === RvpStatus.CREATED;
        await this.prisma.supportTicket.update({
          where: { id: ticket.id },
          data: { rvpStatus: RvpStatus.IN_TRANSIT },
        });
        if (firstTransit) {
          await this.prisma.supportTicketMessage.create({
            data: {
              ticketId: ticket.id,
              authorKind: TicketMessageAuthor.SYSTEM,
              body: `Reverse pickup in transit (${status}${statusBlock.StatusLocation ? ` · ${statusBlock.StatusLocation}` : ''}).`,
            },
          });
        }
      }
      return { ok: true, rvpInTransit: true, ticketId: ticket.id, status };
    }

    const claimed = await this.prisma.supportTicket.updateMany({
      where: {
        id: ticket.id,
        type: SupportTicketType.RETURN,
        status: SupportTicketStatus.AWAITING_SHIPMENT,
      },
      data: {
        status: SupportTicketStatus.RECEIVED,
        receivedAt: new Date(),
        rvpStatus: RvpStatus.DELIVERED_TO_WAREHOUSE,
      },
    });
    if (claimed.count === 0) {
      return { ok: true, rvpReceived: true, already: true, ticketId: ticket.id };
    }
    await this.prisma.supportTicketMessage.create({
      data: {
        ticketId: ticket.id,
        authorKind: TicketMessageAuthor.SYSTEM,
        body: 'Reverse shipment delivered to warehouse (tracking). Awaiting inspection.',
      },
    });
    try {
      await this.inward.ensureReturnInward(ticket.id);
    } catch (e) {
      await this.prisma.supportTicketMessage.create({
        data: {
          ticketId: ticket.id,
          authorKind: TicketMessageAuthor.SYSTEM,
          body: `Could not auto-create inward: ${(e as Error).message}`,
        },
      });
    }
    const full = await this.prisma.supportTicket.findUnique({
      where: { id: ticket.id },
      include: { user: true, order: true },
    });
    const to =
      full?.user.emailVerifiedAt && full.user.email
        ? full.user.email.trim().toLowerCase()
        : null;
    if (to && full) {
      void this.notifications
        .sendSupportStatus({
          to,
          ticketNumber: full.ticketNumber,
          orderNumber: full.order.orderNumber,
          event: 'SUPPORT_RECEIVED',
          summary:
            'We received your return at the warehouse. Next is inspection, then refund if approved.',
        })
        .catch(() => {});
    }
    return { ok: true, rvpReceived: true, ticketId: ticket.id };
  }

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
      return this.ingestReverseAwbScan({
        awb,
        statusBlock,
        source,
      });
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
    const pickedUpAt = ship?.PickUpDate?.trim() || null;
    const isInTransit = isCollectOrMoveScan(status, pickedUpAt);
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
      let markedDelivered = false;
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
            markedDelivered = true;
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
      if (markedDelivered && order.email) {
        void this.notifications
          .sendOrderDelivered({
            email: order.email,
            orderNumber: order.orderNumber,
            trackingNumber: order.trackingNumber || awb,
            packLabel:
              multi && shipment.fulfillmentPackId
                ? (() => {
                    const seq = packs.find(
                      (p) => p.id === shipment.fulfillmentPackId,
                    )?.sequence;
                    return seq
                      ? `Pack ${String.fromCharCode(64 + seq)}`
                      : null;
                  })()
                : null,
          })
          .catch((e) =>
            this.logger.warn(
              `Delivered email failed for ${order.orderNumber}: ${(e as Error).message}`,
            ),
          );
      }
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
            packLabel:
              multi && shipment.fulfillmentPackId
                ? (() => {
                    const seq = packs.find(
                      (p) => p.id === shipment.fulfillmentPackId,
                    )?.sequence;
                    return seq
                      ? `Pack ${String.fromCharCode(64 + seq)}`
                      : null;
                  })()
                : null,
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
                    productId: true,
                    productName: true,
                    size: true,
                    unitPaise: true,
                    quantity: true,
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
        .filter((l) => l.orderItem.variantId && packLineShippableQty(l) > 0)
        .map((l) => ({
          variantId: l.orderItem.variantId as string,
          quantity: packLineShippableQty(l),
        })) ?? [];

    const orderFull = await this.prisma.order.findUnique({
      where: { id: order.id },
      include: { items: true },
    });
    const orderItems = orderFull?.items ?? [];
    const orderMerchandisePaise = orderItems.reduce(
      (s, i) => s + i.unitPaise * i.quantity,
      0,
    );
    const cartProductIds = orderItems
      .map((i) => i.productId)
      .filter((id): id is string => Boolean(id));
    const qualifyingProductIds = await loadQualifyingProductIdsForRefund(
      this.prisma,
      orderFull?.couponCode,
      cartProductIds,
    );
    const packLabel = pack
      ? `Pack ${pack.sequence} (${pack.warehouse.code})`
      : 'Shipment';
    const breakup = pack
      ? allocatePackRefund({
          packLabel,
          couponCode: orderFull?.couponCode,
          orderDiscountPaise: orderFull?.discountPaise ?? 0,
          orderMerchandisePaise,
          shippingPaise: pack.shippingPaise,
          lines: pack.lines
            .map((l) => ({
              productName: l.orderItem.productName,
              size: l.orderItem.size,
              quantity: packLineShippableQty(l),
              unitPaise: l.orderItem.unitPaise,
              productId: l.orderItem.productId,
            }))
            .filter((l) => l.quantity > 0),
          orderLines: orderItems.map((i) => ({
            productId: i.productId,
            unitPaise: i.unitPaise,
            quantity: i.quantity,
          })),
          qualifyingProductIds,
        })
      : {
          packLabel,
          couponCode: orderFull?.couponCode ?? null,
          merchandiseGrossPaise: order.totalPaise,
          discountSharePaise: 0,
          merchandiseNetPaise: order.totalPaise,
          shippingPaise: 0,
          totalPaise: order.totalPaise,
          lines: [],
        };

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
    const capped = Math.min(breakup.totalPaise, remaining);
    if (capped <= 0) {
      return { ok: true, rto: true, skipped: 'nothing_refundable' as const };
    }
    const breakupForStore =
      capped === breakup.totalPaise
        ? breakup
        : { ...breakup, totalPaise: capped };

    const n = await this.prisma.supportTicket.count();
    const ticketNumber = `TKT-RTO-${String(n + 1).padStart(5, '0')}`;

    const ticketId = await this.prisma.$transaction(async (tx) => {
      if (stockLines.length) {
        await this.inventory.restock(
          tx,
          stockLines,
          pack?.warehouseId ?? shipment.warehouseId,
        );
        const restockWh = pack?.warehouseId ?? shipment.warehouseId;
        for (const line of stockLines) {
          await tx.inventoryAdjustment.create({
            data: {
              variantId: line.variantId,
              warehouseId: restockWh,
              delta: line.quantity,
              reason: 'rto',
              note: `RTO restock · AWB ${awb}`,
            },
          });
        }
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
          refundBreakupJson: breakupForStore as unknown as Prisma.InputJsonValue,
          refundSource: RefundTicketSource.RTO,
          marketId: order.marketId,
        },
      });
      await tx.supportTicketMessage.create({
        data: {
          ticketId: ticket.id,
          authorKind: TicketMessageAuthor.SYSTEM,
          body: `Forward shipment returned to origin (RTO). Inventory restocked. Refund ${formatRefundBreakupText(breakupForStore)} awaiting Finance · ${ticketNumber}.`,
        },
      });
      const nextRefundTotal =
        (order.refundStatus === RefundStatus.NONE
          ? 0
          : order.refundAmountPaise ?? 0) + capped;
      const packs = await tx.fulfillmentPack.findMany({
        where: { orderId: order.id },
        select: { status: true },
      });
      const nextStatus = rollupOrderStatusFromPacks(packs, order.status);
      await tx.order.update({
        where: { id: order.id },
        data: {
          status: nextStatus,
          refundStatus: RefundStatus.PENDING,
          refundAmountPaise: nextRefundTotal,
        },
      });
      await tx.orderStatusEvent.create({
        data: {
          orderId: order.id,
          status: nextStatus,
          note: `RTO · AWB ${awb} · refund ticket ${ticketNumber}`,
        },
      });
      return ticket.id;
    });

    this.logger.log(`RTO handled for AWB ${awb} → ticket ${ticketId}`);

    const shopper = await this.prisma.user.findUnique({
      where: { id: order.userId },
      select: { email: true, emailVerifiedAt: true },
    });
    const to =
      shopper?.emailVerifiedAt && shopper.email
        ? shopper.email.trim().toLowerCase()
        : null;
    if (to) {
      void this.notifications
        .sendOrderCouldntShip({
          email: to,
          orderNumber: order.orderNumber,
          kind: 'pack_fail',
          lead: ORDER_EMAIL_COPY.rtoLead,
        })
        .catch((e) =>
          this.logger.warn(
            `RTO couldn’t-ship email failed for ${order.orderNumber}: ${(e as Error).message}`,
          ),
        );
    }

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

  async getShipmentWithScans(
    orderIdOrNumber: string,
    packId?: string | null,
  ) {
    const order = await this.prisma.order.findFirst({
      where: {
        OR: [{ id: orderIdOrNumber }, { orderNumber: orderIdOrNumber }],
      },
    });
    if (!order) throw new NotFoundException('Order not found');
    const shipment = await this.prisma.shipment.findFirst({
      where: {
        orderId: order.id,
        ...(packId ? { fulfillmentPackId: packId } : {}),
      },
      orderBy: { createdAt: 'desc' },
      include: {
        scans: { orderBy: { scannedAt: 'asc' } },
      },
    });
    if (!shipment) throw new NotFoundException('Shipment not found');
    return shipment;
  }
}
