import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  FulfillmentPackStatus,
  OrderStatus,
  Prisma,
  RefundStatus,
  RefundTicketSource,
  SupportTicketCategory,
  SupportTicketStatus,
  SupportTicketType,
  TicketMessageAuthor,
} from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { InventoryService } from '../inventory/inventory.service';
import { AlertsService } from '../alerts/alerts.service';
import { EligibilityService } from './eligibility.service';
import { packLineShippableQty } from '../orders/pack-line.util';
import { remainingRefundablePaise } from '../orders/refund-remaining.util';
import { PromotionsService } from '../promotions/promotions.service';

/** Restock / release lines grouped by pack warehouse (multi-WH safe). */
export async function stockLinesByPackWarehouse(
  prisma: PrismaService | Prisma.TransactionClient,
  orderId: string,
  fulfillmentWarehouseId: string | null,
): Promise<
  { warehouseId: string | null; lines: { variantId: string; quantity: number }[] }[]
> {
  const packs = await prisma.fulfillmentPack.findMany({
    where: { orderId },
    include: {
      lines: {
        include: {
          orderItem: { select: { variantId: true, quantity: true } },
        },
      },
    },
  });

  if (packs.length === 0) {
    const items = await prisma.orderItem.findMany({
      where: { orderId, variantId: { not: null } },
      select: { variantId: true, quantity: true },
    });
    return [
      {
        warehouseId: fulfillmentWarehouseId,
        lines: items
          .filter((i) => i.variantId)
          .map((i) => ({
            variantId: i.variantId as string,
            quantity: i.quantity,
          })),
      },
    ];
  }

  const byWh = new Map<string, { variantId: string; quantity: number }[]>();
  for (const pack of packs) {
    if (
      pack.status === FulfillmentPackStatus.EXCEPTION ||
      pack.status === FulfillmentPackStatus.CANCELLED
    ) {
      continue;
    }
    const wh = pack.warehouseId || fulfillmentWarehouseId || 'PRIMARY';
    const list = byWh.get(wh) ?? [];
    for (const pi of pack.lines) {
      const vid = pi.orderItem?.variantId;
      if (!vid) continue;
      const qty = packLineShippableQty(pi);
      if (qty < 1) continue;
      const hit = list.find((l) => l.variantId === vid);
      if (hit) hit.quantity += qty;
      else list.push({ variantId: vid, quantity: qty });
    }
    byWh.set(wh, list);
  }
  return [...byWh.entries()].map(([wh, lines]) => ({
    warehouseId: wh === 'PRIMARY' ? fulfillmentWarehouseId : wh,
    lines,
  }));
}

