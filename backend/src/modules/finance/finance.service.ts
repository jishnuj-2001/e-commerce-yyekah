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
import { PaymentsService } from '../payments/payments.service';
import {
  DEFAULT_HSN,
  invoiceNumber,
  sellerStateFromStore,
  stateCode,
  taxBreakup,
} from '../orders/invoice.util';
import {
  DEFAULT_GST_BREAKUP_OPTS,
  resolveDefaultGstRateBps,
} from '../orders/gst-settings.util';

@Injectable()
export class FinanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly alerts: AlertsService,
    private readonly audit: AuditService,
    private readonly settings: SettingsService,
    private readonly payments: PaymentsService,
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

  /** Immutable tax credit note after a refund on an invoiced sale. */
  async issueCreditNote(params: {
    orderId: string;
    supportTicketId?: string;
    amountPaise: number;
    razorpayRefundId?: string | null;
    reason?: string;
  }) {
    if (params.amountPaise <= 0) return null;
    if (params.supportTicketId) {
      const existing = await this.prisma.creditNote.findUnique({
        where: { supportTicketId: params.supportTicketId },
      });
      if (existing) return existing;
    }

    const order = await this.prisma.order.findUnique({
      where: { id: params.orderId },
      select: {
        orderNumber: true,
        totalPaise: true,
        discountPaise: true,
        shippingPaise: true,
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
    });
    if (!order) return null;

    const store = await this.settings.get();
    const seller = sellerStateFromStore(store);
    const defaultGstRateBps = await resolveDefaultGstRateBps(this.prisma);
    const gstOpts = {
      ...DEFAULT_GST_BREAKUP_OPTS,
      defaultGstRateBps,
    };
    const posCode =
      stateCode(order.shippingState?.trim() || seller.state) || seller.stateCode;
    const interState = posCode !== seller.stateCode;
    const productIds = [
      ...new Set(
        order.items
          .map((i) => i.productId)
          .filter((id): id is string => Boolean(id)),
      ),
    ];
    const products = productIds.length
      ? await this.prisma.product.findMany({
          where: { id: { in: productIds } },
          select: { id: true, hsnCode: true, gstRateBps: true },
        })
      : [];
    const byProduct = new Map(products.map((p) => [p.id, p]));
    const lines = order.items.map((i) => {
      const p = i.productId ? byProduct.get(i.productId) : undefined;
      return {
        productName: i.productName,
        size: i.size,
        quantity: i.quantity,
        unitPaise: i.unitPaise,
        hsnCode: p?.hsnCode ?? DEFAULT_HSN,
        gstRateBps: p?.gstRateBps,
      };
    });
    const fullTax = taxBreakup(
      lines,
      order.discountPaise,
      order.shippingPaise,
      interState,
      gstOpts,
    );
    const share =
      order.totalPaise > 0 ? params.amountPaise / order.totalPaise : 0;
    const taxablePaise = Math.round(fullTax.taxable * share);
    const cgstPaise = Math.round(fullTax.cgst * share);
    const sgstPaise = Math.round(fullTax.sgst * share);
    const igstPaise = Math.round(fullTax.igst * share);

    const creditNoteNumber = `CN-${order.orderNumber.replace(/\W/g, '').slice(-6)}-${Date.now().toString(36).slice(-4).toUpperCase()}`;

    return this.prisma.creditNote.create({
      data: {
        creditNoteNumber,
        orderId: params.orderId,
        supportTicketId: params.supportTicketId,
        amountPaise: params.amountPaise,
        taxablePaise,
        cgstPaise,
        sgstPaise,
        igstPaise,
        reason: params.reason,
        razorpayRefundId: params.razorpayRefundId ?? undefined,
      },
    });
  }

  /**
   * Three-book overview: Commerce GMV/Net/Refunds/Expenses, Bank matched settlements.
   * GMV ≠ bank — never collapse them. Ledger IN/OUT live on the Ledger tab.
   */
  async moneyMeshOverview(params?: { from?: Date; to?: Date }) {
    const orderWhere: Prisma.OrderWhereInput = {};
    if (params?.from || params?.to) {
      orderWhere.paidAt = {};
      if (params.from) orderWhere.paidAt.gte = params.from;
      if (params.to) orderWhere.paidAt.lte = params.to;
    } else {
      orderWhere.paidAt = { not: null };
    }
    const expenseWhere: Prisma.ExpenseWhereInput = {
      status: ExpenseStatus.APPROVED,
    };
    if (params?.from || params?.to) {
      expenseWhere.approvedAt = {};
      if (params.from) expenseWhere.approvedAt.gte = params.from;
      if (params.to) expenseWhere.approvedAt.lte = params.to;
    }
    const [gmvAgg, refundAgg, expenseAgg, settlements, unmatched] =
      await Promise.all([
        this.prisma.order.aggregate({
          where: orderWhere,
          _sum: { totalPaise: true },
          _count: true,
        }),
        this.prisma.order.aggregate({
          where: {
            ...orderWhere,
            refundAmountPaise: { gt: 0 },
          },
          _sum: { refundAmountPaise: true },
        }),
        this.prisma.expense.aggregate({
          where: expenseWhere,
          _sum: { amountPaise: true },
          _count: true,
        }),
        this.prisma.gatewaySettlement.aggregate({
          where: {
            matchedAt: { not: null },
            ...(params?.from || params?.to
              ? {
                  settledAt: {
                    ...(params.from ? { gte: params.from } : {}),
                    ...(params.to ? { lte: params.to } : {}),
                  },
                }
              : {}),
          },
          _sum: { amountPaise: true, feesPaise: true, taxPaise: true },
          _count: true,
        }),
        this.prisma.gatewaySettlement.count({
          where: { matchedAt: null },
        }),
      ]);
    const gmvPaise = gmvAgg._sum.totalPaise ?? 0;
    const refundPaise = refundAgg._sum.refundAmountPaise ?? 0;
    const expensesPaise = expenseAgg._sum.amountPaise ?? 0;
    return {
      definitions: {
        gmv: 'Gross paid order totals (commerce book)',
        net: 'GMV − completed refunds',
        refunds: 'Completed refund amounts on paid orders',
        expenses: 'Approved expenses (ops costs, fee invoices, etc.)',
        bank: 'Matched Razorpay settlement credits (not equal to GMV)',
      },
      commerce: {
        gmvPaise,
        refundPaise,
        netPaise: gmvPaise - refundPaise,
        expensesPaise,
        expenseCount: expenseAgg._count,
        paidOrderCount: gmvAgg._count,
      },
      bank: {
        matchedSettlementPaise: settlements._sum.amountPaise ?? 0,
        feesPaise: settlements._sum.feesPaise ?? 0,
        taxOnFeesPaise: settlements._sum.taxPaise ?? 0,
        matchedCount: settlements._count,
        unmatchedCount: unmatched,
      },
    };
  }

  async overview(params?: { from?: Date; to?: Date }) {
    const where: Prisma.CashLedgerEntryWhereInput = {};
    if (params?.from || params?.to) {
      where.createdAt = {};
      if (params.from) where.createdAt.gte = params.from;
      if (params.to) where.createdAt.lte = params.to;
    }
    const paidWhere: Prisma.OrderWhereInput = {
      paidAt: {
        not: null,
        ...(params?.from ? { gte: params.from } : {}),
        ...(params?.to ? { lte: params.to } : {}),
      },
    };
    const missingWhere: Prisma.OrderWhereInput = {
      ...paidWhere,
      ledgerEntries: { none: { direction: LedgerDirection.IN } },
    };
    const [rows, missingCount, missingSum, missingOrders, gmvAgg] =
      await Promise.all([
        this.prisma.cashLedgerEntry.groupBy({
          by: ['direction'],
          where,
          _sum: { amountPaise: true },
        }),
        this.prisma.order.count({ where: missingWhere }),
        this.prisma.order.aggregate({
          where: missingWhere,
          _sum: { totalPaise: true },
        }),
        this.prisma.order.findMany({
          where: missingWhere,
          select: {
            id: true,
            orderNumber: true,
            totalPaise: true,
            paidAt: true,
          },
          orderBy: { paidAt: 'desc' },
          take: 25,
        }),
        this.prisma.order.aggregate({
          where: paidWhere,
          _sum: { totalPaise: true },
          _count: true,
        }),
      ]);
    let inPaise = 0;
    let outPaise = 0;
    for (const r of rows) {
      const sum = r._sum.amountPaise ?? 0;
      if (r.direction === LedgerDirection.IN) inPaise = sum;
      else outPaise = sum;
    }
    const missingLedgerInPaise = missingSum._sum.totalPaise ?? 0;
    const gmvPaise = gmvAgg._sum.totalPaise ?? 0;
    return {
      inPaise,
      outPaise,
      netPaise: inPaise - outPaise,
      issues: {
        missingLedgerInCount: missingCount,
        missingLedgerInPaise,
        missingLedgerIn: missingOrders.map((o) => ({
          id: o.id,
          orderNumber: o.orderNumber,
          totalPaise: o.totalPaise,
          paidAt: o.paidAt?.toISOString() ?? null,
        })),
        /** GMV (paidAt range) vs ledger IN (createdAt range) — large gap ⇒ missing posts or date skew. */
        gmvPaise,
        gmvVsLedgerInGapPaise: gmvPaise - inPaise,
        paidOrderCount: gmvAgg._count,
      },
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
    const defaultGstRateBps = await resolveDefaultGstRateBps(this.prisma);
    const gstOpts = {
      ...DEFAULT_GST_BREAKUP_OPTS,
      defaultGstRateBps,
    };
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
          gstRateBps: p?.gstRateBps,
        };
      });
      const tax = taxBreakup(
        lines,
        order.discountPaise,
        order.shippingPaise,
        interState,
        gstOpts,
      );
      taxablePaise += tax.taxable;
      cgstPaise += tax.cgst;
      sgstPaise += tax.sgst;
      igstPaise += tax.igst;

      for (const line of lines) {
        const lineTax = taxBreakup([line], 0, 0, interState, gstOpts);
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

    const creditNotes = await this.prisma.creditNote.findMany({
      where: { createdAt: { gte: start, lt: endExclusive } },
      orderBy: { createdAt: 'desc' },
      take: 200,
      include: { order: { select: { orderNumber: true } } },
    });
    const cnTaxable = creditNotes.reduce((s, c) => s + c.taxablePaise, 0);
    const cnCgst = creditNotes.reduce((s, c) => s + c.cgstPaise, 0);
    const cnSgst = creditNotes.reduce((s, c) => s + c.sgstPaise, 0);
    const cnIgst = creditNotes.reduce((s, c) => s + c.igstPaise, 0);

    const purchaseExpenses = await this.prisma.expense.findMany({
      where: {
        status: ExpenseStatus.APPROVED,
        approvedAt: { gte: start, lt: endExclusive },
      },
      orderBy: { approvedAt: 'desc' },
      take: 200,
    });

    return {
      from: this.isoDay(start),
      to: this.isoDay(end),
      definitions: {
        gmv: 'Gross paid order totals',
        net: 'GMV − refunds',
        cash: 'Ledger IN − OUT',
        gstOutput: 'Invoice tax − credit note tax (not GSTR)',
      },
      cash,
      sales: {
        invoiceCount: orders.length,
        gmvPaise,
        refundPaise,
        refundCount,
        netPaise: gmvPaise - refundPaise,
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
        creditNoteTaxablePaise: cnTaxable,
        creditNoteCgstPaise: cnCgst,
        creditNoteSgstPaise: cnSgst,
        creditNoteIgstPaise: cnIgst,
        netTaxablePaise: taxablePaise - cnTaxable,
        netCgstPaise: cgstPaise - cnCgst,
        netSgstPaise: sgstPaise - cnSgst,
        netIgstPaise: igstPaise - cnIgst,
        netTaxPaise:
          cgstPaise +
          sgstPaise +
          igstPaise -
          (cnCgst + cnSgst + cnIgst),
        intraStateCount,
        interStateCount,
        byHsn: [...hsnMap.values()].sort((a, b) => b.taxablePaise - a.taxablePaise),
        invoices: invoices.slice(0, 200),
        creditNotes: creditNotes.map((c) => ({
          creditNoteNumber: c.creditNoteNumber,
          orderNumber: c.order.orderNumber,
          date: c.createdAt.toISOString(),
          amountPaise: c.amountPaise,
          taxablePaise: c.taxablePaise,
          cgstPaise: c.cgstPaise,
          sgstPaise: c.sgstPaise,
          igstPaise: c.igstPaise,
        })),
        purchases: purchaseExpenses.map((e) => ({
          id: e.id,
          title: e.title,
          category: e.category,
          vendorName: e.vendorName,
          vendorGstin: e.vendorGstin,
          billNumber: e.billNumber,
          billDate: e.billDate?.toISOString() ?? null,
          billUrl: e.billUrl,
          amountPaise: e.amountPaise,
          taxablePaise: e.taxablePaise,
          cgstPaise: e.cgstPaise,
          sgstPaise: e.sgstPaise,
          igstPaise: e.igstPaise,
          itcEligible: e.itcEligible,
          approvedAt: e.approvedAt?.toISOString() ?? null,
        })),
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
    from?: Date;
    to?: Date;
  }) {
    const page = Math.max(1, params?.page ?? 1);
    const pageSize = Math.min(100, Math.max(1, params?.pageSize ?? 50));
    const where: Prisma.ExpenseWhereInput = {};
    if (params?.status) where.status = params.status;
    if (params?.from || params?.to) {
      where.createdAt = {};
      if (params.from) where.createdAt.gte = params.from;
      if (params.to) where.createdAt.lte = params.to;
    }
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
    category?: import('@prisma/client').ExpenseCategory;
    vendorName?: string;
    vendorGstin?: string;
    billNumber?: string;
    billDate?: Date | null;
    taxablePaise?: number | null;
    cgstPaise?: number;
    sgstPaise?: number;
    igstPaise?: number;
    itcEligible?: boolean;
    billUrl?: string;
  }) {
    const vendorGstin = params.vendorGstin?.trim().toUpperCase() || null;
    const billNumber = params.billNumber?.trim() || null;
    const billUrl = params.billUrl?.trim() || null;
    const cgstPaise = params.cgstPaise ?? 0;
    const sgstPaise = params.sgstPaise ?? 0;
    const igstPaise = params.igstPaise ?? 0;
    const taxPaise = cgstPaise + sgstPaise + igstPaise;
    const taxablePaise = params.taxablePaise ?? null;
    let itcEligible = params.itcEligible ?? false;

    if (itcEligible) {
      if (!billUrl) {
        throw new BadRequestException(
          'Upload the vendor tax invoice before claiming ITC',
        );
      }
      if (!vendorGstin || !/^[0-9]{2}[A-Z0-9]{13}$/.test(vendorGstin)) {
        throw new BadRequestException('Valid 15-character vendor GSTIN required for ITC');
      }
      if (!billNumber) {
        throw new BadRequestException('Vendor bill / invoice number required for ITC');
      }
      if (!params.billDate) {
        throw new BadRequestException('Vendor bill date required for ITC');
      }
      if (!taxablePaise || taxablePaise <= 0) {
        throw new BadRequestException('Taxable value required for ITC');
      }
      if (taxPaise <= 0) {
        throw new BadRequestException('CGST, SGST, or IGST required for ITC');
      }
      const expectedTotal = taxablePaise + taxPaise;
      if (Math.abs(params.amountPaise - expectedTotal) > 100) {
        throw new BadRequestException(
          'Total amount must equal taxable + tax for ITC expenses',
        );
      }
    } else {
      itcEligible = false;
    }

    const expense = await this.prisma.expense.create({
      data: {
        title: params.title.trim(),
        amountPaise: params.amountPaise,
        note: params.note?.trim() || null,
        submittedById: params.submittedById,
        category: params.category ?? 'OTHER',
        vendorName: params.vendorName?.trim() || null,
        vendorGstin,
        billNumber,
        billDate: params.billDate ?? null,
        taxablePaise: itcEligible ? taxablePaise : taxablePaise ?? null,
        cgstPaise,
        sgstPaise,
        igstPaise,
        itcEligible,
        billUrl,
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

  async listPayments(params?: {
    page?: number;
    pageSize?: number;
    from?: Date;
    to?: Date;
  }) {
    const page = Math.max(1, params?.page ?? 1);
    const pageSize = Math.min(100, Math.max(1, params?.pageSize ?? 50));
    const where: Prisma.OrderWhereInput = { paidAt: { not: null } };
    if (params?.from || params?.to) {
      where.paidAt = { not: null };
      if (params.from || params.to) {
        where.paidAt = {
          not: null,
          ...(params.from ? { gte: params.from } : {}),
          ...(params.to ? { lte: params.to } : {}),
        };
      }
    }
    const [total, items] = await Promise.all([
      this.prisma.order.count({ where }),
      this.prisma.order.findMany({
        where,
        orderBy: { paidAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: {
          id: true,
          orderNumber: true,
          totalPaise: true,
          paidAt: true,
          paymentMethod: true,
          razorpayPaymentId: true,
          razorpayOrderId: true,
          refundStatus: true,
          refundAmountPaise: true,
          razorpayRefundId: true,
          status: true,
        },
      }),
    ]);
    return { total, page, pageSize, items };
  }

  async listBanks() {
    return this.prisma.bankAccount.findMany({
      where: { active: true },
      orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
    });
  }

  async upsertBank(params: {
    id?: string;
    label: string;
    bankName?: string;
    accountLast4?: string;
    ifsc?: string;
    isPrimary?: boolean;
  }) {
    if (params.isPrimary) {
      await this.prisma.bankAccount.updateMany({
        data: { isPrimary: false },
      });
    }
    if (params.id) {
      return this.prisma.bankAccount.update({
        where: { id: params.id },
        data: {
          label: params.label.trim(),
          bankName: params.bankName?.trim() || null,
          accountLast4: params.accountLast4?.trim() || null,
          ifsc: params.ifsc?.trim() || null,
          isPrimary: params.isPrimary ?? false,
        },
      });
    }
    return this.prisma.bankAccount.create({
      data: {
        label: params.label.trim(),
        bankName: params.bankName?.trim() || null,
        accountLast4: params.accountLast4?.trim() || null,
        ifsc: params.ifsc?.trim() || null,
        isPrimary: params.isPrimary ?? false,
      },
    });
  }

  async listSettlements(params?: {
    page?: number;
    pageSize?: number;
    from?: Date;
    to?: Date;
  }) {
    const page = Math.max(1, params?.page ?? 1);
    const pageSize = Math.min(100, Math.max(1, params?.pageSize ?? 50));
    const where: Prisma.GatewaySettlementWhereInput = {};
    if (params?.from || params?.to) {
      where.settledAt = {};
      if (params.from) where.settledAt.gte = params.from;
      if (params.to) where.settledAt.lte = params.to;
    }
    const [total, items] = await Promise.all([
      this.prisma.gatewaySettlement.count({ where }),
      this.prisma.gatewaySettlement.findMany({
        where,
        orderBy: { settledAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: { bankAccount: true },
      }),
    ]);
    return { total, page, pageSize, items };
  }

  /** Pull settlements from Razorpay and upsert locally (test mode often returns []). */
  async syncSettlementsFromRazorpay(params?: { from?: Date; to?: Date }) {
    const fromUnix = params?.from
      ? Math.floor(params.from.getTime() / 1000)
      : undefined;
    const toUnix = params?.to
      ? Math.floor(params.to.getTime() / 1000)
      : undefined;
    const remote = await this.payments.fetchSettlements({
      fromUnix,
      toUnix,
      count: 100,
    });
    let upserted = 0;
    for (const s of remote) {
      const settledAt =
        s.created_at > 0 ? new Date(s.created_at * 1000) : new Date();
      await this.prisma.gatewaySettlement.upsert({
        where: { razorpaySettlementId: s.id },
        create: {
          razorpaySettlementId: s.id,
          amountPaise: s.amount,
          feesPaise: s.fees,
          taxPaise: s.tax,
          refundsPaise: 0,
          settledAt,
          utr: s.utr,
          // UTR present ⇒ Razorpay already credited bank — mark matched for mesh.
          matchedAt: s.utr ? settledAt : null,
          notes: `Synced from Razorpay · ${s.status}`,
          rawJson: s as unknown as Prisma.InputJsonValue,
        },
        update: {
          amountPaise: s.amount,
          feesPaise: s.fees,
          taxPaise: s.tax,
          settledAt,
          utr: s.utr ?? undefined,
          matchedAt: s.utr ? settledAt : undefined,
          notes: `Synced from Razorpay · ${s.status}`,
          rawJson: s as unknown as Prisma.InputJsonValue,
        },
      });
      upserted += 1;
    }
    return {
      fetched: remote.length,
      upserted,
      emptyHint:
        remote.length === 0
          ? 'No settlements from Razorpay (common in test mode). Live mode populates after T+N payouts.'
          : null,
    };
  }

  async upsertSettlement(params: {
    razorpaySettlementId: string;
    amountPaise: number;
    feesPaise?: number;
    taxPaise?: number;
    refundsPaise?: number;
    settledAt?: Date | null;
    utr?: string;
    bankAccountId?: string;
    match?: boolean;
    notes?: string;
  }) {
    const data = {
      amountPaise: params.amountPaise,
      feesPaise: params.feesPaise ?? 0,
      taxPaise: params.taxPaise ?? 0,
      refundsPaise: params.refundsPaise ?? 0,
      settledAt: params.settledAt ?? null,
      utr: params.utr?.trim() || null,
      bankAccountId: params.bankAccountId || null,
      matchedAt: params.match ? new Date() : undefined,
      notes: params.notes?.trim() || null,
    };
    return this.prisma.gatewaySettlement.upsert({
      where: { razorpaySettlementId: params.razorpaySettlementId },
      create: {
        razorpaySettlementId: params.razorpaySettlementId,
        ...data,
        matchedAt: params.match ? new Date() : null,
      },
      update: data,
      include: { bankAccount: true },
    });
  }

  async matchSettlement(params: {
    id: string;
    utr?: string;
    bankAccountId?: string;
  }) {
    return this.prisma.gatewaySettlement.update({
      where: { id: params.id },
      data: {
        utr: params.utr?.trim() || undefined,
        bankAccountId: params.bankAccountId || undefined,
        matchedAt: new Date(),
      },
      include: { bankAccount: true },
    });
  }

  async listCreditNotes(params?: { page?: number; pageSize?: number }) {
    const page = Math.max(1, params?.page ?? 1);
    const pageSize = Math.min(100, Math.max(1, params?.pageSize ?? 50));
    const [total, items] = await Promise.all([
      this.prisma.creditNote.count(),
      this.prisma.creditNote.findMany({
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: { order: { select: { orderNumber: true } } },
      }),
    ]);
    return { total, page, pageSize, items };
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
