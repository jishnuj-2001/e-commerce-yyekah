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
import { SettingsService } from '../settings/settings.service';
import {
  DEFAULT_HSN,
  invoiceNumber,
  sellerStateFromStore,
  stateCode,
  taxBreakup,
} from '../orders/invoice.util';

@Injectable()
export class FinanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly alerts: AlertsService,
    private readonly audit: AuditService,
    private readonly settings: SettingsService,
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

  private parseDay(iso?: string): Date | null {
    if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
    const [y, m, d] = iso.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) {
      return null;
    }
    dt.setHours(0, 0, 0, 0);
    return dt;
  }

  private isoDay(d: Date) {
    const y = d.getFullYear();
    const mo = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${mo}-${day}`;
  }

  /** Cash + GST books for the console Finance section (not a GSTR filer). */
  async report(params?: { from?: string; to?: string }) {
    let start = this.parseDay(params?.from);
    let end = this.parseDay(params?.to);
    if (!end) {
      end = new Date();
      end.setHours(0, 0, 0, 0);
    }
    if (!start) {
      start = new Date(end);
      start.setDate(start.getDate() - 29);
    }
    if (end < start) {
      const tmp = start;
      start = end;
      end = tmp;
    }
    const endExclusive = new Date(end);
    endExclusive.setDate(endExclusive.getDate() + 1);

    const cashWhere: Prisma.CashLedgerEntryWhereInput = {
      createdAt: { gte: start, lt: endExclusive },
    };
    const [cash, ledgerRows, expensesApproved, orders] = await Promise.all([
      this.overview({ from: start, to: new Date(endExclusive.getTime() - 1) }),
      this.prisma.cashLedgerEntry.findMany({
        where: cashWhere,
        select: { createdAt: true, direction: true, amountPaise: true },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.expense.aggregate({
        where: {
          status: ExpenseStatus.APPROVED,
          approvedAt: { gte: start, lt: endExclusive },
        },
        _sum: { amountPaise: true },
        _count: true,
      }),
      this.prisma.order.findMany({
        where: { paidAt: { gte: start, lt: endExclusive } },
        select: {
          orderNumber: true,
          paidAt: true,
          createdAt: true,
          totalPaise: true,
          discountPaise: true,
          shippingPaise: true,
          refundAmountPaise: true,
          shippingState: true,
          items: {
            select: {
              productId: true,
              productName: true,
              size: true,
              quantity: true,
              unitPaise: true,
            },
          },
        },
      }),
    ]);

    const seriesMap = new Map<
      string,
      { date: string; inPaise: number; outPaise: number; salesPaise: number }
    >();
    const cursor = new Date(start);
    while (cursor < endExclusive) {
      const key = this.isoDay(cursor);
      seriesMap.set(key, {
        date: key,
        inPaise: 0,
        outPaise: 0,
        salesPaise: 0,
      });
      cursor.setDate(cursor.getDate() + 1);
    }
    for (const row of ledgerRows) {
      const key = this.isoDay(row.createdAt);
      const bucket = seriesMap.get(key);
      if (!bucket) continue;
      if (row.direction === LedgerDirection.IN) bucket.inPaise += row.amountPaise;
      else bucket.outPaise += row.amountPaise;
    }

    const store = await this.settings.get();
    const seller = sellerStateFromStore(store);
    const productIds = [
      ...new Set(
        orders.flatMap((o) =>
          o.items.map((i) => i.productId).filter((id): id is string => Boolean(id)),
        ),
      ),
    ];
    const products = productIds.length
      ? await this.prisma.product.findMany({
          where: { id: { in: productIds } },
          select: { id: true, hsnCode: true, gstRateBps: true },
        })
      : [];
    const byProduct = new Map(products.map((p) => [p.id, p]));

    let taxablePaise = 0;
    let cgstPaise = 0;
    let sgstPaise = 0;
    let igstPaise = 0;
    let intraStateCount = 0;
    let interStateCount = 0;
    let gmvPaise = 0;
    let refundPaise = 0;
    let refundCount = 0;
    const hsnMap = new Map<
      string,
      { hsn: string; gstPct: number; taxablePaise: number; taxPaise: number; lines: number }
    >();
    const invoices: {
      invoiceNo: string;
      orderNumber: string;
      date: string;
      placeOfSupply: string;
      interState: boolean;
      taxablePaise: number;
      cgstPaise: number;
      sgstPaise: number;
      igstPaise: number;
      totalPaise: number;
    }[] = [];

    for (const order of orders) {
      gmvPaise += order.totalPaise;
      if ((order.refundAmountPaise ?? 0) > 0) {
        refundPaise += order.refundAmountPaise ?? 0;
        refundCount += 1;
      }
      const paid = order.paidAt || order.createdAt;
      const salesKey = this.isoDay(paid);
      const salesBucket = seriesMap.get(salesKey);
      if (salesBucket) salesBucket.salesPaise += order.totalPaise;

      const posName = order.shippingState?.trim() || seller.state;
      const posCode = stateCode(posName) || seller.stateCode;
      const interState = posCode !== seller.stateCode;
      if (interState) interStateCount += 1;
      else intraStateCount += 1;

      const lines = order.items.map((i) => {
        const p = i.productId ? byProduct.get(i.productId) : undefined;
        return {
          productName: i.productName,
          size: i.size,
          quantity: i.quantity,
          unitPaise: i.unitPaise,
          hsnCode: p?.hsnCode ?? DEFAULT_HSN,
          gstRateBps: p?.gstRateBps ?? 500,
        };
      });
      const tax = taxBreakup(
        lines,
        order.discountPaise,
        order.shippingPaise,
        interState,
      );
      taxablePaise += tax.taxable;
      cgstPaise += tax.cgst;
      sgstPaise += tax.sgst;
      igstPaise += tax.igst;

      for (const line of lines) {
        const lineTax = taxBreakup([line], 0, 0, interState);
        const hsn = line.hsnCode?.trim() || DEFAULT_HSN;
        const gstPct = (line.gstRateBps ?? 500) / 100;
        const key = `${hsn}|${gstPct}`;
        const prev = hsnMap.get(key) ?? {
          hsn,
          gstPct,
          taxablePaise: 0,
          taxPaise: 0,
          lines: 0,
        };
        prev.taxablePaise += lineTax.taxable;
        prev.taxPaise += lineTax.cgst + lineTax.sgst + lineTax.igst;
        prev.lines += line.quantity;
        hsnMap.set(key, prev);
      }

      invoices.push({
        invoiceNo: invoiceNumber(order.orderNumber),
        orderNumber: order.orderNumber,
        date: paid.toISOString(),
        placeOfSupply: `${posName} (${posCode})`,
        interState,
        taxablePaise: tax.taxable,
        cgstPaise: tax.cgst,
        sgstPaise: tax.sgst,
        igstPaise: tax.igst,
        totalPaise: order.totalPaise,
      });
    }

    invoices.sort((a, b) => (a.date < b.date ? 1 : -1));

    return {
      from: this.isoDay(start),
      to: this.isoDay(end),
      cash,
      sales: {
        invoiceCount: orders.length,
        gmvPaise,
        refundPaise,
        refundCount,
        expensePaise: expensesApproved._sum.amountPaise ?? 0,
        expenseCount: expensesApproved._count,
      },
      series: [...seriesMap.values()],
      tax: {
        gstin: store.gstin ?? null,
        pan: store.pan ?? null,
        sellerState: seller.state,
        sellerStateCode: seller.stateCode,
        invoiceCount: orders.length,
        taxablePaise,
        cgstPaise,
        sgstPaise,
        igstPaise,
        taxPaise: cgstPaise + sgstPaise + igstPaise,
        intraStateCount,
        interStateCount,
        byHsn: [...hsnMap.values()].sort((a, b) => b.taxablePaise - a.taxablePaise),
        invoices: invoices.slice(0, 200),
      },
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
