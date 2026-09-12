import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  InwardLineQa,
  InwardSource,
  InwardStatus,
  InspectDisposition,
  Prisma,
  RefundTicketSource,
  SupportTicketCategory,
  SupportTicketStatus,
  SupportTicketType,
  TicketMessageAuthor,
} from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { remainingRefundablePaise } from '../orders/refund-remaining.util';
import { NotificationsService } from '../notifications/notifications.service';
import { accountTicketUrl } from '../notifications/email-layout';
import { InventoryService } from './inventory.service';

function qaFailCustomerMessage(reason: string): string {
  return `We could not approve this return. ${reason} There is no refund. Email us within 7 days if you want the piece sent back — you pay postage.`;
}

type CreateLine = {
  variantId: string;
  quantity: number;
  orderItemId?: string | null;
};

@Injectable()
export class InwardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inventory: InventoryService,
    @Optional() private readonly notifications?: NotificationsService,
  ) {}

  private async nextNumber() {
    const day = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const count = await this.prisma.inwardReceipt.count({
      where: { number: { startsWith: `INW-${day}` } },
    });
    return `INW-${day}-${String(count + 1).padStart(3, '0')}`;
  }

  private async nextTicketNumber(orderNumber: string) {
    const tail = orderNumber.replace(/\W/g, '').slice(-4).toUpperCase();
    return `YK-${tail}-${Date.now().toString(36).slice(-4).toUpperCase()}`;
  }

  private profileEmail(
    user: { email: string | null; emailVerifiedAt?: Date | null } | null,
  ): string | null {
    if (!user?.emailVerifiedAt) return null;
    const u = user.email?.trim().toLowerCase();
    if (u && u.includes('@')) return u;
    return null;
  }

  private async mailRefundPending(ticketId: string) {
    if (!this.notifications) return;
    const ticket = await this.prisma.supportTicket.findUnique({
      where: { id: ticketId },
      include: {
        user: { select: { email: true, emailVerifiedAt: true } },
        order: { select: { orderNumber: true } },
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
        event: 'SUPPORT_REFUND_PENDING',
        subject: `Refund in progress · ${ticket.ticketNumber}`,
        summary: `We're processing your refund for order ${ticket.order.orderNumber}. Follow status on your order page.`,
      })
      .catch(() => {});
  }

  private async mailQaFailed(ticketId: string, note?: string) {
    if (!this.notifications) return;
    const ticket = await this.prisma.supportTicket.findUnique({
      where: { id: ticketId },
      include: {
        user: { select: { email: true, emailVerifiedAt: true } },
        order: { select: { orderNumber: true } },
      },
    });
    if (!ticket) return;
    const to = this.profileEmail(ticket.user);
    if (!to) return;
    const reason = note?.trim() || '';
    await this.notifications
      .sendSupportStatus({
        to,
        ticketNumber: ticket.ticketNumber,
        orderNumber: ticket.order.orderNumber,
        event: 'SUPPORT_REJECTED',
        subject: `Return not approved · ${ticket.ticketNumber}`,
        headline: 'Return not approved',
        lead: 'We inspected the return and could not approve a refund.',
        summary: qaFailCustomerMessage(reason),
        detailRows: reason ? [{ label: 'Reason', value: reason }] : undefined,
        ctaHref: accountTicketUrl(ticket.id),
        ctaLabel: 'View ticket',
      })
      .catch(() => {});
  }

  private receiptInclude() {
    return {
      warehouse: {
        select: { id: true, code: true, name: true, pincode: true },
      },
      supportTicket: {
        select: {
          id: true,
          ticketNumber: true,
          status: true,
          type: true,
          refundAmountPaise: true,
        },
      },
      order: { select: { id: true, orderNumber: true } },
      lines: {
        include: {
          variant: {
            select: {
              id: true,
              sku: true,
              size: true,
              product: {
                select: {
                  id: true,
                  name: true,
                  images: {
                    orderBy: { sortOrder: 'asc' as const },
                    take: 1,
                    select: { url: true },
                  },
                },
              },
            },
          },
          orderItem: {
            select: {
              id: true,
              productName: true,
              imageUrl: true,
              size: true,
            },
          },
        },
      },
    } satisfies Prisma.InwardReceiptInclude;
  }

  async list(params: {
    status?: InwardStatus;
    source?: InwardSource;
    q?: string;
    page?: number;
    pageSize?: number;
  }) {
    const page = Math.max(1, params.page ?? 1);
    const pageSize = Math.min(100, Math.max(1, params.pageSize ?? 30));
    const where: Prisma.InwardReceiptWhereInput = {};
    if (params.status) where.status = params.status;
    if (params.source) where.source = params.source;
    if (params.q?.trim()) {
      const q = params.q.trim();
      where.OR = [
        { number: { contains: q, mode: 'insensitive' } },
        { note: { contains: q, mode: 'insensitive' } },
        {
          supportTicket: {
            ticketNumber: { contains: q, mode: 'insensitive' },
          },
        },
        { order: { orderNumber: { contains: q, mode: 'insensitive' } } },
      ];
    }
    const [total, items] = await Promise.all([
      this.prisma.inwardReceipt.count({ where }),
      this.prisma.inwardReceipt.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: this.receiptInclude(),
      }),
    ]);
    return {
      items,
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    };
  }

  async get(id: string) {
    const row = await this.prisma.inwardReceipt.findUnique({
      where: { id },
      include: this.receiptInclude(),
    });
    if (!row) throw new NotFoundException('Inward not found');
    return row;
  }

  async createPurchase(params: {
    warehouseId: string;
    note?: string;
    lines: CreateLine[];
    createdBy?: string;
  }) {
    if (!params.lines?.length) {
      throw new BadRequestException('Add at least one line');
    }
    for (const line of params.lines) {
      if (!line.variantId || line.quantity < 1) {
        throw new BadRequestException('Each line needs variantId and quantity ≥ 1');
      }
    }
    const wh = await this.prisma.warehouse.findUnique({
      where: { id: params.warehouseId },
    });
    if (!wh?.isActive) {
      throw new BadRequestException('Warehouse not found or inactive');
    }
    const number = await this.nextNumber();
    return this.prisma.inwardReceipt.create({
      data: {
        number,
        source: InwardSource.PURCHASE,
        status: InwardStatus.DRAFT,
        warehouseId: params.warehouseId,
        note: params.note?.trim() || null,
        lines: {
          create: params.lines.map((l) => ({
            variantId: l.variantId,
            quantity: l.quantity,
            orderItemId: l.orderItemId || null,
          })),
        },
      },
      include: this.receiptInclude(),
    });
  }

  /**
   * Upsert RETURN inward when parcel arrives at warehouse.
   * Idempotent on supportTicketId.
   */
  async ensureReturnInward(ticketId: string) {
    const existing = await this.prisma.inwardReceipt.findFirst({
      where: {
        supportTicketId: ticketId,
        source: InwardSource.RETURN,
        status: { not: InwardStatus.CANCELLED },
      },
      include: this.receiptInclude(),
    });
    if (existing) return existing;

    const ticket = await this.prisma.supportTicket.findUnique({
      where: { id: ticketId },
      include: {
        order: {
          include: {
            items: true,
            fulfillmentWarehouse: true,
          },
        },
      },
    });
    if (!ticket || ticket.type !== SupportTicketType.RETURN) {
      throw new BadRequestException('Not a return ticket');
    }

    const linesJson =
      (ticket.itemsJson as { orderItemId: string; quantity: number }[] | null) ??
      [];
    const lines: CreateLine[] = [];
    for (const row of linesJson) {
      const item = ticket.order.items.find((i) => i.id === row.orderItemId);
      if (!item?.variantId) continue;
      lines.push({
        variantId: item.variantId,
        quantity: row.quantity,
        orderItemId: item.id,
      });
    }
    if (!lines.length) {
      throw new BadRequestException('Return has no stockable lines');
    }

    const warehouseId =
      (
        await this.prisma.warehouse.findFirst({
          where: { isPrimary: true, isActive: true },
        })
      )?.id || ticket.order.fulfillmentWarehouseId;
    if (!warehouseId) {
      throw new BadRequestException('No warehouse for return inward');
    }

    const number = await this.nextNumber();
    return this.prisma.inwardReceipt.create({
      data: {
        number,
        source: InwardSource.RETURN,
        status: InwardStatus.RECEIVED,
        warehouseId,
        supportTicketId: ticket.id,
        orderId: ticket.orderId,
        note: `Auto from return ${ticket.ticketNumber}`,
        lines: {
          create: lines.map((l) => ({
            variantId: l.variantId,
            quantity: l.quantity,
            orderItemId: l.orderItemId || null,
          })),
        },
      },
      include: this.receiptInclude(),
    });
  }

  async confirmReceive(id: string, staffLabel?: string) {
    const receipt = await this.prisma.inwardReceipt.findUnique({
      where: { id },
    });
    if (!receipt) throw new NotFoundException('Inward not found');
    if (
      receipt.status !== InwardStatus.DRAFT &&
      receipt.status !== InwardStatus.RECEIVED
    ) {
      throw new BadRequestException(
        `Cannot confirm receive from status ${receipt.status}`,
      );
    }
    if (receipt.status === InwardStatus.RECEIVED) {
      return this.get(id);
    }
    await this.prisma.inwardReceipt.update({
      where: { id },
      data: {
        status: InwardStatus.RECEIVED,
        note: receipt.note
          ? receipt.note
          : staffLabel
            ? `Received by ${staffLabel}`
            : receipt.note,
      },
    });
    return this.get(id);
  }

  async qa(params: {
    id: string;
    result: 'PASS' | 'FAIL';
    note?: string;
    staffLabel?: string;
    lineResults?: Array<{
      lineId: string;
      result: 'PASS' | 'FAIL';
      failReason?: string;
    }>;
  }) {
    const receipt = await this.prisma.inwardReceipt.findUnique({
      where: { id: params.id },
      include: { lines: true, supportTicket: true, order: true },
    });
    if (!receipt) throw new NotFoundException('Inward not found');
    if (receipt.status !== InwardStatus.RECEIVED) {
      throw new BadRequestException('Confirm receive before QA');
    }

    const pass = params.result === 'PASS';
    const failReason = params.note?.trim() || '';
    if (!pass && failReason.length < 3) {
      throw new BadRequestException('Add a reason for QA fail');
    }
    const status = pass ? InwardStatus.QA_PASSED : InwardStatus.QA_FAILED;

    await this.prisma.$transaction(async (tx) => {
      if (params.lineResults?.length) {
        for (const lr of params.lineResults) {
          await tx.inwardLine.update({
            where: { id: lr.lineId },
            data: {
              qaResult:
                lr.result === 'PASS' ? InwardLineQa.PASS : InwardLineQa.FAIL,
              failReason: lr.failReason?.trim() || null,
            },
          });
        }
      } else {
        await tx.inwardLine.updateMany({
          where: { receiptId: receipt.id },
          data: {
            qaResult: pass ? InwardLineQa.PASS : InwardLineQa.FAIL,
            failReason: pass ? null : params.note?.trim() || null,
          },
        });
      }

      await tx.inwardReceipt.update({
        where: { id: receipt.id },
        data: {
          status,
          qaNote: params.note?.trim() || null,
          qaBy: params.staffLabel || null,
        },
      });

      if (!pass && receipt.supportTicketId) {
        await tx.supportTicket.update({
          where: { id: receipt.supportTicketId },
          data: {
            disposition: InspectDisposition.REJECTED,
            inspectedAt: new Date(),
            status: SupportTicketStatus.CLOSED,
          },
        });
        await tx.supportTicketMessage.create({
          data: {
            ticketId: receipt.supportTicketId,
            authorKind: TicketMessageAuthor.SYSTEM,
            body: qaFailCustomerMessage(failReason),
          },
        });
      }
    });

    if (pass) {
      return this.post(params.id, params.staffLabel);
    }
    if (!pass && receipt.supportTicketId) {
      void this.mailQaFailed(receipt.supportTicketId, params.note);
    }
    return this.get(params.id);
  }

  /**
   * Post stock for QA-passed lines. Opens Finance refund for RETURN source.
   */
  async post(id: string, staffLabel?: string) {
    const receipt = await this.prisma.inwardReceipt.findUnique({
      where: { id },
      include: {
        lines: true,
        supportTicket: true,
        order: { include: { items: true } },
      },
    });
    if (!receipt) throw new NotFoundException('Inward not found');

    if (receipt.status === InwardStatus.POSTED) {
      return this.get(id);
    }
    if (receipt.status !== InwardStatus.QA_PASSED) {
      throw new BadRequestException('QA pass required before post');
    }

    let refundPendingTicketId: string | null = null;

    const passLines = receipt.lines.filter(
      (l) => !l.qaResult || l.qaResult === InwardLineQa.PASS,
    );
    if (!passLines.length) {
      throw new BadRequestException('No passing lines to post');
    }

    await this.prisma.$transaction(async (tx) => {
      for (const line of passLines) {
        await this.inventory.restock(
          tx,
          [{ variantId: line.variantId, quantity: line.quantity }],
          receipt.warehouseId,
        );
        await tx.inventoryAdjustment.create({
          data: {
            variantId: line.variantId,
            warehouseId: receipt.warehouseId,
            delta: line.quantity,
            reason: `inward:${receipt.number}`,
            note: receipt.source === InwardSource.RETURN ? 'Return restock' : 'Purchase inward',
            createdBy: staffLabel || null,
          },
        });
      }

      await tx.inwardReceipt.update({
        where: { id: receipt.id },
        data: {
          status: InwardStatus.POSTED,
          postedAt: new Date(),
        },
      });

      if (
        receipt.source === InwardSource.RETURN &&
        receipt.supportTicketId &&
        receipt.order
      ) {
        const ticket = await tx.supportTicket.findUnique({
          where: { id: receipt.supportTicketId },
        });
        if (!ticket) return;

        await tx.supportTicket.update({
          where: { id: ticket.id },
          data: {
            disposition: InspectDisposition.RESTOCK,
            inspectedAt: new Date(),
            status: SupportTicketStatus.RESOLVED,
          },
        });
        await tx.supportTicketMessage.create({
          data: {
            ticketId: ticket.id,
            authorKind: TicketMessageAuthor.SYSTEM,
            body: `Inward ${receipt.number} QA passed · stock posted. Refund request opened for Finance.`,
          },
        });

        const existingRefund = await tx.supportTicket.findFirst({
          where: {
            relatedReturnId: ticket.id,
            type: SupportTicketType.REFUND_REQUEST,
          },
        });
        if (!existingRefund) {
          const siblings = await tx.supportTicket.findMany({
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
            receipt.order.totalPaise,
            siblings,
          );
          const amount = Math.min(
            ticket.refundAmountPaise ?? remaining,
            remaining,
          );
          if (amount > 0) {
            const refundNumber = await this.nextTicketNumber(
              receipt.order.orderNumber,
            );
            const refundTicket = await tx.supportTicket.create({
              data: {
                ticketNumber: refundNumber,
                userId: ticket.userId,
                orderId: ticket.orderId,
                type: SupportTicketType.REFUND_REQUEST,
                category: SupportTicketCategory.RETURN_REFUND,
                message: `Refund after return ${ticket.ticketNumber} (inward ${receipt.number})`,
                status: SupportTicketStatus.OPEN,
                refundAmountPaise: amount,
                relatedReturnId: ticket.id,
                reverseFeePaise: ticket.reverseFeePaise,
                marketId: ticket.marketId ?? receipt.order.marketId,
                refundSource: RefundTicketSource.RETURN,
              },
            });
            await tx.supportTicketMessage.create({
              data: {
                ticketId: refundTicket.id,
                authorKind: TicketMessageAuthor.SYSTEM,
                body: `Refund request from inward ${receipt.number}. Awaiting Finance approval.`,
              },
            });
            refundPendingTicketId = refundTicket.id;
          }
        }
      }
    });

    if (refundPendingTicketId) {
      void this.mailRefundPending(refundPendingTicketId);
    }

    return this.get(id);
  }
}