@Injectable()
export class CancelWorkflowService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inventory: InventoryService,
    private readonly alerts: AlertsService,
    private readonly eligibility: EligibilityService,
    private readonly notifications: NotificationsService,
    private readonly promotions: PromotionsService,
  ) {}

  private profileEmail(
    user: { email: string | null; emailVerifiedAt?: Date | null } | null,
  ): string | null {
    if (!user?.emailVerifiedAt) return null;
    const u = user.email?.trim().toLowerCase();
    if (u && u.includes('@')) return u;
    return null;
  }

  private mailSupport(params: {
    userId: string;
    ticketNumber: string;
    orderNumber: string;
    event:
      | 'SUPPORT_TICKET_OPENED'
      | 'SUPPORT_REFUND_PENDING'
      | 'SUPPORT_RESOLVED'
      | 'SUPPORT_CLOSED';
    summary: string;
    subject: string;
  }) {
    void this.prisma.user
      .findUnique({
        where: { id: params.userId },
        select: { email: true, emailVerifiedAt: true },
      })
      .then((user) => {
        const to = this.profileEmail(user);
        if (!to) return;
        return this.notifications.sendSupportStatus({
          to,
          ticketNumber: params.ticketNumber,
          orderNumber: params.orderNumber,
          event: params.event,
          summary: params.summary,
          subject: params.subject,
        });
      })
      .catch(() => undefined);
  }

  private async nextTicketNumber(tx: Prisma.TransactionClient | PrismaService) {
    const n = await tx.supportTicket.count();
    return `TKT-${String(n + 1).padStart(5, '0')}`;
  }

  /**
   * Customer / staff request cancel.
   * Unpaid → release hold + CANCELLED immediately (no money).
   * Paid → CANCEL_REQUESTED + Support ticket (no Razorpay).
   */
  async requestCancel(params: {
    userId: string;
    orderNumber: string;
    reason?: string;
  }) {
    const user = await this.prisma.user.findUnique({
      where: { id: params.userId },
    });
    if (!user) throw new NotFoundException('User not found');

    const order = await this.prisma.order.findUnique({
      where: { orderNumber: params.orderNumber },
      include: { items: true },
    });
    if (!order) throw new NotFoundException('Order not found');
    const owns =
      order.userId === params.userId ||
      (user.email &&
        order.email.toLowerCase() === user.email.toLowerCase());
    if (!owns) throw new NotFoundException('Order not found');

    if (order.status === OrderStatus.CANCELLED) {
      return { order, ticket: null, alreadyCancelled: true };
    }

    const productQty = order.items.reduce((s, i) => s + i.quantity, 0);
    if (order.status !== OrderStatus.PENDING_PAYMENT && productQty < 1) {
      throw new BadRequestException('This order has no products to cancel');
    }

    const elig = await this.eligibility.forOrder(order);
    if (!elig.canCancel) {
      throw new BadRequestException(
        elig.canCancelReason || 'Order cannot be cancelled',
      );
    }
    if (order.status !== OrderStatus.PENDING_PAYMENT) {
      const late = await this.eligibility.tooLateToCancel(order.id);
      if (late) throw new BadRequestException(late);
    }

    if (order.status === OrderStatus.PENDING_PAYMENT) {
      await this.prisma.$transaction(async (tx) => {
        const groups = await stockLinesByPackWarehouse(
          tx,
          order.id,
          order.fulfillmentWarehouseId,
        );
        for (const g of groups) {
          if (g.lines.length) {
            await this.inventory.release(tx, g.lines, g.warehouseId);
          }
        }
        await tx.order.update({
          where: { id: order.id },
          data: {
            status: OrderStatus.CANCELLED,
            notes: order.notes
              ? `${order.notes}\n${params.reason?.trim() || 'Customer cancelled unpaid order'}`
              : params.reason?.trim() || 'Customer cancelled unpaid order',
          },
        });
        await tx.orderStatusEvent.create({
          data: {
            orderId: order.id,
            status: OrderStatus.CANCELLED,
            note: params.reason?.trim() || 'Customer cancelled unpaid order',
          },
        });
      });
      const updated = await this.prisma.order.findUniqueOrThrow({
        where: { id: order.id },
      });
      return { order: updated, ticket: null, alreadyCancelled: false };
    }

    const existing = await this.prisma.supportTicket.findFirst({
      where: {
        orderId: order.id,
        category: SupportTicketCategory.CANCEL_ORDER,
        status: {
          in: [SupportTicketStatus.OPEN, SupportTicketStatus.IN_PROGRESS],
        },
      },
    });
    if (existing) {
      throw new BadRequestException('Cancel already requested for this order');
    }

    const note =
      params.reason?.trim() ||
      'Customer requested cancellation. Awaiting support confirmation before refund.';

    const ticket = await this.prisma.$transaction(async (tx) => {
      const live = await tx.order.findUnique({
        where: { id: order.id },
        select: { status: true },
      });
      if (
        !live ||
        (live.status !== OrderStatus.PAID &&
          live.status !== OrderStatus.CONFIRMED)
      ) {
        throw new BadRequestException(
          'Order can no longer be cancelled — status changed.',
        );
      }
      const packed = await tx.fulfillmentPack.findFirst({
        where: {
          orderId: order.id,
          status: {
            in: [
              FulfillmentPackStatus.PACKED,
              FulfillmentPackStatus.LABELLED,
              FulfillmentPackStatus.SHIPPED,
              FulfillmentPackStatus.DELIVERED,
            ],
          },
        },
        select: { id: true },
      });
      if (packed) {
        throw new BadRequestException(
          'This order has already been packed or handed to the courier. Cancel is no longer possible — return after delivery.',
        );
      }
      await tx.order.update({
        where: { id: order.id },
        data: {
          status: OrderStatus.CANCEL_REQUESTED,
          refundStatus: RefundStatus.PENDING,
          notes: order.notes ? `${order.notes}\n${note}` : note,
        },
      });
      await tx.orderStatusEvent.create({
        data: {
          orderId: order.id,
          status: OrderStatus.CANCEL_REQUESTED,
          note,
        },
      });
      const ticketNumber = await this.nextTicketNumber(tx);
      return tx.supportTicket.create({
        data: {
          ticketNumber,
          userId: params.userId,
          orderId: order.id,
          type: SupportTicketType.SUPPORT,
          category: SupportTicketCategory.CANCEL_ORDER,
          message: note,
          status: SupportTicketStatus.OPEN,
          marketId: order.marketId,
          refundAmountPaise: order.totalPaise,
          refundSource: RefundTicketSource.CANCEL,
          messages: {
            create: {
              authorKind: TicketMessageAuthor.CUSTOMER,
              authorUserId: params.userId,
              body: note,
            },
          },
        },
      });
    });

    void this.alerts
      .emit({
        type: 'cancel_request',
        severity: 'warning',
        title: `Cancel requested · ${order.orderNumber}`,
        href: `/experience/support?ticket=${ticket.id}&queue=cancels`,
      })
      .catch(() => undefined);

    this.mailSupport({
      userId: params.userId,
      ticketNumber: ticket.ticketNumber,
      orderNumber: order.orderNumber,
      event: 'SUPPORT_TICKET_OPENED',
      summary: `We received your cancellation request for order ${order.orderNumber}. Support will confirm, then Finance processes the refund to your original payment method.`,
      subject: `Cancel requested · ${order.orderNumber}`,
    });

    const updated = await this.prisma.order.findUniqueOrThrow({
      where: { id: order.id },
    });
    return { order: updated, ticket, alreadyCancelled: false };
  }

  /**
   * Support confirms cancel → CANCELLED + restock + open Finance REFUND_REQUEST.
   * Never calls Razorpay.
   */
  async confirmCancel(params: {
    ticketId: string;
    staffUserId?: string;
    staffLabel?: string;
  }) {
    const ticket = await this.prisma.supportTicket.findUnique({
      where: { id: params.ticketId },
      include: {
        order: { include: { items: true } },
      },
    });
    if (!ticket) throw new NotFoundException('Ticket not found');
    if (ticket.category !== SupportTicketCategory.CANCEL_ORDER) {
      throw new BadRequestException('Not a cancel request ticket');
    }
    if (
      ticket.status !== SupportTicketStatus.OPEN &&
      ticket.status !== SupportTicketStatus.IN_PROGRESS
    ) {
      throw new BadRequestException('Cancel request is not open');
    }

    const order = ticket.order;
    if (order.status === OrderStatus.CANCELLED) {
      throw new BadRequestException('Order already cancelled');
    }
    if (
      order.status !== OrderStatus.CANCEL_REQUESTED &&
      order.status !== OrderStatus.PAID &&
      order.status !== OrderStatus.CONFIRMED
    ) {
      throw new BadRequestException(
        'Order can no longer be cancelled — it has moved past confirmation.',
      );
    }
    const late = await this.eligibility.tooLateToCancel(order.id);
    if (late) throw new BadRequestException(late);

    const existingRefunds = await this.prisma.supportTicket.findMany({
      where: { orderId: order.id, type: SupportTicketType.REFUND_REQUEST },
      select: {
        id: true,
        type: true,
        status: true,
        refundAmountPaise: true,
        razorpayRefundId: true,
      },
    });
    const remaining = remainingRefundablePaise(
      order.totalPaise,
      existingRefunds,
    );
    const productQty = order.items.reduce((s, i) => s + i.quantity, 0);
    const refundPaise = Math.min(order.totalPaise, remaining);
    const openRefund = refundPaise > 0 && productQty >= 1;

    const result = await this.prisma.$transaction(async (tx) => {
      const packed = await tx.fulfillmentPack.findFirst({
        where: {
          orderId: order.id,
          status: {
            in: [
              FulfillmentPackStatus.PACKED,
              FulfillmentPackStatus.LABELLED,
              FulfillmentPackStatus.SHIPPED,
              FulfillmentPackStatus.DELIVERED,
            ],
          },
        },
        select: { id: true },
      });
      if (packed) {
        throw new BadRequestException(
          'This order has already been packed or handed to the courier. Cancel is no longer possible — return after delivery.',
        );
      }

      const groups = await stockLinesByPackWarehouse(
        tx,
        order.id,
        order.fulfillmentWarehouseId,
      );
      for (const g of groups) {
        if (g.lines.length) {
          await this.inventory.restock(tx, g.lines, g.warehouseId);
        }
      }

      await tx.order.update({
        where: { id: order.id },
        data: {
          status: OrderStatus.CANCELLED,
          notes: order.notes
            ? order.notes.replace(/\n?\[coupon-use-restored\]/g, '').trim() ||
              null
            : null,
          ...(openRefund
            ? {
                refundStatus: RefundStatus.PENDING,
                refundAmountPaise: refundPaise,
              }
            : {}),
        },
      });
      await tx.orderStatusEvent.create({
        data: {
          orderId: order.id,
          status: OrderStatus.CANCELLED,
          note: `Support confirmed cancel${params.staffLabel ? ` (${params.staffLabel})` : ''}`,
        },
      });

      await tx.supportTicket.update({
        where: { id: ticket.id },
        data: { status: SupportTicketStatus.RESOLVED },
      });
      await tx.supportTicketMessage.create({
        data: {
          ticketId: ticket.id,
          authorKind: TicketMessageAuthor.STAFF,
          authorUserId: params.staffUserId,
          body: openRefund
            ? 'Cancellation confirmed. Inventory restocked. Refund queued for Finance.'
            : 'Cancellation confirmed. Inventory restocked. No refund due.',
        },
      });

      let refundTicket: { id: string } | null = null;
      if (openRefund) {
        const refundTicketNumber = await this.nextTicketNumber(tx);
        refundTicket = await tx.supportTicket.create({
          data: {
            ticketNumber: refundTicketNumber,
            userId: ticket.userId,
            orderId: order.id,
            type: SupportTicketType.REFUND_REQUEST,
            category: SupportTicketCategory.CANCEL_ORDER,
            message: `Refund for cancelled order ${order.orderNumber}`,
            status: SupportTicketStatus.OPEN,
            marketId: order.marketId,
            refundAmountPaise: refundPaise,
            refundSource: RefundTicketSource.CANCEL,
            relatedReturnId: ticket.id,
            messages: {
              create: {
                authorKind: TicketMessageAuthor.STAFF,
                authorUserId: params.staffUserId,
                body: `Refund of ${refundPaise} paise queued after cancel confirmation.`,
              },
            },
          },
        });
      }

      await tx.fulfillmentPack.updateMany({
        where: {
          orderId: order.id,
          status: {
            notIn: [
              FulfillmentPackStatus.SHIPPED,
              FulfillmentPackStatus.DELIVERED,
              FulfillmentPackStatus.EXCEPTION,
              FulfillmentPackStatus.CANCELLED,
            ],
          },
        },
        data: { status: FulfillmentPackStatus.CANCELLED },
      });

      return refundTicket;
    }, { timeout: 15000 });

    void this.promotions
      .restoreUsageForUnfulfilledPaidOrder(order)
      .catch(() => undefined);

    void this.alerts
      .emit({
        type: 'cancel_confirmed',
        severity: 'info',
        title: openRefund
          ? `Cancel confirmed · ${order.orderNumber} — refund queued`
          : `Cancel confirmed · ${order.orderNumber}`,
        href: `/finance/refunds`,
      })
      .catch(() => undefined);

    this.mailSupport({
      userId: ticket.userId,
      ticketNumber: ticket.ticketNumber,
      orderNumber: order.orderNumber,
      event: openRefund ? 'SUPPORT_REFUND_PENDING' : 'SUPPORT_RESOLVED',
      summary: openRefund
        ? `Your cancellation for order ${order.orderNumber} is confirmed. Finance will refund the original payment method.`
        : `Your cancellation for order ${order.orderNumber} is confirmed. No refund is due.`,
      subject: `Cancel confirmed · ${order.orderNumber}`,
    });

    return { refundTicketId: result?.id ?? null, orderId: order.id };
  }
}
