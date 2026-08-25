import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  ExpenseStatus,
  LedgerDirection,
  Prisma,
  StaffRole,
} from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AlertsService, AuditService } from '../alerts/alerts.service';

@Injectable()
export class FinanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly alerts: AlertsService,
    private readonly audit: AuditService,
  ) {}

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
        if (
          byEmail.role === StaffRole.CUSTOMER &&
          auth.role !== StaffRole.CUSTOMER
        ) {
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

  async postIn(params: {
    amountPaise: number;
    label: string;
    orderId?: string;
    razorpayPaymentId?: string;
    createdBy?: string;
  }) {
    if (params.amountPaise <= 0) return null;
    if (params.orderId) {
      const existing = await this.prisma.cashLedgerEntry.findFirst({
        where: {
          orderId: params.orderId,
          direction: LedgerDirection.IN,
        },
      });
      if (existing) return existing;
    }
    return this.prisma.cashLedgerEntry.create({
      data: {
        direction: LedgerDirection.IN,
        amountPaise: params.amountPaise,
        label: params.label,
        orderId: params.orderId,
        razorpayPaymentId: params.razorpayPaymentId,
        createdBy: params.createdBy,
      },
    });
  }

  async postOut(params: {
    amountPaise: number;
    label: string;
    orderId?: string;
    razorpayRefundId?: string;
    expenseId?: string;
    createdBy?: string;
  }) {
    if (params.amountPaise <= 0) return null;
    if (params.razorpayRefundId) {
      const existing = await this.prisma.cashLedgerEntry.findFirst({
        where: { razorpayRefundId: params.razorpayRefundId },
      });
      if (existing) return existing;
    }
    if (params.expenseId) {
      const existing = await this.prisma.cashLedgerEntry.findFirst({
        where: { expenseId: params.expenseId },
      });
      if (existing) return existing;
    }
    return this.prisma.cashLedgerEntry.create({
      data: {
        direction: LedgerDirection.OUT,
        amountPaise: params.amountPaise,
        label: params.label,
        orderId: params.orderId,
        razorpayRefundId: params.razorpayRefundId,
        expenseId: params.expenseId,
        createdBy: params.createdBy,
      },
    });
  }

  async overview(params?: { from?: Date; to?: Date }) {
    const where: Prisma.CashLedgerEntryWhereInput = {};
    if (params?.from || params?.to) {
      where.createdAt = {};
      if (params.from) where.createdAt.gte = params.from;
      if (params.to) where.createdAt.lte = params.to;
    }
    const rows = await this.prisma.cashLedgerEntry.groupBy({
      by: ['direction'],
      where,
      _sum: { amountPaise: true },
    });
    let inPaise = 0;
    let outPaise = 0;
    for (const r of rows) {
      const sum = r._sum.amountPaise ?? 0;
      if (r.direction === LedgerDirection.IN) inPaise = sum;
      else outPaise = sum;
    }
    return {
      inPaise,
      outPaise,
      netPaise: inPaise - outPaise,
    };
  }

  listEntries(params?: {
    from?: Date;
    to?: Date;
    direction?: LedgerDirection;
    page?: number;
    pageSize?: number;
  }) {
    const page = Math.max(1, params?.page ?? 1);
    const pageSize = Math.min(100, Math.max(1, params?.pageSize ?? 50));
    const where: Prisma.CashLedgerEntryWhereInput = {};
    if (params?.direction) where.direction = params.direction;
    if (params?.from || params?.to) {
      where.createdAt = {};
      if (params.from) where.createdAt.gte = params.from;
      if (params.to) where.createdAt.lte = params.to;
    }
    return this.prisma.$transaction(async (tx) => {
      const [total, items] = await Promise.all([
        tx.cashLedgerEntry.count({ where }),
        tx.cashLedgerEntry.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          skip: (page - 1) * pageSize,
          take: pageSize,
          include: {
            order: { select: { orderNumber: true } },
            expense: { select: { title: true, status: true } },
          },
        }),
      ]);
      return {
        total,
        page,
        pageSize,
        items: items.map((e) => ({
          id: e.id,
          direction: e.direction,
          amountPaise: e.amountPaise,
          label: e.label,
          orderId: e.orderId,
          orderNumber: e.order?.orderNumber ?? null,
          razorpayPaymentId: e.razorpayPaymentId,
          razorpayRefundId: e.razorpayRefundId,
          expenseId: e.expenseId,
          expenseTitle: e.expense?.title ?? null,
          createdBy: e.createdBy,
          createdAt: e.createdAt,
        })),
      };
    });
  }

  listExpenses(params?: {
    status?: ExpenseStatus;
    page?: number;
    pageSize?: number;
  }) {
    const page = Math.max(1, params?.page ?? 1);
    const pageSize = Math.min(100, Math.max(1, params?.pageSize ?? 50));
    const where: Prisma.ExpenseWhereInput = {};
    if (params?.status) where.status = params.status;
    return this.prisma.$transaction(async (tx) => {
      const [total, items] = await Promise.all([
        tx.expense.count({ where }),
        tx.expense.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          skip: (page - 1) * pageSize,
          take: pageSize,
          include: {
            submittedBy: { select: { email: true, name: true } },
            approvedBy: { select: { email: true, name: true } },
          },
        }),
      ]);
      return { total, page, pageSize, items };
    });
  }

  async submitExpense(params: {
    title: string;
    amountPaise: number;
    note?: string;
    submittedById: string;
  }) {
    const expense = await this.prisma.expense.create({
      data: {
        title: params.title.trim(),
        amountPaise: params.amountPaise,
        note: params.note?.trim() || null,
        submittedById: params.submittedById,
      },
      include: {
        submittedBy: { select: { email: true, name: true } },
      },
    });
    void this.alerts
      .emit({
        type: 'expense.submitted',
        severity: 'warning',
        title: `Expense submitted · ${expense.title}`,
        href: '/finance',
        payload: { expenseId: expense.id, amountPaise: expense.amountPaise },
      })
      .catch(() => {});
    return expense;
  }

  async approveExpense(params: {
    expenseId: string;
    approverId: string;
    createdBy?: string;
  }) {
    const expense = await this.prisma.expense.findUnique({
      where: { id: params.expenseId },
    });
    if (!expense) throw new NotFoundException('Expense not found');
    if (expense.status !== ExpenseStatus.SUBMITTED) {
      throw new BadRequestException(`Expense is ${expense.status}`);
    }
    const updated = await this.prisma.expense.update({
      where: { id: expense.id },
      data: {
        status: ExpenseStatus.APPROVED,
        approvedById: params.approverId,
        approvedAt: new Date(),
      },
    });
    await this.postOut({
      amountPaise: expense.amountPaise,
      label: `Expense · ${expense.title}`,
      expenseId: expense.id,
      createdBy: params.createdBy,
    });
    void this.audit
      .record({
        actorId: params.createdBy ?? params.approverId,
        action: 'expense.approve',
        entity: 'Expense',
        entityId: expense.id,
        meta: { amountPaise: expense.amountPaise, title: expense.title },
      })
      .catch(() => {});
    return updated;
  }

  async rejectExpense(params: { expenseId: string; approverId: string }) {
    const expense = await this.prisma.expense.findUnique({
      where: { id: params.expenseId },
    });
    if (!expense) throw new NotFoundException('Expense not found');
    if (expense.status !== ExpenseStatus.SUBMITTED) {
      throw new BadRequestException(`Expense is ${expense.status}`);
    }
    return this.prisma.expense.update({
      where: { id: expense.id },
      data: {
        status: ExpenseStatus.REJECTED,
        approvedById: params.approverId,
        rejectedAt: new Date(),
      },
    });
  }
}
