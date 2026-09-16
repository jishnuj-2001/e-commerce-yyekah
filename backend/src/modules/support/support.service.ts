import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  InspectDisposition,
  MarketReverseMode,
  OrderStatus,
  Prisma,
  RefundStatus,
  RefundTicketSource,
  ReturnReason,
  RvpStatus,
  StaffRole,
  FulfillmentPackStatus,
  SupportTicketCategory,
  SupportTicketStatus,
  SupportTicketType,
  TicketMessageAuthor,
} from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { ConfigService } from '@nestjs/config';
import { RefundOperationException } from '../../common/errors/commerce.exceptions';
import { normalizeCustomerImageAttachments } from '../../common/http/allowed-media-url';
import { CUSTOMER_IMAGE_MAX_COUNT } from '../../common/http/customer-upload';
import { InventoryService } from '../inventory/inventory.service';
import { InwardService } from '../inventory/inward.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PaymentsService } from '../payments/payments.service';
import { SettingsService } from '../settings/settings.service';
import { FinanceService } from '../finance/finance.service';
import { AlertsService } from '../alerts/alerts.service';
import { ShippingService } from '../shipping/shipping.service';
import {
  ALLOWED_RETURN_REASONS,
  EligibilityService,
  requiresReturnPhotos,
  type ResolvedCommercePolicy,
} from './eligibility.service';
import {
  allocateReturnRefundNamed,
  formatRefundBreakupText,
  loadQualifyingProductIdsForRefund,
  type PackRefundBreakup,
} from '../orders/pack-refund.util';
import { packLineShippableQty } from '../orders/pack-line.util';
import {
  remainingRefundablePaise,
  sumCompletedRefundPaise,
} from '../orders/refund-remaining.util';

type TicketItemLine = { orderItemId: string; quantity: number };
type AttachmentIn = {
  name: string;
  contentType: string;
  dataUrl?: string;
  url?: string;
};

function customerCanCancelReturn(ticket: {
  type: SupportTicketType;
  status: SupportTicketStatus;
  receivedAt?: Date | null;
  inspectedAt?: Date | null;
  rvpStatus?: RvpStatus | null;
}): boolean {
  if (ticket.type !== SupportTicketType.RETURN) return false;
  const okStatus =
    ticket.status === SupportTicketStatus.OPEN ||
    ticket.status === SupportTicketStatus.IN_PROGRESS ||
    ticket.status === SupportTicketStatus.AWAITING_SHIPMENT;
  if (!okStatus) return false;
  if (ticket.receivedAt || ticket.inspectedAt) return false;
  if (
    ticket.rvpStatus === RvpStatus.IN_TRANSIT ||
    ticket.rvpStatus === RvpStatus.DELIVERED_TO_WAREHOUSE
  ) {
    return false;
  }
  return true;
}

@Injectable()
export class SupportService {
  private readonly logger = new Logger(SupportService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly payments: PaymentsService,
    private readonly finance: FinanceService,
    private readonly notifications: NotificationsService,
    private readonly inventory: InventoryService,
    private readonly inward: InwardService,
    private readonly alerts: AlertsService,
    private readonly shipping: ShippingService,
    private readonly eligibility: EligibilityService,
    private readonly config: ConfigService,
  ) {}

  private normalizeCustomerAttachments(raw?: AttachmentIn[]) {
    return normalizeCustomerImageAttachments(raw, this.config);
  }

  private normalizeAttachments(raw?: AttachmentIn[]) {
    return (raw ?? []).slice(0, CUSTOMER_IMAGE_MAX_COUNT).map((a) => ({
      name: a.name.slice(0, 120),
      contentType: a.contentType.slice(0, 80),
      dataUrl: (a.dataUrl || a.url || '').slice(0, 1_800_000),
    }));
  }

  private formatPresentment(minor: number, currency?: string | null) {
    const code = (currency || 'INR').toUpperCase();
    const major = minor / 100;
    try {
      return new Intl.NumberFormat(code === 'INR' ? 'en-IN' : 'en', {
        style: 'currency',
        currency: code,
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }).format(major);
    } catch {
      return `${code} ${major.toFixed(2)}`;
    }
  }

  /** Verified profile email, else checkout / order email. */
  private profileEmail(
    user: { email: string | null; emailVerifiedAt?: Date | null } | null,
  ): string | null {
    if (!user?.emailVerifiedAt) return null;
    const u = user.email?.trim().toLowerCase();
    if (u && u.includes('@')) return u;
    return null;
  }

  private supportMailTo(
    user: { email: string | null; emailVerifiedAt?: Date | null } | null,
    orderEmail?: string | null,
  ): string | null {
    const profile = this.profileEmail(user);
    if (profile) return profile;
    const checkout = orderEmail?.trim().toLowerCase();
    if (checkout && checkout.includes('@')) return checkout;
    return null;
  }

  /** Returns true when a recipient existed and send was attempted. */
  private async mailTicketStatus(
    ticketId: string,
    event: Parameters<NotificationsService['sendSupportStatus']>[0]['event'],
    summary: string,
    subject?: string,
  ): Promise<boolean> {
    const ticket = await this.prisma.supportTicket.findUnique({
      where: { id: ticketId },
      include: {
        user: { select: { email: true, emailVerifiedAt: true } },
        order: { select: { email: true, orderNumber: true } },
      },
    });
    if (!ticket) return false;
    const to = this.supportMailTo(ticket.user, ticket.order.email);
    if (!to) return false;
    await this.notifications
      .sendSupportStatus({
        to,
        ticketNumber: ticket.ticketNumber,
        orderNumber: ticket.order.orderNumber,
        summary,
        event,
        subject,
      })
      .catch(() => {});
    return true;
  }

  private ticketInclude = {
    messages: { orderBy: { createdAt: 'asc' as const } },
    market: { select: { id: true, name: true, handle: true } },
    order: {
      select: {
        id: true,
        orderNumber: true,
        email: true,
        status: true,
        totalPaise: true,
        deliveredAt: true,
        refundStatus: true,
        refundAmountPaise: true,
        presentmentCurrency: true,
        items: true,
      },
    },
    user: { select: { id: true, email: true, name: true, phone: true, serialReturner: true, returnRequestCount: true } },
  };

  private toPublic(ticket: {
    id: string;
    ticketNumber: string;
    type: SupportTicketType;
    category: SupportTicketCategory;
    returnReason: ReturnReason | null;
    status: SupportTicketStatus;
    message: string;
    itemsJson: Prisma.JsonValue;
    attachmentsJson: Prisma.JsonValue;
    approvedAt: Date | null;
    shipByAt: Date | null;
    receivedAt: Date | null;
    inspectedAt: Date | null;
    disposition: InspectDisposition | null;
    refundAmountPaise: number | null;
    refundBreakupJson?: Prisma.JsonValue | null;
    returnLabelAwb: string | null;
    relatedReturnId: string | null;
    razorpayRefundId: string | null;
    reverseFeePaise?: number | null;
    rvpStatus?: RvpStatus | null;
    marketId?: string | null;
    refundSource?: RefundTicketSource | null;
    createdAt: Date;
    updatedAt: Date;
    market?: { id: string; name: string; handle: string } | null;
    order: {
      id: string;
      orderNumber: string;
      email: string;
      status: OrderStatus;
      totalPaise: number;
      deliveredAt: Date | null;
      refundStatus: RefundStatus;
      refundAmountPaise: number | null;
      presentmentCurrency?: string | null;
      items: {
        id: string;
        productName: string;
        size: string;
        quantity: number;
        unitPaise: number;
        imageUrl: string | null;
      }[];
    };
    user: {
      id: string;
      email: string | null;
      name: string | null;
      phone: string | null;
      serialReturner?: boolean;
      returnRequestCount?: number;
    };
    messages: {
      id: string;
      authorKind: TicketMessageAuthor;
      authorUserId: string | null;
      body: string;
      attachmentsJson: Prisma.JsonValue;
      emailedAt?: Date | null;
      createdAt: Date;
    }[];
  }) {
    return {
      id: ticket.id,
      ticketNumber: ticket.ticketNumber,
      type: ticket.type,
      category: ticket.category,
      returnReason: ticket.returnReason,
      status: ticket.status,
      message: ticket.message,
      itemsJson: ticket.itemsJson,
      attachmentsJson: ticket.attachmentsJson,
      approvedAt: ticket.approvedAt,
      shipByAt: ticket.shipByAt,
      receivedAt: ticket.receivedAt,
      inspectedAt: ticket.inspectedAt,
      disposition: ticket.disposition,
      refundAmountPaise: ticket.refundAmountPaise,
      refundBreakup: ticket.refundBreakupJson ?? null,
      returnLabelAwb: ticket.returnLabelAwb ?? null,
      relatedReturnId: ticket.relatedReturnId,
      razorpayRefundId: ticket.razorpayRefundId ?? null,
      reverseFeePaise: ticket.reverseFeePaise ?? null,
      rvpStatus: ticket.rvpStatus ?? null,
      canCancelReturn: customerCanCancelReturn(ticket),
      marketId: ticket.marketId ?? null,
      market: ticket.market
        ? {
            id: ticket.market.id,
            name: ticket.market.name,
            handle: ticket.market.handle,
          }
        : null,
      refundSource: ticket.refundSource ?? null,
      createdAt: ticket.createdAt,
      updatedAt: ticket.updatedAt,
      order: ticket.order,
      user: ticket.user,
      messages: ticket.messages.map((m) => ({
        id: m.id,
        authorKind: m.authorKind,
        authorUserId: m.authorUserId,
        body: m.body,
        attachmentsJson: m.attachmentsJson,
        emailedAt: m.emailedAt ?? null,
        createdAt: m.createdAt,
      })),
    };
  }

