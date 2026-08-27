import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  InspectDisposition,
  OrderStatus,
  Prisma,
  RefundStatus,
  ReturnReason,
  StaffRole,
  SupportTicketCategory,
  SupportTicketStatus,
  SupportTicketType,
  TicketMessageAuthor,
} from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { InventoryService } from '../inventory/inventory.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PaymentsService } from '../payments/payments.service';
import { SettingsService } from '../settings/settings.service';
import { FinanceService } from '../finance/finance.service';
import { AlertsService } from '../alerts/alerts.service';

type TicketItemLine = { orderItemId: string; quantity: number };
type AttachmentIn = { name: string; contentType: string; dataUrl: string };

@Injectable()
export class SupportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly payments: PaymentsService,
    private readonly finance: FinanceService,
    private readonly notifications: NotificationsService,
    private readonly inventory: InventoryService,
    private readonly alerts: AlertsService,
  ) {}

  private normalizeAttachments(raw?: AttachmentIn[]) {
    return (raw ?? []).slice(0, 3).map((a) => ({
      name: a.name.slice(0, 120),
      contentType: a.contentType.slice(0, 80),
      dataUrl: a.dataUrl.slice(0, 1_800_000),
    }));
  }

  /** Support mail goes to verified profile email only (not checkout email). */
  private profileEmail(
    user: { email: string | null; emailVerifiedAt?: Date | null } | null,
  ): string | null {
    if (!user?.emailVerifiedAt) return null;
    const u = user.email?.trim().toLowerCase();
    if (u && u.includes('@')) return u;
    return null;
  }

  private async mailTicketStatus(
    ticketId: string,
    event: Parameters<NotificationsService['sendSupportStatus']>[0]['event'],
    summary: string,
    subject?: string,
  ) {
    const ticket = await this.prisma.supportTicket.findUnique({
      where: { id: ticketId },
      include: {
        user: { select: { email: true, emailVerifiedAt: true } },
        order: { select: { email: true, orderNumber: true } },
      },
    });
    if (!ticket) return;
    const to = this.profileEmail(ticket.user);
    if (!to) return;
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
  }

  private ticketInclude = {
    messages: { orderBy: { createdAt: 'asc' as const } },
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
        items: true,
      },
    },
    user: { select: { id: true, email: true, name: true, phone: true } },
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
    createdAt: Date;
    updatedAt: Date;
    order: {
      id: string;
      orderNumber: string;
      email: string;
      status: OrderStatus;
      totalPaise: number;
      deliveredAt: Date | null;
      refundStatus: RefundStatus;
      refundAmountPaise: number | null;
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
    attachments?: { name: string; contentType: string; dataUrl: string }[];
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
      if (!params.items?.length) {
        throw new BadRequestException('Select at least one item to return');
      }
      this.validateReturnItems(order.items, params.items);
    }

    if (params.type === SupportTicketType.SUPPORT) {
      if (
        !params.category ||
        params.category === SupportTicketCategory.OTHER ||
        params.category === SupportTicketCategory.RETURN_REFUND
      ) {
        throw new BadRequestException(
          'Choose a topic (delivery, payment, damaged, or wrong item)',
        );
      }
    }

    if ((params.attachments?.length ?? 0) > 3) {
      throw new BadRequestException('Maximum 3 photos per ticket');
    }

    const attachments = this.normalizeAttachments(params.attachments);

    const ticketNumber = await this.nextTicketNumber(order.orderNumber);
    const category =
      params.category ??
      (params.type === SupportTicketType.RETURN
        ? SupportTicketCategory.RETURN_REFUND
        : params.type === SupportTicketType.REFUND_REQUEST
          ? SupportTicketCategory.PAYMENT_ISSUE
          : SupportTicketCategory.DELIVERY_ISSUE);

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
          refundAmountPaise:
            params.type === SupportTicketType.REFUND_REQUEST
              ? order.totalPaise
              : params.type === SupportTicketType.RETURN
                ? this.sumReturnPaise(order.items, params.items ?? [])
                : null,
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
      return created;
    });

    if (
      params.type === SupportTicketType.RETURN ||
      params.type === SupportTicketType.REFUND_REQUEST
    ) {
      void this.alerts
        .emit({
          type:
            params.type === SupportTicketType.RETURN
              ? 'return.opened'
              : 'refund.requested',
          severity: 'warning',
          title:
            params.type === SupportTicketType.RETURN
              ? `Return opened · ${order.orderNumber}`
              : `Refund requested · ${order.orderNumber}`,
          href: `/support?ticket=${ticket.id}`,
          payload: { ticketId: ticket.id, orderId: order.id },
        })
        .catch(() => {});
    }

    return this.getTicket(ticket.id).then(async (full) => {
      void this.mailTicketStatus(
        ticket.id,
        'SUPPORT_TICKET_OPENED',
        `We received your ${params.type === 'RETURN' ? 'return' : params.type === 'REFUND_REQUEST' ? 'refund' : 'support'} request (${ticket.ticketNumber}). Our team will follow up here and by email.`,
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
    status: OrderStatus;
    deliveredAt: Date | null;
  }) {
    if (order.status !== OrderStatus.DELIVERED) {
      throw new BadRequestException(
        'Returns are only available after delivery',
      );
    }
    const store = await this.settings.get();
    const deliveredAt = order.deliveredAt;
    if (!deliveredAt) {
      throw new BadRequestException(
        'Delivery date missing — contact support',
      );
    }
    const deadline = new Date(deliveredAt);
    deadline.setDate(deadline.getDate() + store.returnWindowDays);
    if (Date.now() > deadline.getTime()) {
      throw new BadRequestException(
        `Return window closed on ${deadline.toISOString().slice(0, 10)}`,
      );
    }
  }

  private validateReturnItems(
    orderItems: { id: string; quantity: number }[],
    lines: TicketItemLine[],
  ) {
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

  private sumReturnPaise(
    orderItems: { id: string; quantity: number; unitPaise: number }[],
    lines: TicketItemLine[],
  ) {
    const map = new Map(orderItems.map((i) => [i.id, i]));
    let total = 0;
    for (const line of lines) {
      const item = map.get(line.orderItemId);
      if (!item) continue;
      total += item.unitPaise * line.quantity;
    }
    return total;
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

    const store = await this.settings.get();
    const canCancel = (
      [
        OrderStatus.PENDING_PAYMENT,
        OrderStatus.PAID,
        OrderStatus.CONFIRMED,
      ] as OrderStatus[]
    ).includes(order.status);

    let canReturn = false;
    let returnBy: string | null = null;
    if (order.status === OrderStatus.DELIVERED && order.deliveredAt) {
      const deadline = new Date(order.deliveredAt);
      deadline.setDate(deadline.getDate() + store.returnWindowDays);
      returnBy = deadline.toISOString();
      canReturn = Date.now() <= deadline.getTime();
    }

    return {
      canCancel,
      canReturn,
      returnBy,
      returnWindowDays: store.returnWindowDays,
      returnShipBackDays: store.returnShipBackDays,
      deliveredAt: order.deliveredAt,
      status: order.status,
      refundStatus: order.refundStatus,
    };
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
    });
    return tickets.map((t) => this.toPublic(t));
  }

  async listAdmin(params: {
    type?: SupportTicketType;
    status?: SupportTicketStatus;
    q?: string;
    page?: number;
    pageSize?: number;
  }) {
    const page = Math.max(1, params.page ?? 1);
    const pageSize = Math.min(100, Math.max(1, params.pageSize ?? 30));
    const where: Prisma.SupportTicketWhereInput = {};
    if (params.type) where.type = params.type;
    if (params.status) where.status = params.status;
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
        where: params.type ? { type: params.type } : {},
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
      items: items.map((t) => this.toPublic(t)),
    };
  }

  async getTicket(id: string) {
    const ticket = await this.prisma.supportTicket.findUnique({
      where: { id },
      include: this.ticketInclude,
    });
    if (!ticket) throw new NotFoundException('Ticket not found');
    return this.toPublic(ticket);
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
    if (
      params.authorKind === TicketMessageAuthor.CUSTOMER &&
      params.authorUserId &&
      ticket.userId !== params.authorUserId
    ) {
      throw new NotFoundException('Ticket not found');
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
    if (
      ticket.status === SupportTicketStatus.OPEN &&
      params.authorKind === TicketMessageAuthor.STAFF
    ) {
      await this.prisma.supportTicket.update({
        where: { id: ticket.id },
        data: { status: SupportTicketStatus.IN_PROGRESS },
      });
    }
    return this.getTicket(params.ticketId);
  }

  async approveReturn(ticketId: string, staffUserId?: string) {
    const ticket = await this.prisma.supportTicket.findUnique({
      where: { id: ticketId },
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
    const store = await this.settings.get();
    const shipByAt = new Date();
    shipByAt.setDate(shipByAt.getDate() + store.returnShipBackDays);
    const exchangeFirst =
      ticket.returnReason === ReturnReason.WANT_EXCHANGE ||
      ticket.returnReason === ReturnReason.SIZE_FIT;
    const body = exchangeFirst
      ? `Return approved (exchange preferred). Ship by ${shipByAt.toISOString().slice(0, 10)}. We'll arrange a prepaid return label shortly, then send a replacement or size exchange.`
      : `Return approved. Please ship the item(s) by ${shipByAt.toISOString().slice(0, 10)}. Staff can issue a prepaid simulator return label from the console.`;

    await this.prisma.$transaction(async (tx) => {
      await tx.supportTicket.update({
        where: { id: ticketId },
        data: {
          status: SupportTicketStatus.AWAITING_SHIPMENT,
          approvedAt: new Date(),
          shipByAt,
        },
      });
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
    return this.getTicket(ticketId);
  }

  async issueReturnLabel(ticketId: string, staffUserId?: string) {
    const ticket = await this.prisma.supportTicket.findUnique({
      where: { id: ticketId },
      include: {
        user: { select: { email: true, emailVerifiedAt: true } },
        order: { select: { email: true, orderNumber: true } },
      },
    });
    if (!ticket) throw new NotFoundException('Ticket not found');
    if (ticket.type !== SupportTicketType.RETURN) {
      throw new BadRequestException('Not a return ticket');
    }
    if (ticket.status !== SupportTicketStatus.AWAITING_SHIPMENT) {
      throw new BadRequestException(
        'Issue return label only while awaiting shipment',
      );
    }
    if (ticket.returnLabelAwb) {
      throw new BadRequestException(
        `Return label already issued: ${ticket.returnLabelAwb}`,
      );
    }
    const awb = `SIM-RTN-${ticket.ticketNumber.replace(/\W/g, '').slice(-8).toUpperCase()}`;
    const to = this.profileEmail(ticket.user);
    if (!to) {
      throw new BadRequestException(
        'Customer has no verified profile email — cannot send return label',
      );
    }

    const mailed = await this.notifications.sendSupportStatus({
      to,
      ticketNumber: ticket.ticketNumber,
      orderNumber: ticket.order.orderNumber,
      event: 'SUPPORT_RETURN_LABEL',
      subject: `Prepaid return label · ${ticket.ticketNumber}`,
      summary: `Your prepaid return label is ready (simulator / test mode).\nAWB: ${awb}\nOrder ${ticket.order.orderNumber}. Pack the item(s) securely and hand over to the courier with this AWB.`,
    });
    if (!mailed.ok && !mailed.skipped) {
      throw new BadRequestException(
        mailed.error || 'Failed to email return label',
      );
    }
    if (mailed.skipped) {
      throw new BadRequestException(
        'Return-label email is disabled in Console → Email settings',
      );
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.supportTicket.update({
        where: { id: ticketId },
        data: { returnLabelAwb: awb },
      });
      await tx.supportTicketMessage.create({
        data: {
          ticketId,
          authorKind: TicketMessageAuthor.SYSTEM,
          authorUserId: staffUserId,
          body: `Prepaid return label issued (simulator): ${awb}. Emailed to customer.`,
          emailedAt: new Date(),
        },
      });
    });
    return this.getTicket(ticketId);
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
    void this.mailTicketStatus(
      ticketId,
      'SUPPORT_REJECTED',
      reason.trim() || 'Request declined',
      `Update · ticket rejected`,
    );
    return this.getTicket(ticketId);
  }

  async markReceived(ticketId: string, staffUserId?: string) {
    const ticket = await this.prisma.supportTicket.findUnique({
      where: { id: ticketId },
    });
    if (!ticket) throw new NotFoundException('Ticket not found');
    if (ticket.type !== SupportTicketType.RETURN) {
      throw new BadRequestException('Not a return ticket');
    }
    if (ticket.status !== SupportTicketStatus.AWAITING_SHIPMENT) {
      throw new BadRequestException('Return is not awaiting shipment');
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.supportTicket.update({
        where: { id: ticketId },
        data: {
          status: SupportTicketStatus.RECEIVED,
          receivedAt: new Date(),
        },
      });
      await tx.supportTicketMessage.create({
        data: {
          ticketId,
          authorKind: TicketMessageAuthor.SYSTEM,
          authorUserId: staffUserId,
          body: 'Parcel marked as received. Awaiting inspection.',
        },
      });
    });
    void this.mailTicketStatus(
      ticketId,
      'SUPPORT_RECEIVED',
      'Parcel marked as received. Awaiting inspection.',
    );
    return this.getTicket(ticketId);
  }

  async inspectReturn(params: {
    ticketId: string;
    disposition: InspectDisposition;
    note?: string;
    staffUserId?: string;
  }) {
    const ticket = await this.prisma.supportTicket.findUnique({
      where: { id: params.ticketId },
      include: { order: { include: { items: true } } },
    });
    if (!ticket) throw new NotFoundException('Ticket not found');
    if (ticket.type !== SupportTicketType.RETURN) {
      throw new BadRequestException('Not a return ticket');
    }
    if (ticket.status !== SupportTicketStatus.RECEIVED) {
      throw new BadRequestException('Mark received before inspection');
    }

    const lines = (ticket.itemsJson as TicketItemLine[] | null) ?? [];

    const refundTicketId = await this.prisma.$transaction(async (tx) => {
      if (params.disposition === InspectDisposition.RESTOCK) {
        const linesForStock = lines
          .map((line) => {
            const item = ticket.order.items.find(
              (i) => i.id === line.orderItemId,
            );
            if (!item?.variantId) return null;
            return {
              variantId: item.variantId,
              quantity: line.quantity,
            };
          })
          .filter((x): x is { variantId: string; quantity: number } => !!x);
        if (linesForStock.length) {
          await this.inventory.restock(
            tx,
            linesForStock,
            ticket.order.fulfillmentWarehouseId,
          );
        }
      }

      await tx.supportTicket.update({
        where: { id: ticket.id },
        data: {
          disposition: params.disposition,
          inspectedAt: new Date(),
          status: SupportTicketStatus.RESOLVED,
        },
      });
      await tx.supportTicketMessage.create({
        data: {
          ticketId: ticket.id,
          authorKind: TicketMessageAuthor.SYSTEM,
          authorUserId: params.staffUserId,
          body:
            params.note?.trim() ||
            `Inspection complete · ${params.disposition}${
              params.disposition === InspectDisposition.RESTOCK
                ? ' · inventory restocked'
                : ''
            }`,
        },
      });

      if (params.disposition !== InspectDisposition.REJECTED) {
        const amount =
          ticket.refundAmountPaise ??
          this.sumReturnPaise(ticket.order.items, lines);
        const refundNumber = await this.nextTicketNumber(
          ticket.order.orderNumber,
        );
        const refundTicket = await tx.supportTicket.create({
          data: {
            ticketNumber: refundNumber,
            userId: ticket.userId,
            orderId: ticket.orderId,
            type: SupportTicketType.REFUND_REQUEST,
            category: SupportTicketCategory.PAYMENT_ISSUE,
            message: `Refund after return ${ticket.ticketNumber}`,
            status: SupportTicketStatus.OPEN,
            refundAmountPaise: amount,
            relatedReturnId: ticket.id,
          },
        });
        await tx.supportTicketMessage.create({
          data: {
            ticketId: refundTicket.id,
            authorKind: TicketMessageAuthor.SYSTEM,
            body: `Refund request opened from return ${ticket.ticketNumber}. Awaiting money approval.`,
          },
        });
        return refundTicket.id;
      }
      return null;
    });

    void this.mailTicketStatus(
      params.ticketId,
      'SUPPORT_RESOLVED',
      params.note?.trim() ||
        `Inspection complete · ${params.disposition}.`,
    );
    if (refundTicketId) {
      void this.mailTicketStatus(
        refundTicketId,
        'SUPPORT_REFUND_PENDING',
        'A refund was requested and is awaiting Finance approval. We’ll email again when payment is completed.',
        'Refund awaiting approval',
      );
    }

    return this.getTicket(params.ticketId);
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
    if (!ticket) throw new NotFoundException('Ticket not found');
    if (ticket.type !== SupportTicketType.REFUND_REQUEST) {
      throw new BadRequestException('Not a refund ticket');
    }
    if (
      ticket.status === SupportTicketStatus.RESOLVED ||
      ticket.status === SupportTicketStatus.CLOSED
    ) {
      throw new BadRequestException('Refund already processed');
    }

    const amount = ticket.refundAmountPaise ?? ticket.order.totalPaise;
    const order = ticket.order;

    // Keep cumulative refund total on the order (multi-pack fails).
    const priorOnOrder = order.refundAmountPaise ?? 0;
    const cumulative =
      order.refundStatus === RefundStatus.NONE
        ? amount
        : Math.max(priorOnOrder, amount);

    await this.prisma.supportTicket.update({
      where: { id: ticket.id },
      data: { status: SupportTicketStatus.IN_PROGRESS },
    });

    await this.prisma.order.update({
      where: { id: order.id },
      data: {
        refundStatus: RefundStatus.PROCESSING,
        refundAmountPaise: cumulative,
      },
    });

    try {
      let refundId: string | null = null;
      if (order.razorpayPaymentId) {
        const refund = await this.payments.createRefund({
          paymentId: order.razorpayPaymentId,
          amountPaise: amount,
          notes: {
            orderNumber: order.orderNumber,
            ticket: ticket.ticketNumber,
          },
        });
        refundId = refund.id;
      } else {
        refundId = `manual_${ticket.ticketNumber}`;
      }

      const openSiblings = await this.prisma.supportTicket.count({
        where: {
          orderId: order.id,
          type: SupportTicketType.REFUND_REQUEST,
          id: { not: ticket.id },
          status: {
            in: [
              SupportTicketStatus.OPEN,
              SupportTicketStatus.IN_PROGRESS,
            ],
          },
        },
      });

      await this.prisma.order.update({
        where: { id: order.id },
        data: {
          refundStatus:
            openSiblings > 0
              ? RefundStatus.PENDING
              : RefundStatus.COMPLETED,
          razorpayRefundId: refundId,
          refundedAt: openSiblings > 0 ? order.refundedAt : new Date(),
          refundAmountPaise: cumulative,
        },
      });

      await this.finance.postOut({
        amountPaise: amount,
        label: `Refund · ${order.orderNumber} · ${ticket.ticketNumber}`,
        orderId: order.id,
        razorpayRefundId: refundId ?? undefined,
        createdBy: params.staffLabel,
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
      });
    } catch (err) {
      await this.prisma.order.update({
        where: { id: order.id },
        data: { refundStatus: RefundStatus.FAILED },
      });
      await this.prisma.supportTicketMessage.create({
        data: {
          ticketId: ticket.id,
          authorKind: TicketMessageAuthor.SYSTEM,
          body: `Refund failed: ${
            err instanceof Error ? err.message : 'unknown error'
          }`,
        },
      });
      throw new BadRequestException('Refund payment failed — retry later');
    }

    const amountInr = (amount / 100).toFixed(2);
    void this.mailTicketStatus(
      ticket.id,
      'SUPPORT_REFUND_PAID',
      `Refund of ₹${amountInr} for order ${order.orderNumber} has been completed.`,
      `Refund paid · ${ticket.ticketNumber}`,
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

  listStaff() {
    return this.prisma.user.findMany({
      where: { role: { not: StaffRole.CUSTOMER } },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        cognitoSub: true,
        createdAt: true,
        updatedAt: true,
      },
    });
  }

  async updateStaffRole(params: {
    userId: string;
    role: StaffRole;
    actorRole: StaffRole;
  }) {
    if (
      params.actorRole !== StaffRole.OWNER &&
      params.actorRole !== StaffRole.ADMIN
    ) {
      throw new BadRequestException('Not allowed');
    }
    if (params.role === StaffRole.CUSTOMER) {
      throw new BadRequestException('Cannot set staff to CUSTOMER here');
    }
    if (
      params.actorRole === StaffRole.ADMIN &&
      (params.role === StaffRole.OWNER || params.role === StaffRole.ADMIN)
    ) {
      throw new BadRequestException('ADMIN cannot assign OWNER/ADMIN');
    }
    const user = await this.prisma.user.findUnique({
      where: { id: params.userId },
    });
    if (!user || user.role === StaffRole.CUSTOMER) {
      throw new NotFoundException('Staff user not found');
    }
    if (user.role === StaffRole.OWNER && params.actorRole !== StaffRole.OWNER) {
      throw new BadRequestException('Cannot change OWNER role');
    }
    return this.prisma.user.update({
      where: { id: user.id },
      data: { role: params.role },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        cognitoSub: true,
        createdAt: true,
        updatedAt: true,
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
        SupportTicketStatus.IN_PROGRESS,
        SupportTicketStatus.RESOLVED,
        SupportTicketStatus.CLOSED,
        SupportTicketStatus.REJECTED,
      ],
      [SupportTicketType.REFUND_REQUEST]: [
        SupportTicketStatus.OPEN,
        SupportTicketStatus.IN_PROGRESS,
        SupportTicketStatus.RESOLVED,
        SupportTicketStatus.CLOSED,
        SupportTicketStatus.REJECTED,
      ],
      [SupportTicketType.RETURN]: [
        SupportTicketStatus.OPEN,
        SupportTicketStatus.IN_PROGRESS,
        SupportTicketStatus.AWAITING_SHIPMENT,
        SupportTicketStatus.RECEIVED,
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
