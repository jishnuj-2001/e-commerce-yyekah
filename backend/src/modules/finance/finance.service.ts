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

  private currencyOf(code?: string | null) {
    const c = code?.trim().toUpperCase();
    return c || 'INR';
  }

  private indiaAvailable(market: {
    countryCodes: string[];
    currencyCode: string;
  } | null) {
    if (!market) return true;
    const countries = market.countryCodes.map((c) => c.toUpperCase());
    return countries.includes('IN') || market.currencyCode.toUpperCase() === 'INR';
  }

  private async resolveMarket(marketId?: string) {
    if (!marketId) return null;
    const market = await this.prisma.market.findUnique({
      where: { id: marketId },
      select: {
        id: true,
        name: true,
        handle: true,
        currencyCode: true,
        countryCodes: true,
      },
    });
    if (!market) throw new BadRequestException('Unknown market');
    return market;
  }

  private paidOrderWhere(params?: {
    from?: Date;
    to?: Date;
    marketId?: string;
  }): Prisma.OrderWhereInput {
    const paidAt: Prisma.DateTimeNullableFilter = { not: null };
    if (params?.from) paidAt.gte = params.from;
    if (params?.to) paidAt.lte = params.to;
    return {
      paidAt,
      ...(params?.marketId ? { marketId: params.marketId } : {}),
    };
  }

  private ledgerWhere(params?: {
    from?: Date;
    to?: Date;
    marketId?: string;
    direction?: LedgerDirection;
    includeExpenses?: boolean;
  }): Prisma.CashLedgerEntryWhereInput {
    const where: Prisma.CashLedgerEntryWhereInput = {};
    if (params?.direction) where.direction = params.direction;
    if (params?.from || params?.to) {
      where.createdAt = {};
      if (params.from) where.createdAt.gte = params.from;
      if (params.to) where.createdAt.lte = params.to;
    }
    if (params?.marketId) {
      const orderMatch: Prisma.CashLedgerEntryWhereInput = {
        order: { marketId: params.marketId },
      };
      where.OR = params.includeExpenses
        ? [orderMatch, { expenseId: { not: null } }]
        : [orderMatch];
    }
    return where;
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
  async moneyMeshOverview(params?: {
    from?: Date;
    to?: Date;
    marketId?: string;
  }) {
    const market = await this.resolveMarket(params?.marketId);
    const indiaAvailable = this.indiaAvailable(market);
    const orderWhere = this.paidOrderWhere(params);
    const expenseWhere: Prisma.ExpenseWhereInput = {
      status: ExpenseStatus.APPROVED,
    };
    if (params?.from || params?.to) {
      expenseWhere.approvedAt = {};
      if (params.from) expenseWhere.approvedAt.gte = params.from;
      if (params.to) expenseWhere.approvedAt.lte = params.to;
    }
    const [buckets, expenseAgg, settlements, unmatched] = await Promise.all([
      this.prisma.order.groupBy({
        by: ['presentmentCurrency'],
        where: orderWhere,
        _sum: { totalPaise: true, refundAmountPaise: true },
        _count: true,
      }),
      indiaAvailable
        ? this.prisma.expense.aggregate({
            where: expenseWhere,
            _sum: { amountPaise: true },
            _count: true,
          })
        : Promise.resolve({ _sum: { amountPaise: 0 }, _count: 0 }),
      indiaAvailable
        ? this.prisma.gatewaySettlement.aggregate({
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
          })
        : Promise.resolve({
            _sum: { amountPaise: 0, feesPaise: 0, taxPaise: 0 },
            _count: 0,
          }),
      indiaAvailable
        ? this.prisma.gatewaySettlement.count({
            where: { matchedAt: null },
          })
        : Promise.resolve(0),
    ]);
    const currencyBuckets = buckets.map((b) => {
      const gmvPaise = b._sum.totalPaise ?? 0;
      const refundPaise = b._sum.refundAmountPaise ?? 0;
      return {
        currency: this.currencyOf(b.presentmentCurrency),
        gmvPaise,
        refundPaise,
        netPaise: gmvPaise - refundPaise,
        paidOrderCount: b._count,
      };
    });
    const mixed = currencyBuckets.length > 1;
    const primary = mixed ? null : (currencyBuckets[0] ?? null);
    const expensesPaise = indiaAvailable
      ? (expenseAgg._sum.amountPaise ?? 0)
      : 0;
    return {
      marketId: market?.id ?? null,
      currency: market?.currencyCode ?? primary?.currency ?? null,
      mixedCurrencies: mixed,
      indiaAvailable,
      indiaUnavailableReason: indiaAvailable
        ? null
        : 'Razorpay settlements, expenses, and GST are India / INR only',
      definitions: {
        gmv: 'Gross paid order totals (commerce book)',
        net: 'GMV − completed refunds',
        refunds: 'Completed refund amounts on paid orders',
        expenses: 'Approved expenses (ops costs, fee invoices, etc.)',
        bank: 'Matched Razorpay settlement credits (not equal to GMV)',
      },
      currencyBuckets,
      commerce: primary
        ? {
            currency: primary.currency,
            gmvPaise: primary.gmvPaise,
            refundPaise: primary.refundPaise,
            netPaise: primary.netPaise,
            expensesPaise,
            expenseCount: expenseAgg._count,
            paidOrderCount: primary.paidOrderCount,
          }
        : null,
      bank: indiaAvailable
        ? {
            available: true as const,
            matchedSettlementPaise: settlements._sum.amountPaise ?? 0,
            feesPaise: settlements._sum.feesPaise ?? 0,
            taxOnFeesPaise: settlements._sum.taxPaise ?? 0,
            matchedCount: settlements._count,
            unmatchedCount: unmatched,
          }
        : {
            available: false as const,
            reason: 'Razorpay settlements are India / INR only',
            matchedSettlementPaise: 0,
            feesPaise: 0,
            taxOnFeesPaise: 0,
            matchedCount: 0,
            unmatchedCount: 0,
          },
    };
  }

  async overview(params?: { from?: Date; to?: Date; marketId?: string }) {
    const market = await this.resolveMarket(params?.marketId);
    const indiaAvailable = this.indiaAvailable(market);
    const paidWhere = this.paidOrderWhere(params);
    const ledgerWhere = this.ledgerWhere({
      from: params?.from,
      to: params?.to,
      marketId: params?.marketId,
      includeExpenses: indiaAvailable,
    });
    const missingWhere: Prisma.OrderWhereInput = {
      ...paidWhere,
      ledgerEntries: { none: { direction: LedgerDirection.IN } },
    };
    const [buckets, rows, missingCount, missingOrders] = await Promise.all([
      this.prisma.order.groupBy({
        by: ['presentmentCurrency'],
        where: paidWhere,
        _sum: { totalPaise: true, refundAmountPaise: true },
        _count: true,
      }),
      this.prisma.cashLedgerEntry.groupBy({
        by: ['direction'],
        where: ledgerWhere,
        _sum: { amountPaise: true },
      }),
      this.prisma.order.count({ where: missingWhere }),
      this.prisma.order.findMany({
        where: missingWhere,
        select: {
          id: true,
          orderNumber: true,
          totalPaise: true,
          paidAt: true,
          presentmentCurrency: true,
          marketId: true,
        },
        orderBy: { paidAt: 'desc' },
        take: 25,
      }),
    ]);
    const currencyBuckets = buckets.map((b) => {
      const gmvPaise = b._sum.totalPaise ?? 0;
      const refundPaise = b._sum.refundAmountPaise ?? 0;
      return {
        currency: this.currencyOf(b.presentmentCurrency),
        gmvPaise,
        refundPaise,
        netPaise: gmvPaise - refundPaise,
        paidOrderCount: b._count,
      };
    });
    const mixed = currencyBuckets.length > 1;
    const ledgerSumSafe = Boolean(params?.marketId) || !mixed;
    let inPaise = 0;
    let outPaise = 0;
    if (ledgerSumSafe) {
      for (const r of rows) {
        const sum = r._sum.amountPaise ?? 0;
        if (r.direction === LedgerDirection.IN) inPaise = sum;
        else outPaise = sum;
      }
    }
    const missingCurrencies = new Set(
      missingOrders.map((o) => this.currencyOf(o.presentmentCurrency)),
    );
    const missingMixed = missingCurrencies.size > 1;
    const missingLedgerInPaise = missingMixed
      ? null
      : missingOrders.reduce((s, o) => s + o.totalPaise, 0);
    const gmvPaise = mixed
      ? null
      : (currencyBuckets[0]?.gmvPaise ?? 0);
    const paidOrderCount = currencyBuckets.reduce(
      (s, b) => s + b.paidOrderCount,
      0,
    );
    return {
      marketId: market?.id ?? null,
      currency: market?.currencyCode ?? (mixed ? null : currencyBuckets[0]?.currency ?? 'INR'),
      mixedCurrencies: mixed,
      indiaAvailable,
      ledgerSumSafe,
      inPaise: ledgerSumSafe ? inPaise : null,
      outPaise: ledgerSumSafe ? outPaise : null,
      netPaise: ledgerSumSafe ? inPaise - outPaise : null,
      currencyBuckets,
      issues: {
        missingLedgerInCount: missingCount,
        missingLedgerInPaise,
        missingLedgerIn: missingOrders.map((o) => ({
          id: o.id,
          orderNumber: o.orderNumber,
          totalPaise: o.totalPaise,
          presentmentCurrency: this.currencyOf(o.presentmentCurrency),
          paidAt: o.paidAt?.toISOString() ?? null,
        })),
        gmvPaise,
        gmvVsLedgerInGapPaise:
          ledgerSumSafe && gmvPaise != null ? gmvPaise - inPaise : null,
        paidOrderCount,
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
  async report(params?: { from?: string; to?: string; marketId?: string }) {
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

    const market = await this.resolveMarket(params?.marketId);
    const indiaAvailable = this.indiaAvailable(market);
    const rangeEnd = new Date(endExclusive.getTime() - 1);
    const cashWhere = this.ledgerWhere({
      from: start,
      to: rangeEnd,
      marketId: params?.marketId,
      includeExpenses: indiaAvailable,
    });
    const orderWhere: Prisma.OrderWhereInput = {
      paidAt: { gte: start, lt: endExclusive },
      ...(params?.marketId ? { marketId: params.marketId } : {}),
    };
    const [cash, ledgerRows, expensesApproved, orders] = await Promise.all([
      this.overview({
        from: start,
        to: rangeEnd,
        marketId: params?.marketId,
      }),
      this.prisma.cashLedgerEntry.findMany({
        where: cashWhere,
        select: { createdAt: true, direction: true, amountPaise: true },
        orderBy: { createdAt: 'asc' },
      }),
      indiaAvailable
        ? this.prisma.expense.aggregate({
            where: {
              status: ExpenseStatus.APPROVED,
              approvedAt: { gte: start, lt: endExclusive },
            },
            _sum: { amountPaise: true },
            _count: true,
          })
        : Promise.resolve({ _sum: { amountPaise: 0 }, _count: 0 }),
      this.prisma.order.findMany({
        where: orderWhere,
        select: {
          orderNumber: true,
          paidAt: true,
          createdAt: true,
          totalPaise: true,
          discountPaise: true,
          shippingPaise: true,
          refundAmountPaise: true,
          shippingState: true,
          presentmentCurrency: true,
          marketId: true,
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
    const salesByCurrency = new Map<
      string,
      {
        currency: string;
        gmvPaise: number;
        refundPaise: number;
        refundCount: number;
        invoiceCount: number;
      }
    >();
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
      const currency = this.currencyOf(order.presentmentCurrency);
      const bucket = salesByCurrency.get(currency) ?? {
        currency,
        gmvPaise: 0,
        refundPaise: 0,
        refundCount: 0,
        invoiceCount: 0,
      };
      bucket.gmvPaise += order.totalPaise;
      bucket.invoiceCount += 1;
      if ((order.refundAmountPaise ?? 0) > 0) {
        bucket.refundPaise += order.refundAmountPaise ?? 0;
        bucket.refundCount += 1;
      }
      salesByCurrency.set(currency, bucket);

      const paid = order.paidAt || order.createdAt;
      const salesKey = this.isoDay(paid);
      const salesBucket = seriesMap.get(salesKey);
      if (salesBucket && params?.marketId) {
        salesBucket.salesPaise += order.totalPaise;
      }

      if (!indiaAvailable || currency !== 'INR') continue;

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

    const currencyBuckets = [...salesByCurrency.values()].map((b) => ({
      currency: b.currency,
      gmvPaise: b.gmvPaise,
      refundPaise: b.refundPaise,
      netPaise: b.gmvPaise - b.refundPaise,
      refundCount: b.refundCount,
      invoiceCount: b.invoiceCount,
    }));
    const mixed = currencyBuckets.length > 1;
    const primary = mixed ? null : (currencyBuckets[0] ?? null);
    const gmvPaise = primary?.gmvPaise ?? null;
    const refundPaise = primary?.refundPaise ?? 0;
    const refundCount = primary?.refundCount ?? 0;

    const creditNotes = indiaAvailable
      ? await this.prisma.creditNote.findMany({
          where: {
            createdAt: { gte: start, lt: endExclusive },
            ...(params?.marketId
              ? { order: { marketId: params.marketId } }
              : {
                  order: {
                    OR: [
                      { presentmentCurrency: 'INR' },
                      { presentmentCurrency: null },
                    ],
                  },
                }),
          },
          orderBy: { createdAt: 'desc' },
          take: 200,
          include: { order: { select: { orderNumber: true } } },
        })
      : [];
    const cnTaxable = creditNotes.reduce((s, c) => s + c.taxablePaise, 0);
    const cnCgst = creditNotes.reduce((s, c) => s + c.cgstPaise, 0);
    const cnSgst = creditNotes.reduce((s, c) => s + c.sgstPaise, 0);
    const cnIgst = creditNotes.reduce((s, c) => s + c.igstPaise, 0);

    const purchaseExpenses = indiaAvailable
      ? await this.prisma.expense.findMany({
          where: {
            status: ExpenseStatus.APPROVED,
            approvedAt: { gte: start, lt: endExclusive },
          },
          orderBy: { approvedAt: 'desc' },
          take: 200,
        })
      : [];

    return {
      from: this.isoDay(start),
      to: this.isoDay(end),
      marketId: market?.id ?? null,
      currency: market?.currencyCode ?? primary?.currency ?? null,
      mixedCurrencies: mixed,
      indiaAvailable,
      indiaUnavailableReason: indiaAvailable
        ? null
        : 'GST reporting is India / INR only',
      definitions: {
        gmv: 'Gross paid order totals',
        net: 'GMV − refunds',
        cash: 'Ledger IN − OUT',
        gstOutput: 'Invoice tax − credit note tax (not GSTR)',
      },
      cash,
      currencyBuckets,
      sales: {
        currency: primary?.currency ?? null,
        invoiceCount: orders.length,
        gmvPaise,
        refundPaise,
        refundCount,
        netPaise: gmvPaise != null ? gmvPaise - refundPaise : null,
        expensePaise: indiaAvailable
          ? (expensesApproved._sum.amountPaise ?? 0)
          : 0,
        expenseCount: expensesApproved._count,
      },
      series: [...seriesMap.values()],
      tax: indiaAvailable
        ? {
            gstin: store.gstin ?? null,
            pan: store.pan ?? null,
            sellerState: seller.state,
            sellerStateCode: seller.stateCode,
            invoiceCount: invoices.length,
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
            byHsn: [...hsnMap.values()].sort(
              (a, b) => b.taxablePaise - a.taxablePaise,
            ),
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
          }
        : null,
    };
  }

  async listEntries(params?: {
    from?: Date;
    to?: Date;
    direction?: LedgerDirection;
    page?: number;
    pageSize?: number;
    marketId?: string;
  }) {
    const page = Math.max(1, params?.page ?? 1);
    const pageSize = Math.min(100, Math.max(1, params?.pageSize ?? 50));
    const market = await this.resolveMarket(params?.marketId);
    const indiaAvailable = this.indiaAvailable(market);
    const where = this.ledgerWhere({
      from: params?.from,
      to: params?.to,
      marketId: params?.marketId,
      direction: params?.direction,
      includeExpenses: indiaAvailable,
    });
    return this.prisma.$transaction(async (tx) => {
      const [total, items] = await Promise.all([
        tx.cashLedgerEntry.count({ where }),
        tx.cashLedgerEntry.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          skip: (page - 1) * pageSize,
          take: pageSize,
          include: {
            order: {
              select: {
                orderNumber: true,
                presentmentCurrency: true,
                marketId: true,
              },
            },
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
          presentmentCurrency: e.order
            ? this.currencyOf(e.order.presentmentCurrency)
            : 'INR',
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

  async listExpenses(params?: {
    status?: ExpenseStatus;
    page?: number;
    pageSize?: number;
    from?: Date;
    to?: Date;
    marketId?: string;
  }) {
    const page = Math.max(1, params?.page ?? 1);
    const pageSize = Math.min(100, Math.max(1, params?.pageSize ?? 50));
    const market = await this.resolveMarket(params?.marketId);
    const indiaAvailable = this.indiaAvailable(market);
    if (!indiaAvailable) {
      return {
        available: false as const,
        reason: 'Expenses are booked in INR (India ops)',
        total: 0,
        page,
        pageSize,
        items: [],
      };
    }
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
      return { available: true as const, total, page, pageSize, items };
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
        href: '/finance/expenses',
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
    marketId?: string;
  }) {
    const page = Math.max(1, params?.page ?? 1);
    const pageSize = Math.min(100, Math.max(1, params?.pageSize ?? 50));
    const where = this.paidOrderWhere(params);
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
          presentmentCurrency: true,
          marketId: true,
        },
      }),
    ]);
    return {
      total,
      page,
      pageSize,
      items: items.map((p) => ({
        ...p,
        presentmentCurrency: this.currencyOf(p.presentmentCurrency),
      })),
    };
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
    marketId?: string;
  }) {
    const market = await this.resolveMarket(params?.marketId);
    const indiaAvailable = this.indiaAvailable(market);
    const page = Math.max(1, params?.page ?? 1);
    const pageSize = Math.min(100, Math.max(1, params?.pageSize ?? 50));
    if (!indiaAvailable) {
      return {
        available: false as const,
        reason: 'Razorpay settlements are India / INR only',
        total: 0,
        page,
        pageSize,
        items: [],
      };
    }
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
    return { available: true as const, total, page, pageSize, items };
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