  private async withInwardReceiptIds<
    T extends { id: string; type: SupportTicketType | string },
  >(tickets: T[]): Promise<Array<T & { inwardReceiptId: string | null }>> {
    const returnIds = tickets
      .filter((t) => t.type === SupportTicketType.RETURN)
      .map((t) => t.id);
    if (!returnIds.length) {
      return tickets.map((t) => ({ ...t, inwardReceiptId: null }));
    }
    const inwards = await this.prisma.inwardReceipt.findMany({
      where: {
        supportTicketId: { in: returnIds },
        source: 'RETURN',
        status: { not: 'CANCELLED' },
      },
      select: { id: true, supportTicketId: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
    });
    const latest = new Map<string, string>();
    for (const row of inwards) {
      if (row.supportTicketId && !latest.has(row.supportTicketId)) {
        latest.set(row.supportTicketId, row.id);
      }
    }
    return tickets.map((t) => ({
      ...t,
      inwardReceiptId: latest.get(t.id) ?? null,
    }));
  }

  private async nextTicketNumber(orderNumber: string) {
    const tail = orderNumber.replace(/\W/g, '').slice(-4).toUpperCase();
    return `YK-${tail}-${Date.now().toString(36).slice(-4).toUpperCase()}`;
  }

  async createCustomerTicket(params: {
    userId: string;
    orderNumber: string;
    type: SupportTicketType;
    category?: SupportTicketCategory;
    returnReason?: ReturnReason;
    message: string;
    items?: TicketItemLine[];
    attachments?: { name: string; contentType: string; dataUrl?: string; url?: string }[];
  }) {
    if (!params.message?.trim()) {
      throw new BadRequestException('Message is required');
    }
    const user = await this.prisma.user.findUnique({
      where: { id: params.userId },
    });
    if (!user) throw new NotFoundException('User not found');

    const order = await this.prisma.order.findUnique({
      where: { orderNumber: params.orderNumber },
      include: { items: true },
    });
    if (!order) throw new NotFoundException('Order not found');

    const contact = this.profileEmail(user);
    if (!contact) {
      throw new BadRequestException(
        'Add and verify an email in Account → Profile before raising support or a return',
      );
    }

    const owns =
      order.userId === params.userId ||
      (user.email &&
        order.email.toLowerCase() === user.email.toLowerCase());
    if (!owns) throw new NotFoundException('Order not found');

    if (params.type === SupportTicketType.RETURN) {
      await this.assertReturnEligible(order);
      if (!params.returnReason) {
        throw new BadRequestException('Return reason is required');
      }
      if (params.returnReason === ReturnReason.WANT_EXCHANGE) {
        throw new BadRequestException(
          'We do not offer exchanges. Return the product for a refund, then buy a different piece.',
        );
      }
      if (!ALLOWED_RETURN_REASONS.includes(params.returnReason)) {
        throw new BadRequestException(
          'Return reason must be defect, wrong item, or size/fit',
        );
      }
      const returnLines = (params.items ?? []).filter((l) => l.quantity >= 1);
      if (!returnLines.length) {
        throw new BadRequestException('Select at least one item to return');
      }
      params.items = returnLines;
      this.validateReturnItems(order.items, returnLines);
      await this.assertReturnItemsDelivered(order.id, returnLines);
      await this.assertReturnQtyAvailable(order.id, returnLines);
      if (requiresReturnPhotos(params.returnReason)) {
        const photoCount = params.attachments?.length ?? 0;
        if (photoCount < 1) {
          throw new BadRequestException(
            'At least one photo is required for defect or wrong-item returns',
          );
        }
      }
    }

    if (params.type === SupportTicketType.REFUND_REQUEST) {
      throw new BadRequestException(
        'Refund requests are opened by support after cancel or return inspection',
      );
    }

    if (params.type === SupportTicketType.SUPPORT) {
      throw new BadRequestException(
        'Open a cancellation or return from the order. Follow up by email.',
      );
    }

    if ((params.attachments?.length ?? 0) > CUSTOMER_IMAGE_MAX_COUNT) {
      throw new BadRequestException(
        `Maximum ${CUSTOMER_IMAGE_MAX_COUNT} photos per ticket`,
      );
    }

    const attachments = this.normalizeCustomerAttachments(params.attachments);

    const ticketNumber = await this.nextTicketNumber(order.orderNumber);
    const category =
      params.category ??
      (params.type === SupportTicketType.RETURN
        ? SupportTicketCategory.RETURN_REFUND
        : SupportTicketCategory.DELIVERY_ISSUE);

    const existingTickets = await this.prisma.supportTicket.findMany({
      where: { orderId: order.id },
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
      existingTickets,
    );

    let refundAmountPaise: number | null = null;
    let refundBreakupJson: Prisma.InputJsonValue | undefined;
    let reverseFeePaise: number | null = null;
    const policy = await this.eligibility.resolvePolicy(order.marketId);

    if (params.type === SupportTicketType.RETURN) {
      const breakup = await this.returnBreakup(order, params.items ?? [], policy);
      if (breakup.lines.reduce((s, l) => s + l.quantity, 0) < 1) {
        throw new BadRequestException('Select at least one product to return');
      }
      reverseFeePaise = this.eligibility.reverseFeeForReason(
        policy,
        params.returnReason,
        {
          serialReturner:
            user.serialReturner || user.returnRequestCount >= 3,
        },
      );
      const afterFee = Math.max(0, breakup.totalPaise - reverseFeePaise);
      refundAmountPaise = Math.min(afterFee, remaining);
      refundBreakupJson = {
        ...breakup,
        reverseFeePaise,
        restockingFeePaise: policy.restockingFeeMinor,
        refundOriginalShippingOnFullReturn:
          policy.refundOriginalShippingOnFullReturn,
        refundDuties: policy.refundDuties,
        netRefundPaise: refundAmountPaise,
      } as unknown as Prisma.InputJsonValue;
    }

    const ticket = await this.prisma.$transaction(async (tx) => {
      const created = await tx.supportTicket.create({
        data: {
          ticketNumber,
          userId: params.userId,
          orderId: order.id,
          type: params.type,
          category,
          returnReason: params.returnReason,
          message: params.message.trim(),
          itemsJson: params.items ?? undefined,
          attachmentsJson: attachments.length ? attachments : undefined,
          status: SupportTicketStatus.OPEN,
          refundAmountPaise,
          refundBreakupJson,
          reverseFeePaise: reverseFeePaise ?? undefined,
          marketId: order.marketId,
          refundSource:
            params.type === SupportTicketType.RETURN
              ? RefundTicketSource.RETURN
              : undefined,
        },
      });
      await tx.supportTicketMessage.create({
        data: {
          ticketId: created.id,
          authorKind: TicketMessageAuthor.CUSTOMER,
          authorUserId: params.userId,
          body: params.message.trim(),
          attachmentsJson: attachments.length ? attachments : undefined,
        },
      });
      if (params.type === SupportTicketType.RETURN) {
        const nextCount = user.returnRequestCount + 1;
        await tx.user.update({
          where: { id: params.userId },
          data: {
            returnRequestCount: nextCount,
            ...(nextCount >= 3 ? { serialReturner: true } : {}),
          },
        });
      }
      return created;
    });

    if (params.type === SupportTicketType.RETURN) {
      void this.alerts
        .emit({
          type: 'return.opened',
          severity: 'warning',
          title: `Return opened · ${order.orderNumber}`,
          href: `/experience/support?ticket=${ticket.id}&queue=returns`,
          payload: { ticketId: ticket.id, orderId: order.id },
        })
        .catch(() => {});
    }

    return this.getTicket(ticket.id).then(async (full) => {
      void this.mailTicketStatus(
        ticket.id,
        'SUPPORT_TICKET_OPENED',
        `We received your ${params.type === 'RETURN' ? 'return' : 'support'} request (${ticket.ticketNumber}). Our team will follow up here and by email.`,
        `We got your request · ${ticket.ticketNumber}`,
      );
      return full;
    });
  }
  async openFailedCancelRefundTicket(params: {
    userId: string;
    orderId: string;
    orderNumber: string;
    amountPaise: number;
    detail: string;
  }) {
    if (!Number.isInteger(params.amountPaise) || params.amountPaise <= 0) {
      return null;
    }
    const ticketNumber = await this.nextTicketNumber(params.orderNumber);
    const ticket = await this.prisma.$transaction(async (tx) => {
      const created = await tx.supportTicket.create({
        data: {
          ticketNumber,
          userId: params.userId,
          orderId: params.orderId,
          type: SupportTicketType.REFUND_REQUEST,
          category: SupportTicketCategory.PAYMENT_ISSUE,
          message: params.detail,
          status: SupportTicketStatus.OPEN,
          refundAmountPaise: params.amountPaise,
        },
      });
      await tx.supportTicketMessage.create({
        data: {
          ticketId: created.id,
          authorKind: TicketMessageAuthor.SYSTEM,
          body: params.detail,
        },
      });
      return created;
    });
    return ticket;
  }

  private async assertReturnEligible(order: {
    id: string;
    status: OrderStatus;
    deliveredAt: Date | null;
    marketId: string | null;
    refundStatus: string;
    userId?: string | null;
  }) {
    const elig = await this.eligibility.forOrder(order);
    if (!elig.canReturn) {
      throw new BadRequestException(
        elig.canReturnReason || 'Order is not eligible for return',
      );
    }
    return elig;
  }

  private validateReturnItems(
    orderItems: { id: string; quantity: number }[],
    lines: TicketItemLine[],
  ) {
    if (!lines.length) {
      throw new BadRequestException('Select at least one item to return');
    }
    const map = new Map(orderItems.map((i) => [i.id, i.quantity]));
    for (const line of lines) {
      const max = map.get(line.orderItemId);
      if (!max) {
        throw new BadRequestException('Invalid return item');
      }
      if (line.quantity < 1 || line.quantity > max) {
        throw new BadRequestException('Invalid return quantity');
      }
    }
  }

  /** Failed / unshipped pack lines cannot be returned — they already refund. */
  private async assertReturnItemsDelivered(
    orderId: string,
    lines: TicketItemLine[],
  ) {
    const packs = await this.prisma.fulfillmentPack.findMany({
      where: { orderId },
      select: {
        status: true,
        lines: { select: { orderItemId: true, quantity: true, failedQty: true } },
      },
    });
    if (!packs.length) return;
    const deliveredQty = new Map<string, number>();
    for (const pack of packs) {
      if (pack.status !== FulfillmentPackStatus.DELIVERED) continue;
      for (const line of pack.lines) {
        const qty = packLineShippableQty(line);
        if (qty < 1) continue;
        deliveredQty.set(
          line.orderItemId,
          (deliveredQty.get(line.orderItemId) ?? 0) + qty,
        );
      }
    }
    for (const line of lines) {
      const max = deliveredQty.get(line.orderItemId) ?? 0;
      if (max < 1) {
        throw new BadRequestException(
          'That item could not be shipped and cannot be returned',
        );
      }
      if (line.quantity > max) {
        throw new BadRequestException('Invalid return quantity');
      }
    }
  }

  /** Block overlapping return quantities across open RETURN tickets. */
  private async assertReturnQtyAvailable(
    orderId: string,
    lines: TicketItemLine[],
  ) {
    const open = await this.prisma.supportTicket.findMany({
      where: {
        orderId,
        type: SupportTicketType.RETURN,
        status: {
          in: [
            SupportTicketStatus.OPEN,
            SupportTicketStatus.IN_PROGRESS,
            SupportTicketStatus.AWAITING_SHIPMENT,
            SupportTicketStatus.RECEIVED,
          ],
        },
      },
      select: { itemsJson: true },
    });
    const used = new Map<string, number>();
    for (const t of open) {
      const items = (t.itemsJson as TicketItemLine[] | null) ?? [];
      for (const line of items) {
        used.set(
          line.orderItemId,
          (used.get(line.orderItemId) ?? 0) + line.quantity,
        );
      }
    }
    const orderItems = await this.prisma.orderItem.findMany({
      where: { orderId },
      select: { id: true, quantity: true },
    });
    const maxMap = new Map(orderItems.map((i) => [i.id, i.quantity]));
    for (const line of lines) {
      const max = maxMap.get(line.orderItemId) ?? 0;
      const already = used.get(line.orderItemId) ?? 0;
      if (already + line.quantity > max) {
        throw new BadRequestException(
          'Return quantity exceeds what is still available (another return may be open)',
        );
      }
    }
  }

  private async arrivedItemsForReturn(
    orderId: string | undefined,
    items: { id: string; quantity: number }[],
  ): Promise<{ id: string; quantity: number }[] | undefined> {
    if (!orderId) return undefined;
    const packs = await this.prisma.fulfillmentPack.findMany({
      where: {
        orderId,
        status: {
          notIn: [
            FulfillmentPackStatus.EXCEPTION,
            FulfillmentPackStatus.CANCELLED,
          ],
        },
      },
      include: { lines: true },
    });
    if (!packs.length) return undefined;
    const byItem = new Map<string, number>();
    for (const pack of packs) {
      for (const line of pack.lines) {
        const shippable = packLineShippableQty(line);
        if (shippable < 1) continue;
        byItem.set(
          line.orderItemId,
          (byItem.get(line.orderItemId) ?? 0) + shippable,
        );
      }
    }
    return items
      .filter((i) => (byItem.get(i.id) ?? 0) > 0)
      .map((i) => ({ id: i.id, quantity: byItem.get(i.id)! }));
  }

  private async returnBreakup(
    order: {
      id?: string;
      couponCode: string | null;
      discountPaise: number;
      shippingPaise: number;
      items: {
        id: string;
        quantity: number;
        unitPaise: number;
        productName: string;
        size: string;
        productId?: string | null;
      }[];
    },
    lines: TicketItemLine[],
    policy?: Pick<
      ResolvedCommercePolicy,
      | 'refundOriginalShippingOnFullReturn'
      | 'restockingFeeMinor'
      | 'refundDuties'
    >,
  ): Promise<PackRefundBreakup> {
    const orderMerchandisePaise = order.items.reduce(
      (s, i) => s + i.unitPaise * i.quantity,
      0,
    );
    const cartProductIds = order.items
      .map((i) => i.productId)
      .filter((id): id is string => Boolean(id));
    const qualifyingProductIds = await loadQualifyingProductIdsForRefund(
      this.prisma,
      order.couponCode,
      cartProductIds,
    );
    const arrivedOrderItems = await this.arrivedItemsForReturn(
      order.id,
      order.items,
    );
    const base = allocateReturnRefundNamed({
      couponCode: order.couponCode,
      orderDiscountPaise: order.discountPaise,
      orderMerchandisePaise,
      orderShippingPaise: order.shippingPaise,
      orderItems: order.items,
      returnLines: lines,
      qualifyingProductIds,
      arrivedOrderItems,
    });
    const shippingPaise =
      policy && policy.refundOriginalShippingOnFullReturn === false
        ? 0
        : base.shippingPaise;
    const restocking = Math.max(0, policy?.restockingFeeMinor ?? 0);
    return {
      ...base,
      shippingPaise,
      totalPaise: Math.max(
        0,
        base.merchandiseNetPaise + shippingPaise - restocking,
      ),
    };
  }

  /** @deprecated use returnBreakup — kept for callers expecting gross; prefer named. */
  private async sumReturnPaise(
    orderItems: {
      id: string;
      quantity: number;
      unitPaise: number;
      productName?: string;
      size?: string;
    }[],
    lines: TicketItemLine[],
  ) {
    const breakup = await this.returnBreakup(
      {
        couponCode: null,
        discountPaise: 0,
        shippingPaise: 0,
        items: orderItems.map((i) => ({
          id: i.id,
          quantity: i.quantity,
          unitPaise: i.unitPaise,
          productName: i.productName ?? '',
          size: i.size ?? '',
        })),
      },
      lines,
    );
    return breakup.totalPaise;
  }

  async returnEligibility(userId: string, orderNumber: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found');
    const order = await this.prisma.order.findUnique({
      where: { orderNumber },
    });
    if (!order) throw new NotFoundException('Order not found');
    const owns =
      order.userId === userId ||
      (user.email &&
        order.email.toLowerCase() === user.email.toLowerCase());
    if (!owns) throw new NotFoundException('Order not found');

    return this.eligibility.forOrder(order);
  }

  async listForCustomer(userId: string, orderNumber?: string) {
    const where: Prisma.SupportTicketWhereInput = { userId };
    if (orderNumber) {
      const order = await this.prisma.order.findUnique({
        where: { orderNumber },
      });
      if (!order) return [];
      where.orderId = order.id;
    }
    const tickets = await this.prisma.supportTicket.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: this.ticketInclude,
      take: 50,
    });
    return tickets.map((t) => this.toPublic(t));
  }

  async listAdmin(params: {
    type?: SupportTicketType;
    status?: SupportTicketStatus;
    statuses?: SupportTicketStatus[];
    category?: SupportTicketCategory;
    q?: string;
    page?: number;
    pageSize?: number;
    marketId?: string;
    dateFrom?: string;
    dateTo?: string;
    refundSource?: RefundTicketSource;
  }) {
    const page = Math.max(1, params.page ?? 1);
    const pageSize = Math.min(50, Math.max(1, params.pageSize ?? 30));
    const where: Prisma.SupportTicketWhereInput = {};
    if (params.type) where.type = params.type;
    if (params.statuses?.length) where.status = { in: params.statuses };
    else if (params.status) where.status = params.status;
    if (params.category) {
      where.category = params.category;
    } else if (params.type === SupportTicketType.SUPPORT) {
      // "Other" SUPPORT queue excludes cancel-request tickets
      where.category = { not: SupportTicketCategory.CANCEL_ORDER };
    }
    if (params.marketId) where.marketId = params.marketId;
    if (params.refundSource) where.refundSource = params.refundSource;
    if (params.dateFrom || params.dateTo) {
      where.createdAt = {};
      if (params.dateFrom) {
        const from = new Date(params.dateFrom);
        if (!Number.isNaN(from.getTime())) where.createdAt.gte = from;
      }
      if (params.dateTo) {
        const to = new Date(params.dateTo);
        if (!Number.isNaN(to.getTime())) {
          to.setHours(23, 59, 59, 999);
          where.createdAt.lte = to;
        }
      }
    }
    if (params.q?.trim()) {
      const q = params.q.trim();
      where.OR = [
        { ticketNumber: { contains: q, mode: 'insensitive' } },
        { order: { orderNumber: { contains: q, mode: 'insensitive' } } },
        { user: { email: { contains: q, mode: 'insensitive' } } },
      ];
    }
    const [total, items, statusGroups] = await Promise.all([
      this.prisma.supportTicket.count({ where }),
      this.prisma.supportTicket.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: this.ticketInclude,
      }),
      this.prisma.supportTicket.groupBy({
        by: ['status'],
        where: {
          ...(params.type ? { type: params.type } : {}),
          ...(params.category ? { category: params.category } : {}),
          ...(params.type === SupportTicketType.SUPPORT && !params.category
            ? { category: { not: SupportTicketCategory.CANCEL_ORDER } }
            : {}),
          ...(params.marketId ? { marketId: params.marketId } : {}),
          ...(params.refundSource
            ? { refundSource: params.refundSource }
            : {}),
        },
        _count: { _all: true },
      }),
    ]);
    const statusCounts: Record<string, number> = {};
    for (const g of statusGroups) {
      statusCounts[g.status] = g._count._all;
    }
    return {
      total,
      page,
      pageSize,
      statusCounts,
      items: await this.withInwardReceiptIds(items.map((t) => this.toPublic(t))),
    };
  }

  async getTicket(id: string) {
    const ticket = await this.prisma.supportTicket.findUnique({
      where: { id },
      include: this.ticketInclude,
    });
    if (!ticket) throw new NotFoundException('Ticket not found');
    const pub = this.toPublic(ticket);
    if (ticket.type !== SupportTicketType.RETURN) return pub;
    const [relatedRefundTicket, inward] = await Promise.all([
      this.prisma.supportTicket.findFirst({
        where: {
          relatedReturnId: ticket.id,
          type: SupportTicketType.REFUND_REQUEST,
        },
        select: { id: true, ticketNumber: true, status: true },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.inwardReceipt.findFirst({
        where: {
          supportTicketId: ticket.id,
          source: 'RETURN',
          status: { not: 'CANCELLED' },
        },
        select: { id: true },
        orderBy: { createdAt: 'desc' },
      }),
    ]);
    return {
      ...pub,
      relatedRefundTicket,
      inwardReceiptId: inward?.id ?? null,
    };
  }

  async addMessage(params: {
    ticketId: string;
    body: string;
    authorKind: TicketMessageAuthor;
    authorUserId?: string;
    attachments?: AttachmentIn[];
    sendEmail?: boolean;
  }) {
    if (!params.body.trim()) {
      throw new BadRequestException('Message is required');
    }
    const ticket = await this.prisma.supportTicket.findUnique({
      where: { id: params.ticketId },
      include: {
        user: { select: { email: true, emailVerifiedAt: true } },
        order: { select: { email: true, orderNumber: true } },
      },
    });
    if (!ticket) throw new NotFoundException('Ticket not found');
    if (params.authorKind === TicketMessageAuthor.CUSTOMER) {
      throw new BadRequestException(
        'Follow up by email — we send updates to your verified address.',
      );
    }

    const attachments = this.normalizeAttachments(params.attachments);
    const defaultSend =
      await this.notifications.getSupportReplyEmailDefault();
    const shouldEmail =
      (params.sendEmail !== undefined ? params.sendEmail : defaultSend) &&
      params.authorKind === TicketMessageAuthor.STAFF;
    let emailedAt: Date | null = null;

    if (shouldEmail) {
      const to = this.profileEmail(ticket.user);
      if (!to) {
        throw new BadRequestException(
          'Customer has no verified profile email — cannot send email',
        );
      }
      const result = await this.notifications.sendSupportReply({
        to,
        ticketNumber: ticket.ticketNumber,
        orderNumber: ticket.order.orderNumber,
        body: params.body.trim(),
        attachments: attachments.length ? attachments : undefined,
      });
      if (!result.ok && !result.skipped) {
        throw new BadRequestException(
          result.error || 'Failed to send support email',
        );
      }
      if (result.ok && !result.skipped) emailedAt = new Date();
    }

    await this.prisma.supportTicketMessage.create({
      data: {
        ticketId: params.ticketId,
        authorKind: params.authorKind,
        authorUserId: params.authorUserId,
        body: params.body.trim(),
        attachmentsJson: attachments.length ? attachments : undefined,
        emailedAt,
      },
    });
    return this.getTicket(params.ticketId);
  }

  async approveReturn(ticketId: string, staffUserId?: string) {
    const ticket = await this.prisma.supportTicket.findUnique({
      where: { id: ticketId },
      include: { order: true },
    });
    if (!ticket) throw new NotFoundException('Ticket not found');
    if (ticket.type !== SupportTicketType.RETURN) {
      throw new BadRequestException('Not a return ticket');
    }
    if (
      ticket.status !== SupportTicketStatus.OPEN &&
      ticket.status !== SupportTicketStatus.IN_PROGRESS
    ) {
      throw new BadRequestException(`Cannot approve from ${ticket.status}`);
    }

    if (
      ticket.returnReason &&
      !ALLOWED_RETURN_REASONS.includes(ticket.returnReason)
    ) {
      throw new BadRequestException(
        'This return reason is no longer accepted — reject the ticket',
      );
    }
    if (requiresReturnPhotos(ticket.returnReason)) {
      const photos = Array.isArray(ticket.attachmentsJson)
        ? ticket.attachmentsJson
        : [];
      if (photos.length < 1) {
        throw new BadRequestException(
          'Defect / wrong-item returns require at least one photo before approval',
        );
      }
    }

    const store = await this.settings.get();
    const policy = await this.eligibility.resolvePolicy(ticket.order.marketId);
    const shipByAt = new Date();
    shipByAt.setDate(
      shipByAt.getDate() + (policy.returnShipBackDays || store.returnShipBackDays),
    );

    if (policy.reverseMode === MarketReverseMode.DISABLED) {
      throw new BadRequestException('Returns are disabled for this market');
    }

    const claimed = await this.prisma.supportTicket.updateMany({
      where: {
        id: ticketId,
        type: SupportTicketType.RETURN,
        status: {
          in: [SupportTicketStatus.OPEN, SupportTicketStatus.IN_PROGRESS],
        },
        approvedAt: null,
      },
      data: { approvedAt: new Date() },
    });
    if (claimed.count === 0) {
      const latest = await this.prisma.supportTicket.findUnique({
        where: { id: ticketId },
        select: { status: true, approvedAt: true },
      });
      if (
        latest?.status === SupportTicketStatus.AWAITING_SHIPMENT ||
        latest?.status === SupportTicketStatus.RECEIVED ||
        latest?.status === SupportTicketStatus.RESOLVED
      ) {
        throw new BadRequestException('Return is already approved');
      }
      if (
        !latest?.approvedAt ||
        (latest.status !== SupportTicketStatus.OPEN &&
          latest.status !== SupportTicketStatus.IN_PROGRESS)
      ) {
        throw new BadRequestException('Cannot approve this return');
      }
    }

    let awbCode = '';
    let externalShipmentId: string | null = null;
    let simulated = true;
    let body: string;
    let rvpStatus: RvpStatus = RvpStatus.NONE;
    let reverseModeUsed = policy.reverseMode;
    let rvpFailNote: string | null = null;

    if (policy.reverseMode === MarketReverseMode.SELF_SHIP) {
      awbCode = `SELF-${ticket.ticketNumber}`;
      body = `Return approved. Please self-ship the parcel to our warehouse by ${shipByAt.toISOString().slice(0, 10)}. Reply on this ticket with your courier tracking number, or submit it from your account.`;
    } else {
      try {
        const rvp = await this.shipping.createReturnRvp({
          orderId: ticket.orderId,
          ticketId: ticket.id,
          ticketNumber: ticket.ticketNumber,
          rvpQcEnabled: policy.rvpQcEnabled,
        });
        awbCode = rvp.awbCode;
        externalShipmentId = rvp.externalShipmentId;
        simulated = rvp.simulated;
        rvpStatus = RvpStatus.CREATED;
        body = `Return approved. We arranged reverse pickup AWB ${awbCode}${simulated ? ' (sim)' : ''}. Keep the parcel ready for courier pickup by ${shipByAt.toISOString().slice(0, 10)}.`;
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Reverse pickup failed';
        reverseModeUsed = MarketReverseMode.SELF_SHIP;
        awbCode = `SELF-${ticket.ticketNumber}`;
        externalShipmentId = null;
        simulated = true;
        rvpStatus = RvpStatus.FAILED;
        rvpFailNote = `RVP could not be created (${msg}). Falling back to self-ship instructions.`;
        body = `Return approved, but courier pickup could not be arranged (${msg}). Please self-ship the parcel to our warehouse by ${shipByAt.toISOString().slice(0, 10)}. Reply with your tracking number from your account.`;
      }
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.supportTicket.update({
        where: { id: ticketId },
        data: {
          status: SupportTicketStatus.AWAITING_SHIPMENT,
          shipByAt,
          returnLabelAwb: awbCode,
          returnShipmentExternalId: externalShipmentId,
          rvpStatus:
            reverseModeUsed === MarketReverseMode.RVP
              ? rvpStatus
              : rvpStatus === RvpStatus.FAILED
                ? RvpStatus.FAILED
                : RvpStatus.NONE,
          marketId: ticket.order.marketId,
        },
      });
      if (rvpFailNote) {
        await tx.supportTicketMessage.create({
          data: {
            ticketId,
            authorKind: TicketMessageAuthor.SYSTEM,
            authorUserId: staffUserId,
            body: rvpFailNote,
          },
        });
      }
      await tx.supportTicketMessage.create({
        data: {
          ticketId,
          authorKind: TicketMessageAuthor.SYSTEM,
          authorUserId: staffUserId,
          body,
        },
      });
    });
    void this.mailTicketStatus(ticketId, 'SUPPORT_APPROVED', body);
    if (simulated && reverseModeUsed === MarketReverseMode.RVP && awbCode) {
      void this.shipping
        .startReturnRvpSim({ ticketId, awbCode })
        .catch((e) =>
          this.logger.warn(
            `RVP sim failed to start for ${ticket.ticketNumber}: ${(e as Error).message}`,
          ),
        );
    }
    return this.getTicket(ticketId);
  }

  async issueReturnLabel(ticketId: string, staffUserId?: string) {
    const ticket = await this.prisma.supportTicket.findUnique({
      where: { id: ticketId },
      include: {
        user: { select: { email: true, emailVerifiedAt: true } },
        order: { select: { email: true, orderNumber: true, marketId: true } },
      },
    });
    if (!ticket) throw new NotFoundException('Ticket not found');
    if (ticket.type !== SupportTicketType.RETURN) {
      throw new BadRequestException('Not a return ticket');
    }
    if (ticket.status !== SupportTicketStatus.AWAITING_SHIPMENT) {
      throw new BadRequestException(
        'Self-ship instructions only while awaiting shipment',
      );
    }
    const policy = await this.eligibility.resolvePolicy(
      ticket.marketId ?? ticket.order.marketId,
    );
    const awb = ticket.returnLabelAwb ?? '';
    const isSelf =
      policy.reverseMode === MarketReverseMode.SELF_SHIP ||
      awb.startsWith('SELF-') ||
      !awb;
    if (!isSelf || (awb && !awb.startsWith('SELF-') && !awb.startsWith('SIM-RTN-'))) {
      throw new BadRequestException(
        'Courier RVP already arranged — no customer print label. Use Mark received when the parcel arrives.',
      );
    }
    const labelAwb = awb.startsWith('SELF-')
      ? awb
      : `SELF-${ticket.ticketNumber}`;
    const to = this.profileEmail(ticket.user);
    if (!to) {
      throw new BadRequestException(
        'Customer has no verified profile email — cannot send self-ship instructions',
      );
    }

    const store = await this.settings.get();
    const mailed = await this.notifications.sendSupportStatus({
      to,
      ticketNumber: ticket.ticketNumber,
      orderNumber: ticket.order.orderNumber,
      event: 'SUPPORT_RETURN_LABEL',
      subject: `Self-ship return instructions · ${ticket.ticketNumber}`,
      summary: `Please ship the return to our warehouse. Reference ${labelAwb}.`,
      detailRows: [
        { label: 'Reference', value: labelAwb },
        {
          label: 'Ship by',
          value: ticket.shipByAt?.toISOString().slice(0, 10) ?? 'See your order',
        },
        {
          label: 'Warehouse',
          value: store.registeredAddress || 'See support on your order',
        },
      ],
    });
    if (!mailed.ok && !mailed.skipped) {
      throw new BadRequestException(
        mailed.error || 'Failed to email self-ship instructions',
      );
    }
    if (mailed.skipped) {
      throw new BadRequestException(
        'Return-label email is disabled in Console → Email settings',
      );
    }

    await this.prisma.$transaction(async (tx) => {
      if (!ticket.returnLabelAwb) {
        await tx.supportTicket.update({
          where: { id: ticketId },
          data: { returnLabelAwb: labelAwb, rvpStatus: RvpStatus.NONE },
        });
      }
      await tx.supportTicketMessage.create({
        data: {
          ticketId,
          authorKind: TicketMessageAuthor.SYSTEM,
          authorUserId: staffUserId,
          body: `Self-ship instructions emailed (ref ${labelAwb}).`,
        },
      });
    });
    return this.getTicket(ticketId);
  }

  /** Customer uploads courier tracking for SELF_SHIP returns. */
  async submitSelfShipTracking(params: {
    userId: string;
    ticketId: string;
    trackingNumber: string;
  }) {
    const tracking = params.trackingNumber.trim().slice(0, 64);
    if (tracking.length < 5) {
      throw new BadRequestException('Enter a valid courier tracking number');
    }
    const ticket = await this.prisma.supportTicket.findUnique({
      where: { id: params.ticketId },
      include: { order: { select: { marketId: true, userId: true, email: true } } },
    });
    if (!ticket) throw new NotFoundException('Ticket not found');
    if (ticket.userId !== params.userId) {
      throw new NotFoundException('Ticket not found');
    }
    if (ticket.type !== SupportTicketType.RETURN) {
      throw new BadRequestException('Not a return ticket');
    }
    if (ticket.status !== SupportTicketStatus.AWAITING_SHIPMENT) {
      throw new BadRequestException('Tracking can only be added while awaiting shipment');
    }
    const awb = ticket.returnLabelAwb ?? '';
    const policy = await this.eligibility.resolvePolicy(
      ticket.marketId ?? ticket.order.marketId,
    );
    if (
      policy.reverseMode !== MarketReverseMode.SELF_SHIP &&
      !awb.startsWith('SELF-')
    ) {
      throw new BadRequestException(
        'This return uses courier pickup — tracking is managed automatically',
      );
    }
    const stored = `SELF-${tracking}`;
    await this.prisma.$transaction(async (tx) => {
      await tx.supportTicket.update({
        where: { id: ticket.id },
        data: {
          returnLabelAwb: stored,
          rvpStatus: RvpStatus.IN_TRANSIT,
        },
      });
      await tx.supportTicketMessage.create({
        data: {
          ticketId: ticket.id,
          authorKind: TicketMessageAuthor.CUSTOMER,
          authorUserId: params.userId,
          body: `Self-ship tracking submitted: ${tracking}`,
        },
      });
    });
    void this.alerts
      .emit({
        type: 'return.self_ship_tracking',
        severity: 'info',
        title: `Self-ship tracking · ${ticket.ticketNumber}`,
        href: `/experience/support?ticket=${ticket.id}&queue=returns`,
        payload: { ticketId: ticket.id, tracking },
      })
      .catch(() => {});
    return this.getTicket(ticket.id);
  }

  async rejectTicket(ticketId: string, reason: string, staffUserId?: string) {
    const ticket = await this.prisma.supportTicket.findUnique({
      where: { id: ticketId },
    });
    if (!ticket) throw new NotFoundException('Ticket not found');
    await this.prisma.$transaction(async (tx) => {
      await tx.supportTicket.update({
        where: { id: ticketId },
        data: { status: SupportTicketStatus.REJECTED },
      });
      await tx.supportTicketMessage.create({
        data: {
          ticketId,
          authorKind: TicketMessageAuthor.STAFF,
          authorUserId: staffUserId,
          body: reason.trim() || 'Request declined',
        },
      });
    });
    const mailed = await this.mailTicketStatus(
      ticketId,
      'SUPPORT_REJECTED',
      reason.trim() || 'Request declined',
      `Update · ticket rejected`,
    );
    const next = await this.getTicket(ticketId);
    return { ...next, mailed };
  }

  async markReceived(ticketId: string, staffUserId?: string) {
    const ticket = await this.prisma.supportTicket.findUnique({
      where: { id: ticketId },
    });
    if (!ticket) throw new NotFoundException('Ticket not found');
    if (ticket.type !== SupportTicketType.RETURN) {
      throw new BadRequestException('Not a return ticket');
    }
    const claimed = await this.prisma.supportTicket.updateMany({
      where: {
        id: ticketId,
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
      if (ticket.status === SupportTicketStatus.RECEIVED) {
        return this.getTicket(ticketId);
      }
      throw new BadRequestException('Return is not awaiting shipment');
    }
    await this.prisma.supportTicketMessage.create({
      data: {
        ticketId,
        authorKind: TicketMessageAuthor.SYSTEM,
        authorUserId: staffUserId,
        body: 'Parcel marked as received. Awaiting Inventory Inward QA.',
      },
    });
    try {
      await this.inward.ensureReturnInward(ticketId);
    } catch (e) {
      await this.prisma.supportTicketMessage.create({
        data: {
          ticketId,
          authorKind: TicketMessageAuthor.SYSTEM,
          body: `Could not auto-create inward: ${(e as Error).message}`,
        },
      });
    }
    void this.mailTicketStatus(
      ticketId,
      'SUPPORT_RECEIVED',
      'Parcel marked as received. Awaiting warehouse QA.',
    );
    return this.getTicket(ticketId);
  }

  /** Auto mark-received when reverse AWB shows delivered to warehouse. */
  async markReceivedByReturnAwb(awbCode: string) {
    const ticket = await this.prisma.supportTicket.findFirst({
      where: {
        returnLabelAwb: awbCode,
        type: SupportTicketType.RETURN,
        status: SupportTicketStatus.AWAITING_SHIPMENT,
      },
    });
    if (!ticket) return null;
    return this.markReceived(ticket.id);
  }

  async inspectReturn(params: {
    ticketId: string;
    disposition: InspectDisposition;
    note?: string;
    staffUserId?: string;
  }) {
    throw new BadRequestException(
      'Warehouse QA and restock moved to Inventory → Inward. Mark the parcel received, then complete QA on the inward receipt.',
    );
  }

  async approveRefund(params: {
    ticketId: string;
    staffUserId?: string;
    staffLabel?: string;
  }) {
    const ticket = await this.prisma.supportTicket.findUnique({
      where: { id: params.ticketId },
      include: { order: true },
    });
    if (!ticket) {
      throw new RefundOperationException({
        code: 'REFUND_NOT_FOUND',
        message: 'Refund ticket not found',
        retryable: false,
      });
    }
    if (ticket.type !== SupportTicketType.REFUND_REQUEST) {
      throw new RefundOperationException({
        code: 'REFUND_NOT_ELIGIBLE',
        message: 'This ticket is not a refund request',
        retryable: false,
      });
    }

    if (ticket.refundSource === RefundTicketSource.RETURN) {
      if (!ticket.relatedReturnId) {
        throw new RefundOperationException({
          code: 'REFUND_NOT_ELIGIBLE',
          message: 'Return refund is missing its related return ticket',
          retryable: false,
        });
      }
      const inward = await this.prisma.inwardReceipt.findFirst({
        where: {
          supportTicketId: ticket.relatedReturnId,
          source: 'RETURN',
          status: { in: ['QA_PASSED', 'POSTED'] },
        },
        select: { id: true, number: true, status: true },
      });
      if (!inward) {
        throw new RefundOperationException({
          code: 'REFUND_NOT_ELIGIBLE',
          message:
            'Return refunds require Inventory Inward QA pass before payout',
          retryable: false,
        });
      }
    }

    if (
      ticket.razorpayRefundId &&
      (ticket.status === SupportTicketStatus.RESOLVED ||
        ticket.status === SupportTicketStatus.CLOSED)
    ) {
      return this.getTicket(ticket.id);
    }

    const isBooksRetry =
      ticket.razorpayRefundId &&
      (ticket.status === SupportTicketStatus.OPEN ||
        ticket.status === SupportTicketStatus.IN_PROGRESS);

    let amount = 0;
    let refundId: string | null = null;

    if (!isBooksRetry) {
      const claimed = await this.prisma.supportTicket.updateMany({
        where: {
          id: params.ticketId,
          type: SupportTicketType.REFUND_REQUEST,
          razorpayRefundId: null,
          status: {
            in: [SupportTicketStatus.OPEN, SupportTicketStatus.IN_PROGRESS],
          },
        },
        data: { status: SupportTicketStatus.IN_PROGRESS },
      });
      if (claimed.count === 0) {
        throw new RefundOperationException({
          code: 'REFUND_IN_PROGRESS',
          message:
            'This refund is already being processed — refresh the page, then retry if it failed',
          retryable: true,
        });
      }

      const siblings = await this.prisma.supportTicket.findMany({
        where: { orderId: ticket.orderId },
        select: {
          id: true,
          type: true,
          status: true,
          refundAmountPaise: true,
          razorpayRefundId: true,
        },
      });
      const remaining = remainingRefundablePaise(
        ticket.order.totalPaise,
        siblings,
        ticket.id,
      );
      const requested = ticket.refundAmountPaise ?? ticket.order.totalPaise;
      amount = Math.min(requested, remaining);
      if (amount <= 0) {
        await this.prisma.supportTicket.update({
          where: { id: ticket.id },
          data: { status: SupportTicketStatus.REJECTED },
        });
        throw new RefundOperationException({
          code: 'REFUND_NOTHING_LEFT',
          message: 'Nothing left to refund on this order — ticket rejected',
          retryable: false,
        });
      }

      await this.prisma.order.update({
        where: { id: ticket.order.id },
        data: { refundStatus: RefundStatus.PROCESSING },
      });

      try {
        if (ticket.order.razorpayPaymentId) {
          if (
            !this.payments.paymentsDisabled() &&
            !ticket.order.razorpayPaymentId.startsWith('mock_') &&
            !this.payments.getPublicKeyId()
          ) {
            throw new RefundOperationException({
              code: 'REFUND_RAZORPAY_NOT_CONFIGURED',
              message:
                'Razorpay is not configured — set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET, or use PAYMENTS_DISABLED=true for mock refunds',
              retryable: false,
            });
          }
          const refund = await this.payments.createRefund({
            paymentId: ticket.order.razorpayPaymentId,
            amountPaise: amount,
            notes: {
              orderNumber: ticket.order.orderNumber,
              ticket: ticket.ticketNumber,
            },
          });
          refundId = refund.id;
        } else if (
          this.payments.paymentsDisabled() ||
          ticket.order.razorpayPaymentId?.startsWith('mock_')
        ) {
          refundId = `manual_${ticket.ticketNumber}`;
        } else {
          throw new RefundOperationException({
            code: 'REFUND_NO_PAYMENT_ID',
            message:
              'Order has no Razorpay payment id — cannot refund via gateway. Reject the ticket or record a manual payout.',
            retryable: false,
          });
        }
      } catch (err) {
        const detail =
          err instanceof Error ? err.message : 'Razorpay refund failed';
        await this.recordRefundFailure(
          ticket.id,
          ticket.order.id,
          `Razorpay: ${detail}`,
          params.staffUserId,
        );
        if (err instanceof RefundOperationException) throw err;
        throw new RefundOperationException({
          code: 'REFUND_RAZORPAY_FAILED',
          message: 'Razorpay could not process this refund',
          detail,
          retryable: true,
        });
      }

      await this.prisma.supportTicket.update({
        where: { id: ticket.id },
        data: {
          razorpayRefundId: refundId ?? undefined,
          refundAmountPaise: amount,
        },
      });
    } else {
      const claimed = await this.prisma.supportTicket.updateMany({
        where: {
          id: params.ticketId,
          type: SupportTicketType.REFUND_REQUEST,
          razorpayRefundId: { not: null },
          status: SupportTicketStatus.IN_PROGRESS,
        },
        data: { status: SupportTicketStatus.IN_PROGRESS },
      });
      if (claimed.count === 0) {
        throw new RefundOperationException({
          code: 'REFUND_IN_PROGRESS',
          message:
            'Could not retry books completion — refresh and try again, or contact support if Razorpay already paid',
          retryable: true,
          razorpayRefundId: ticket.razorpayRefundId ?? undefined,
        });
      }
      refundId = ticket.razorpayRefundId;
      amount =
        ticket.refundAmountPaise ??
        ticket.order.refundAmountPaise ??
        ticket.order.totalPaise;
      await this.prisma.order.update({
        where: { id: ticket.order.id },
        data: { refundStatus: RefundStatus.PROCESSING },
      });
    }

    try {
      await this.finalizeApprovedRefund({
        ticket,
        order: ticket.order,
        amount,
        refundId: refundId!,
        staffUserId: params.staffUserId,
        staffLabel: params.staffLabel,
      });
    } catch (err) {
      const detail =
        err instanceof Error ? err.message : 'Books completion failed';
      await this.recordRefundFailure(
        ticket.id,
        ticket.order.id,
        `Books: ${detail}`,
        params.staffUserId,
      );
      throw new RefundOperationException({
        code: 'REFUND_BOOKS_FAILED',
        message:
          'Razorpay refund may have succeeded — books (ledger / credit note) did not complete. Retry approve to finish books only.',
        detail,
        razorpayRefundId: refundId ?? undefined,
        retryable: true,
      });
    }

    return this.getTicket(ticket.id);
  }

  private async recordRefundFailure(
    ticketId: string,
    orderId: string,
    body: string,
    staffUserId?: string,
  ) {
    await this.prisma.order.update({
      where: { id: orderId },
      data: { refundStatus: RefundStatus.FAILED },
    });
    await this.prisma.supportTicketMessage.create({
      data: {
        ticketId,
        authorKind: TicketMessageAuthor.SYSTEM,
        authorUserId: staffUserId,
        body: `Refund failed: ${body}`,
      },
    });
  }

  private async finalizeApprovedRefund(params: {
    ticket: {
      id: string;
      ticketNumber: string;
      orderId: string;
      relatedReturnId: string | null;
    };
    order: {
      id: string;
      orderNumber: string;
      totalPaise: number;
      refundedAt: Date | null;
    };
    amount: number;
    refundId: string;
    staffUserId?: string;
    staffLabel?: string;
  }) {
    const { ticket, order, amount, refundId } = params;

    const allTickets = await this.prisma.supportTicket.findMany({
      where: { orderId: order.id },
      select: {
        id: true,
        type: true,
        status: true,
        refundAmountPaise: true,
        razorpayRefundId: true,
      },
    });
    const completedPaise =
      sumCompletedRefundPaise(
        allTickets.map((t) =>
          t.id === ticket.id
            ? {
                ...t,
                status: SupportTicketStatus.RESOLVED,
                razorpayRefundId: refundId ?? undefined,
                refundAmountPaise: amount,
              }
            : t,
        ),
      ) || amount;

    const openSiblings = await this.prisma.supportTicket.count({
      where: {
        orderId: order.id,
        type: SupportTicketType.REFUND_REQUEST,
        id: { not: ticket.id },
        status: {
          in: [SupportTicketStatus.OPEN, SupportTicketStatus.IN_PROGRESS],
        },
      },
    });

    await this.prisma.order.update({
      where: { id: order.id },
      data: {
        refundStatus:
          openSiblings > 0 ? RefundStatus.PENDING : RefundStatus.COMPLETED,
        razorpayRefundId: refundId ?? undefined,
        refundedAt: openSiblings > 0 ? order.refundedAt : new Date(),
        refundAmountPaise: completedPaise,
      },
    });

    await this.finance.postOut({
      amountPaise: amount,
      label: `Refund · ${order.orderNumber} · ${ticket.ticketNumber}`,
      orderId: order.id,
      razorpayRefundId: refundId,
      createdBy: params.staffLabel,
    });

    await this.finance.issueCreditNote({
      orderId: order.id,
      supportTicketId: ticket.id,
      amountPaise: amount,
      razorpayRefundId: refundId,
      reason: `Refund · ${ticket.ticketNumber}`,
    });

    await this.prisma.$transaction(async (tx) => {
      await tx.supportTicket.update({
        where: { id: ticket.id },
        data: { status: SupportTicketStatus.RESOLVED },
      });
      await tx.supportTicketMessage.create({
        data: {
          ticketId: ticket.id,
          authorKind: TicketMessageAuthor.SYSTEM,
          authorUserId: params.staffUserId,
          body: `Refund of ₹${(amount / 100).toFixed(2)} completed.`,
        },
      });
      if (ticket.relatedReturnId) {
        await tx.supportTicket.update({
          where: { id: ticket.relatedReturnId },
          data: { status: SupportTicketStatus.RESOLVED },
        });
      }
    });
  }

  /** Customer cancels a return before reverse pickup / in-transit. */
  async cancelReturnByCustomer(params: {
    userId: string;
    ticketId: string;
  }) {
    const ticket = await this.prisma.supportTicket.findUnique({
      where: { id: params.ticketId },
      include: { order: true },
    });
    if (!ticket || ticket.userId !== params.userId) {
      throw new NotFoundException('Ticket not found');
    }
    if (ticket.type !== SupportTicketType.RETURN) {
      throw new BadRequestException('Not a return ticket');
    }
    const cancellable: SupportTicketStatus[] = [
      SupportTicketStatus.OPEN,
      SupportTicketStatus.IN_PROGRESS,
      SupportTicketStatus.AWAITING_SHIPMENT,
    ];
    if (!cancellable.includes(ticket.status)) {
      throw new BadRequestException(
        `Cannot cancel return in ${ticket.status.replace(/_/g, ' ').toLowerCase()} status`,
      );
    }
    if (!customerCanCancelReturn(ticket)) {
      throw new BadRequestException(
        'You can cancel a return until pickup. After the courier collects, we inspect then refund.',
      );
    }

    if (ticket.returnLabelAwb || ticket.returnShipmentExternalId) {
      await this.shipping
        .cancelReturnRvp({
          awbCode: ticket.returnLabelAwb,
          externalShipmentId: ticket.returnShipmentExternalId,
          ticketId: ticket.id,
        })
        .catch(() => undefined);
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.supportTicket.update({
        where: { id: ticket.id },
        data: {
          status: SupportTicketStatus.CLOSED,
          rvpStatus: ticket.returnLabelAwb
            ? RvpStatus.CANCELLED
            : RvpStatus.NONE,
        },
      });
      await tx.supportTicketMessage.create({
        data: {
          ticketId: ticket.id,
          authorKind: TicketMessageAuthor.CUSTOMER,
          authorUserId: params.userId,
          body: 'Customer cancelled this return request.',
        },
      });
    });

    void this.mailTicketStatus(
      ticket.id,
      'SUPPORT_CLOSED',
      'Your return request was cancelled as requested.',
      `Return cancelled · ${ticket.ticketNumber}`,
    );

    return this.getTicket(ticket.id);
  }

  /** Resolve or create a staff User row from JWT claims. */
  async resolveStaffUser(auth: {
    sub: string;
    email?: string;
    role: StaffRole;
  }) {
    if (auth.email) {
      const byEmail = await this.prisma.user.findFirst({
        where: { email: { equals: auth.email, mode: 'insensitive' } },
      });
      if (byEmail) {
        if (byEmail.role === StaffRole.CUSTOMER && auth.role !== StaffRole.CUSTOMER) {
          return this.prisma.user.update({
            where: { id: byEmail.id },
            data: { role: auth.role, cognitoSub: auth.sub },
          });
        }
        return byEmail;
      }
    }
    const bySub = await this.prisma.user.findUnique({
      where: { cognitoSub: auth.sub },
    });
    if (bySub) return bySub;
    return this.prisma.user.create({
      data: {
        cognitoSub: auth.sub,
        email: auth.email ?? `${auth.sub}@staff.local`,
        name: auth.email?.split('@')[0] ?? 'Staff',
        role: auth.role,
      },
    });
  }

  /**
   * Generic status change + optional customer note (emailed).
   * Return/refund RMA still uses the specialized action endpoints.
   */
  async updateTicketStatus(params: {
    ticketId: string;
    status: SupportTicketStatus;
    note?: string;
    staffUserId?: string;
  }) {
    const ticket = await this.prisma.supportTicket.findUnique({
      where: { id: params.ticketId },
    });
    if (!ticket) throw new NotFoundException('Ticket not found');

    if (ticket.status === params.status && !params.note?.trim()) {
      return this.getTicket(ticket.id);
    }

    const allowedByType: Partial<
      Record<SupportTicketType, SupportTicketStatus[]>
    > = {
      [SupportTicketType.SUPPORT]: [
        SupportTicketStatus.OPEN,
        SupportTicketStatus.RESOLVED,
        SupportTicketStatus.REJECTED,
      ],
      [SupportTicketType.REFUND_REQUEST]: [
        SupportTicketStatus.OPEN,
        SupportTicketStatus.RESOLVED,
        SupportTicketStatus.CLOSED,
        SupportTicketStatus.REJECTED,
      ],
      [SupportTicketType.RETURN]: [
        SupportTicketStatus.OPEN,
        SupportTicketStatus.RESOLVED,
        SupportTicketStatus.CLOSED,
        SupportTicketStatus.REJECTED,
      ],
    };
    const allowed = allowedByType[ticket.type] ?? [];
    if (!allowed.includes(params.status)) {
      throw new BadRequestException(
        `Cannot set status ${params.status} for ${ticket.type} tickets`,
      );
    }
    if (
      ticket.type === SupportTicketType.RETURN &&
      (params.status === SupportTicketStatus.AWAITING_SHIPMENT ||
        params.status === SupportTicketStatus.RECEIVED)
    ) {
      throw new BadRequestException(
        'Use Approve return or Mark received — do not set this status directly',
      );
    }

    const statusLabel = params.status.replace(/_/g, ' ').toLowerCase();
    const note = params.note?.trim();
    const body = note
      ? `Status updated to ${statusLabel}.\n\n${note}`
      : `Status updated to ${statusLabel}.`;

    await this.prisma.$transaction(async (tx) => {
      await tx.supportTicket.update({
        where: { id: ticket.id },
        data: { status: params.status },
      });
      await tx.supportTicketMessage.create({
        data: {
          ticketId: ticket.id,
          authorKind: TicketMessageAuthor.STAFF,
          authorUserId: params.staffUserId,
          body,
        },
      });
    });

    const eventByStatus: Partial<
      Record<
        SupportTicketStatus,
        Parameters<NotificationsService['sendSupportStatus']>[0]['event']
      >
    > = {
      [SupportTicketStatus.REJECTED]: 'SUPPORT_REJECTED',
      [SupportTicketStatus.RESOLVED]: 'SUPPORT_RESOLVED',
      [SupportTicketStatus.CLOSED]: 'SUPPORT_CLOSED',
      [SupportTicketStatus.RECEIVED]: 'SUPPORT_RECEIVED',
      [SupportTicketStatus.AWAITING_SHIPMENT]: 'SUPPORT_APPROVED',
    };
    const event = eventByStatus[params.status];
    if (event) {
      void this.mailTicketStatus(
        ticket.id,
        event,
        body,
        `Update · ${ticket.ticketNumber}`,
      );
    } else {
      const full = await this.prisma.supportTicket.findUnique({
        where: { id: ticket.id },
        include: {
          user: { select: { email: true, emailVerifiedAt: true } },
          order: { select: { email: true, orderNumber: true } },
        },
      });
      if (full) {
        const to = this.profileEmail(full.user);
        if (to) {
          void this.notifications
            .sendSupportReply({
              to,
              ticketNumber: full.ticketNumber,
              orderNumber: full.order.orderNumber,
              body,
            })
            .catch(() => {});
        }
      }
    }

    return this.getTicket(ticket.id);
  }
}
