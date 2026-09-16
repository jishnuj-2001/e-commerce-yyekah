import { Injectable } from '@nestjs/common';
import {
  LedgerDirection,
  OrderStatus,
  StaffRole,
  SupportTicketStatus,
  SupportTicketType,
} from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';

const PAID: OrderStatus[] = [
  OrderStatus.PAID,
  OrderStatus.CONFIRMED,
  OrderStatus.PACKED,
  OrderStatus.SHIPPED,
  OrderStatus.DELIVERED,
];

const PRICE_BANDS = [
  { key: 'under_1k', label: 'Under ₹1,000', max: 100_000 },
  { key: '1k_2k', label: '₹1,000–2,000', max: 200_000 },
  { key: '2k_5k', label: '₹2,000–5,000', max: 500_000 },
  { key: '5k_plus', label: '₹5,000+', max: Infinity },
] as const;

type PaidOrder = {
  id: string;
  email: string;
  userId: string | null;
  totalPaise: number;
  createdAt: Date;
  items: {
    productId: string | null;
    productName: string;
    imageUrl?: string | null;
    size: string;
    quantity: number;
    unitPaise: number;
  }[];
};

@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService) {}

  private sinceDays(days: number) {
    const since = new Date();
    since.setDate(since.getDate() - days);
    since.setHours(0, 0, 0, 0);
    return since;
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

  resolveWindow(range?: string, from?: string, to?: string) {
    let start = this.parseDay(from);
    let end = this.parseDay(to);
    if (start && !end) {
      end = new Date();
      end.setHours(0, 0, 0, 0);
    }
    if (end && !start) {
      start = new Date(end);
      start.setDate(start.getDate() - 29);
    }
    if (start && end) {
      if (end < start) {
        const tmp = start;
        start = end;
        end = tmp;
      }
      const maxMs = 365 * 24 * 60 * 60 * 1000;
      if (end.getTime() - start.getTime() > maxMs) {
        start = new Date(end);
        start.setDate(start.getDate() - 364);
      }
    } else if (range === '24h') {
      const endExclusive = new Date();
      endExclusive.setMinutes(0, 0, 0);
      endExclusive.setHours(endExclusive.getHours() + 1);
      const startHour = new Date(endExclusive);
      startHour.setHours(startHour.getHours() - 24);
      const endDay = new Date(endExclusive);
      endDay.setHours(0, 0, 0, 0);
      endDay.setDate(endDay.getDate() - 1);
      return {
        start: startHour,
        end: endDay,
        endExclusive,
        days: 1,
        granularity: 'hour' as const,
      };
    } else {
      const days = range === '7' ? 7 : range === '90' ? 90 : 30;
      end = new Date();
      end.setHours(0, 0, 0, 0);
      start = new Date(end);
      start.setDate(start.getDate() - days + 1);
    }
    const endExclusive = new Date(end!);
    endExclusive.setDate(endExclusive.getDate() + 1);
    const days = Math.round(
      (endExclusive.getTime() - start!.getTime()) / 86_400_000,
    );
    const granularity = days <= 2 ? ('hour' as const) : ('day' as const);
    return { start: start!, end: end!, endExclusive, days, granularity };
  }

  isoDay(d: Date) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  isoHour(d: Date) {
    const h = String(d.getHours()).padStart(2, '0');
    return `${this.isoDay(d)}T${h}:00`;
  }

  eachDay(start: Date, endInclusive: Date) {
    const out: Date[] = [];
    const cursor = new Date(start);
    cursor.setHours(0, 0, 0, 0);
    const end = new Date(endInclusive);
    end.setHours(0, 0, 0, 0);
    while (cursor <= end) {
      out.push(new Date(cursor));
      cursor.setDate(cursor.getDate() + 1);
    }
    return out;
  }

  eachHour(start: Date, endExclusive: Date) {
    const out: Date[] = [];
    const cursor = new Date(start);
    cursor.setMinutes(0, 0, 0);
    const cap = new Date(Math.min(endExclusive.getTime(), Date.now() + 3_600_000));
    while (cursor < cap) {
      out.push(new Date(cursor));
      cursor.setHours(cursor.getHours() + 1);
    }
    return out;
  }

  private pctDelta(curr: number, prev: number) {
    if (prev === 0) return curr > 0 ? 100 : 0;
    return Math.round(((curr - prev) / prev) * 1000) / 10;
  }

  private async firstImageByProduct(productIds: string[]) {
    const ids = [...new Set(productIds.filter(Boolean))];
    const map = new Map<string, string>();
    if (!ids.length) return map;
    const images = await this.prisma.productImage.findMany({
      where: { productId: { in: ids } },
      orderBy: { sortOrder: 'asc' },
      select: { productId: true, url: true },
    });
    for (const img of images) {
      if (!map.has(img.productId)) map.set(img.productId, img.url);
    }
    return map;
  }

  /** Prefer snapshotted URL → catalog by productId → catalog by product name. */
  private async resolveProductImages(
    refs: { productId?: string | null; name?: string | null; imageUrl?: string | null }[],
  ) {
    const byId = await this.firstImageByProduct(
      refs.map((r) => r.productId || '').filter(Boolean),
    );
    const needNames = [
      ...new Set(
        refs
          .filter(
            (r) =>
              !(r.imageUrl || (r.productId && byId.get(r.productId || ''))),
          )
          .map((r) => (r.name || '').trim())
          .filter(Boolean),
      ),
    ];
    const byName = new Map<string, string>();
    if (needNames.length) {
      const products = await this.prisma.product.findMany({
        where: { name: { in: needNames } },
        select: {
          name: true,
          images: {
            orderBy: { sortOrder: 'asc' },
            take: 1,
            select: { url: true },
          },
        },
      });
      for (const p of products) {
        const url = p.images[0]?.url;
        if (url && !byName.has(p.name)) byName.set(p.name, url);
      }
    }
    return { byId, byName };
  }

  private pickImage(
    ref: { productId?: string | null; name?: string | null; imageUrl?: string | null },
    maps: { byId: Map<string, string>; byName: Map<string, string> },
  ) {
    if (ref.imageUrl) return ref.imageUrl;
    if (ref.productId && maps.byId.get(ref.productId)) {
      return maps.byId.get(ref.productId)!;
    }
    const name = (ref.name || '').trim();
    if (name && maps.byName.get(name)) return maps.byName.get(name)!;
    return null;
  }

  private rollupTaxonomy(
    paidOrders: PaidOrder[],
    tax: Map<string, { category: string; collection: string | null; occasion: string | null }>,
    field: 'category' | 'collection' | 'occasion',
  ) {
    const map = new Map<
      string,
      { name: string; units: number; revenuePaise: number }
    >();
    for (const o of paidOrders) {
      for (const item of o.items) {
        const row = item.productId ? tax.get(item.productId) : undefined;
        const raw = row?.[field];
        const name = (raw || 'Unassigned').trim() || 'Unassigned';
        const prev = map.get(name) || { name, units: 0, revenuePaise: 0 };
        prev.units += item.quantity;
        prev.revenuePaise += item.unitPaise * item.quantity;
        map.set(name, prev);
      }
    }
    return [...map.values()].sort((a, b) => b.revenuePaise - a.revenuePaise);
  }

  async summary() {
    const since30 = this.sinceDays(30);
    const since7 = this.sinceDays(7);

    const recentOrders = await this.prisma.order.findMany({
      where: { createdAt: { gte: since30 } },
      include: { items: true },
      orderBy: { createdAt: 'desc' },
      take: 8,
    });

    const recentImageMaps = await this.resolveProductImages(
      recentOrders.flatMap((o) =>
        o.items.map((i) => ({
          productId: i.productId,
          name: i.productName,
          imageUrl: i.imageUrl,
        })),
      ),
    );

    const revenueAgg = await this.prisma.order.aggregate({
      where: { status: { in: PAID }, createdAt: { gte: since30 } },
      _sum: { totalPaise: true },
      _count: true,
    });

    const toPack = await this.prisma.order.count({
      where: { status: { in: [OrderStatus.PAID, OrderStatus.CONFIRMED] } },
    });

    const variants = await this.prisma.productVariant.findMany({
      select: { onHand: true, reserved: true, lowStockAt: true },
    });
    const lowStock = variants.filter(
      (v) => v.onHand - v.reserved <= v.lowStockAt,
    ).length;

    const openReturns = await this.prisma.supportTicket.count({
      where: {
        type: 'RETURN',
        status: {
          in: [
            SupportTicketStatus.OPEN,
            SupportTicketStatus.IN_PROGRESS,
            SupportTicketStatus.AWAITING_SHIPMENT,
            SupportTicketStatus.RECEIVED,
          ],
        },
      },
    });

    const dayBuckets: { date: string; revenuePaise: number }[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      d.setHours(0, 0, 0, 0);
      const next = new Date(d);
      next.setDate(next.getDate() + 1);
      const agg = await this.prisma.order.aggregate({
        where: { status: { in: PAID }, createdAt: { gte: d, lt: next } },
        _sum: { totalPaise: true },
      });
      dayBuckets.push({
        date: d.toISOString().slice(0, 10),
        revenuePaise: agg._sum.totalPaise ?? 0,
      });
    }

    const failedAnnounce = await this.prisma.announcementDelivery.count({
      where: { status: 'FAILED', createdAt: { gte: since7 } },
    });

    return {
      ordersInMotion: revenueAgg._count,
      revenuePaise: revenueAgg._sum.totalPaise ?? 0,
      toPack,
      lowStock,
      openReturns,
      failedAnnounceDeliveries: failedAnnounce,
      revenueSparkline: dayBuckets,
      recent: recentOrders.map((o) => {
        const seen = new Set<string>();
        const productImages: string[] = [];
        for (const item of o.items) {
          const key = item.productId || item.productName || item.id;
          if (seen.has(key)) continue;
          seen.add(key);
          const url = this.pickImage(
            {
              productId: item.productId,
              name: item.productName,
              imageUrl: item.imageUrl,
            },
            recentImageMaps,
          );
          if (url) productImages.push(url);
        }
        return {
          id: o.id,
          orderNumber: o.orderNumber,
          email: o.email,
          name: o.shippingName,
          status: o.status,
          totalPaise: o.totalPaise,
          createdAt: o.createdAt,
          itemCount: o.items.length,
          imageUrl: productImages[0] ?? null,
          productImages,
        };
      }),
    };
  }

  async analytics(range?: string, from?: string, to?: string) {
    const {
      start: since,
      end,
      endExclusive,
      days,
      granularity,
    } = this.resolveWindow(range, from, to);
    const inRange = { gte: since, lt: endExclusive };
    const prevStart = new Date(since);
    prevStart.setTime(prevStart.getTime() - (endExclusive.getTime() - since.getTime()));
    const prevRange = { gte: prevStart, lt: since };

    const paidOrders = (await this.prisma.order.findMany({
      where: { status: { in: PAID }, createdAt: inRange },
      include: { items: true },
    })) as PaidOrder[];

    const prevPaid = await this.prisma.order.findMany({
      where: { status: { in: PAID }, createdAt: prevRange },
      select: { totalPaise: true, email: true, userId: true },
    });

    const [allCreated, prevCreated, ledgerOut, prevExpenseAgg] =
      await Promise.all([
        this.prisma.order.count({ where: { createdAt: inRange } }),
        this.prisma.order.count({ where: { createdAt: prevRange } }),
        this.prisma.cashLedgerEntry.findMany({
          where: { direction: LedgerDirection.OUT, createdAt: inRange },
          select: { amountPaise: true, createdAt: true },
        }),
        this.prisma.cashLedgerEntry.aggregate({
          where: { direction: LedgerDirection.OUT, createdAt: prevRange },
          _sum: { amountPaise: true },
        }),
      ]);

    const revenuePaise = paidOrders.reduce((s, o) => s + o.totalPaise, 0);
    const prevRevenue = prevPaid.reduce((s, o) => s + o.totalPaise, 0);
    const orderCount = paidOrders.length;
    const prevOrderCount = prevPaid.length;
    const aovPaise = orderCount ? Math.round(revenuePaise / orderCount) : 0;
    const prevAov = prevOrderCount
      ? Math.round(prevRevenue / prevOrderCount)
      : 0;
    const paidVsCreated =
      allCreated > 0 ? Math.round((orderCount / allCreated) * 1000) / 10 : 0;
    const expensePaise = ledgerOut.reduce((s, e) => s + e.amountPaise, 0);
    const prevExpense = prevExpenseAgg._sum.amountPaise ?? 0;

    const [
      toPack,
      inFulfillment,
      variants,
      openTickets,
      refunds,
      newCustomers,
      prevCustomers,
      pendingStuck,
      statusRows,
      tickets,
      newUsers,
      createdOrders,
      cancelledOrders,
      returnTickets,
    ] = await Promise.all([
      this.prisma.order.count({
        where: { status: { in: [OrderStatus.PAID, OrderStatus.CONFIRMED] } },
      }),
      this.prisma.order.count({
        where: {
          status: {
            in: [
              OrderStatus.PAID,
              OrderStatus.CONFIRMED,
              OrderStatus.PACKED,
              OrderStatus.SHIPPED,
            ],
          },
        },
      }),
      this.prisma.productVariant.findMany({
        include: { product: { select: { id: true, name: true, slug: true } } },
      }),
      this.prisma.supportTicket.groupBy({
        by: ['type'],
        where: {
          status: {
            notIn: [
              SupportTicketStatus.RESOLVED,
              SupportTicketStatus.CLOSED,
              SupportTicketStatus.REJECTED,
            ],
          },
        },
        _count: true,
      }),
      this.prisma.order.aggregate({
        where: { refundedAt: inRange, refundAmountPaise: { not: null } },
        _sum: { refundAmountPaise: true },
        _count: true,
      }),
      this.prisma.user.count({
        where: { role: StaffRole.CUSTOMER, createdAt: inRange },
      }),
      this.prisma.user.count({
        where: { role: StaffRole.CUSTOMER, createdAt: prevRange },
      }),
      this.prisma.order.count({
        where: {
          status: OrderStatus.PENDING_PAYMENT,
          createdAt: { lt: new Date(Date.now() - 30 * 60 * 1000) },
        },
      }),
      this.prisma.order.groupBy({
        by: ['status'],
        where: { createdAt: inRange },
        _count: true,
      }),
      this.prisma.supportTicket.findMany({
        where: { createdAt: inRange },
        select: { createdAt: true },
      }),
      this.prisma.user.findMany({
        where: { role: StaffRole.CUSTOMER, createdAt: inRange },
        select: { createdAt: true },
      }),
      this.prisma.order.findMany({
        where: { createdAt: inRange },
        select: {
          status: true,
          items: { select: { id: true, size: true, quantity: true } },
        },
      }),
      this.prisma.order.findMany({
        where: {
          createdAt: inRange,
          status: {
            in: [OrderStatus.CANCELLED, OrderStatus.CANCEL_REQUESTED],
          },
        },
        select: {
          items: { select: { size: true, quantity: true } },
        },
      }),
      this.prisma.supportTicket.findMany({
        where: {
          type: SupportTicketType.RETURN,
          createdAt: inRange,
          status: { not: SupportTicketStatus.REJECTED },
        },
        select: { itemsJson: true },
      }),
    ]);

    const lowStockRows = variants
      .filter((v) => v.onHand - v.reserved <= v.lowStockAt)
      .map((v) => ({
        variantId: v.id,
        sku: v.sku,
        size: v.size,
        available: Math.max(0, v.onHand - v.reserved),
        productId: v.product.id,
        productName: v.product.name,
      }))
      .slice(0, 25);

    type BucketRow = {
      date: string;
      revenuePaise: number;
      orders: number;
      expensePaise: number;
    };
    type UserBucket = { date: string; newCustomers: number };
    type TicketBucket = { date: string; count: number };

    let revenueByDay: BucketRow[];
    let usersByDay: UserBucket[];
    let ticketTrend: TicketBucket[];

    if (granularity === 'hour') {
      const hours = this.eachHour(since, endExclusive);
      revenueByDay = hours.map((d) => {
        const next = new Date(d);
        next.setHours(next.getHours() + 1);
        const dayOrders = paidOrders.filter(
          (o) => o.createdAt >= d && o.createdAt < next,
        );
        const dayExpense = ledgerOut
          .filter((e) => e.createdAt >= d && e.createdAt < next)
          .reduce((s, e) => s + e.amountPaise, 0);
        return {
          date: this.isoHour(d),
          revenuePaise: dayOrders.reduce((s, o) => s + o.totalPaise, 0),
          orders: dayOrders.length,
          expensePaise: dayExpense,
        };
      });
      usersByDay = hours.map((d) => {
        const next = new Date(d);
        next.setHours(next.getHours() + 1);
        return {
          date: this.isoHour(d),
          newCustomers: newUsers.filter(
            (u) => u.createdAt >= d && u.createdAt < next,
          ).length,
        };
      });
      ticketTrend = hours.map((d) => {
        const next = new Date(d);
        next.setHours(next.getHours() + 1);
        return {
          date: this.isoHour(d),
          count: tickets.filter((t) => t.createdAt >= d && t.createdAt < next)
            .length,
        };
      });
    } else {
      const dayStarts = this.eachDay(since, end);
      revenueByDay = dayStarts.map((d) => {
        const next = new Date(d);
        next.setDate(next.getDate() + 1);
        const dayOrders = paidOrders.filter(
          (o) => o.createdAt >= d && o.createdAt < next,
        );
        const dayExpense = ledgerOut
          .filter((e) => e.createdAt >= d && e.createdAt < next)
          .reduce((s, e) => s + e.amountPaise, 0);
        return {
          date: this.isoDay(d),
          revenuePaise: dayOrders.reduce((s, o) => s + o.totalPaise, 0),
          orders: dayOrders.length,
          expensePaise: dayExpense,
        };
      });
      usersByDay = dayStarts.map((d) => {
        const next = new Date(d);
        next.setDate(next.getDate() + 1);
        return {
          date: this.isoDay(d),
          newCustomers: newUsers.filter(
            (u) => u.createdAt >= d && u.createdAt < next,
          ).length,
        };
      });
      ticketTrend = dayStarts.map((d) => {
        const next = new Date(d);
        next.setDate(next.getDate() + 1);
        return {
          date: this.isoDay(d),
          count: tickets.filter((t) => t.createdAt >= d && t.createdAt < next)
            .length,
        };
      });
    }

    const payerCounts = new Map<string, number>();
    for (const o of paidOrders) {
      const key = o.userId || o.email;
      if (!key) continue;
      payerCounts.set(key, (payerCounts.get(key) ?? 0) + 1);
    }
    const uniquePayers = payerCounts.size;
    const returningPayers = [...payerCounts.values()].filter((n) => n >= 2)
      .length;
    const repeatRatePct =
      uniquePayers > 0
        ? Math.round((returningPayers / uniquePayers) * 1000) / 10
        : 0;
    const refundRatePct =
      orderCount > 0
        ? Math.round((refunds._count / orderCount) * 1000) / 10
        : 0;

    const statusCounts: Record<string, number> = {};
    for (const row of statusRows) statusCounts[row.status] = row._count;

    const productMap = new Map<
      string,
      {
        productId: string;
        name: string;
        units: number;
        revenuePaise: number;
        imageUrl?: string | null;
      }
    >();
    const sizeMap = new Map<
      string,
      {
        name: string;
        units: number;
        revenuePaise: number;
        ordered: number;
        cancelled: number;
        returned: number;
      }
    >();
    const bandMap = new Map<
      string,
      { name: string; units: number; revenuePaise: number }
    >();
    for (const band of PRICE_BANDS) {
      bandMap.set(band.key, { name: band.label, units: 0, revenuePaise: 0 });
    }

    const ensureSize = (sizeKey: string) => {
      const key = sizeKey || '—';
      let row = sizeMap.get(key);
      if (!row) {
        row = {
          name: key,
          units: 0,
          revenuePaise: 0,
          ordered: 0,
          cancelled: 0,
          returned: 0,
        };
        sizeMap.set(key, row);
      }
      return row;
    };

    const productIds = new Set<string>();
    for (const o of paidOrders) {
      for (const item of o.items) {
        const key = item.productId || item.productName;
        const prev = productMap.get(key) || {
          productId: item.productId || '',
          name: item.productName,
          units: 0,
          revenuePaise: 0,
          imageUrl: item.imageUrl ?? null,
        };
        const line = item.unitPaise * item.quantity;
        prev.units += item.quantity;
        prev.revenuePaise += line;
        if (!prev.productId && item.productId) prev.productId = item.productId;
        if (!prev.imageUrl && item.imageUrl) prev.imageUrl = item.imageUrl;
        productMap.set(key, prev);
        if (item.productId) productIds.add(item.productId);

        const sizePrev = ensureSize(item.size || '—');
        sizePrev.units += item.quantity;
        sizePrev.revenuePaise += line;

        const band =
          PRICE_BANDS.find((b) => item.unitPaise < b.max) ??
          PRICE_BANDS[PRICE_BANDS.length - 1];
        const bPrev = bandMap.get(band.key)!;
        bPrev.units += item.quantity;
        bPrev.revenuePaise += line;
      }
    }

    for (const o of createdOrders) {
      for (const item of o.items) {
        ensureSize(item.size || '—').ordered += item.quantity;
      }
    }
    for (const o of cancelledOrders) {
      for (const item of o.items) {
        ensureSize(item.size || '—').cancelled += item.quantity;
      }
    }

    const returnLines = returnTickets.flatMap((t) => {
      const raw = t.itemsJson;
      return Array.isArray(raw) ? raw : [];
    }) as { orderItemId?: string; quantity?: number }[];
    const returnItemIds = Array.from(
      new Set(
        returnLines
          .map((l) => l.orderItemId)
          .filter((id): id is string => typeof id === 'string' && !!id),
      ),
    );
    const returnItemRows = returnItemIds.length
      ? await this.prisma.orderItem.findMany({
          where: { id: { in: returnItemIds } },
          select: { id: true, size: true },
        })
      : [];
    const returnSizeByItem = new Map(
      returnItemRows.map((r) => [r.id, r.size || '—']),
    );
    for (const line of returnLines) {
      if (!line.orderItemId) continue;
      const qty = Math.max(0, Number(line.quantity) || 0);
      if (!qty) continue;
      const size = returnSizeByItem.get(line.orderItemId) || '—';
      ensureSize(size).returned += qty;
    }

    const totalOrdered = Array.from(sizeMap.values()).reduce(
      (s, r) => s + r.ordered,
      0,
    );
    const totalCancelled = Array.from(sizeMap.values()).reduce(
      (s, r) => s + r.cancelled,
      0,
    );
    const totalReturned = Array.from(sizeMap.values()).reduce(
      (s, r) => s + r.returned,
      0,
    );
    const pct = (n: number, den: number) =>
      den > 0 ? Math.round((n / den) * 1000) / 10 : 0;

    // Coalesce legacy lines (no productId) with catalog lines of the same name
    const coalesced = new Map<
      string,
      {
        productId: string;
        name: string;
        units: number;
        revenuePaise: number;
        imageUrl?: string | null;
      }
    >();
    for (const entry of productMap.values()) {
      const nameKey = entry.name.trim().toLowerCase();
      const existing = coalesced.get(nameKey);
      if (!existing) {
        coalesced.set(nameKey, { ...entry });
        continue;
      }
      existing.units += entry.units;
      existing.revenuePaise += entry.revenuePaise;
      if (!existing.productId && entry.productId) {
        existing.productId = entry.productId;
      }
      if (!existing.imageUrl && entry.imageUrl) {
        existing.imageUrl = entry.imageUrl;
      }
    }
    productMap.clear();
    for (const entry of coalesced.values()) {
      productMap.set(entry.productId || entry.name, entry);
    }

    const products = productIds.size
      ? await this.prisma.product.findMany({
          where: { id: { in: [...productIds] } },
          select: {
            id: true,
            category: true,
            collection: true,
            occasion: true,
          },
        })
      : [];
    const productTax = new Map(
      products.map((p) => [
        p.id,
        {
          category: p.category,
          collection: p.collection,
          occasion: p.occasion,
        },
      ]),
    );

    const byCategory = this.rollupTaxonomy(paidOrders, productTax, 'category');
    const byCollection = this.rollupTaxonomy(
      paidOrders,
      productTax,
      'collection',
    );
    const byOccasion = this.rollupTaxonomy(paidOrders, productTax, 'occasion');
    const bySize = Array.from(sizeMap.values())
      .map((r) => ({
        name: r.name,
        units: r.units,
        revenuePaise: r.revenuePaise,
        ordered: r.ordered,
        cancelled: r.cancelled,
        returned: r.returned,
        orderedPct: pct(r.ordered, totalOrdered),
        cancelledPct: pct(r.cancelled, totalCancelled),
        returnedPct: pct(r.returned, totalReturned),
      }))
      .sort(
        (a, b) =>
          b.ordered + b.cancelled + b.returned - (a.ordered + a.cancelled + a.returned),
      );
    const byPriceBand = PRICE_BANDS.map((b) => bandMap.get(b.key)!);

    const topProducts = [...productMap.values()]
      .sort((a, b) => b.revenuePaise - a.revenuePaise)
      .slice(0, 10);

    const highValue = await this.prisma.order.findMany({
      where: { status: { in: PAID }, createdAt: inRange },
      orderBy: { totalPaise: 'desc' },
      take: 8,
      select: {
        id: true,
        orderNumber: true,
        email: true,
        totalPaise: true,
        status: true,
        createdAt: true,
      },
    });

    const imageMaps = await this.resolveProductImages([
      ...topProducts.map((p) => ({
        productId: p.productId,
        name: p.name,
        imageUrl: p.imageUrl,
      })),
      ...lowStockRows.map((r) => ({
        productId: r.productId,
        name: r.productName,
      })),
    ]);
    const topWithImages = topProducts.map((p) => ({
      ...p,
      imageUrl: this.pickImage(
        { productId: p.productId, name: p.name, imageUrl: p.imageUrl },
        imageMaps,
      ),
    }));
    const lowWithImages = lowStockRows.map((r) => ({
      ...r,
      imageUrl: this.pickImage(
        { productId: r.productId, name: r.productName },
        imageMaps,
      ),
    }));

    const insights: string[] = [];
    if (pendingStuck > 0) {
      insights.push(
        `Paid conversion ${paidVsCreated}% — ${pendingStuck} stuck in PENDING_PAYMENT`,
      );
    }
    if (bySize.length >= 2) {
      const top = bySize[0];
      const bottom = bySize[bySize.length - 1];
      if (bottom.ordered > 0 && top.ordered >= bottom.ordered * 3) {
        insights.push(
          `${top.name} is ${top.orderedPct}% of ordered units vs ${bottom.name} at ${bottom.orderedPct}%`,
        );
      }
    }
    if (revenuePaise > 0 && byOccasion.length) {
      const weakest = [...byOccasion].sort(
        (a, b) => a.revenuePaise - b.revenuePaise,
      )[0];
      const share =
        Math.round((weakest.revenuePaise / revenuePaise) * 1000) / 10;
      if (share < 8 && weakest.name !== 'Unassigned') {
        insights.push(`Occasion ${weakest.name} is ${share}% of GMV`);
      }
    }
    if (repeatRatePct > 0) {
      insights.push(`Repeat rate ${repeatRatePct}% of paying customers`);
    }

    const prevEndInclusive = new Date(since.getTime() - 1);

    return {
      rangeDays: days,
      granularity,
      from: this.isoDay(since),
      to: this.isoDay(end),
      previous: {
        from: this.isoDay(prevStart),
        to: this.isoDay(prevEndInclusive),
      },
      kpis: {
        revenuePaise,
        orderCount,
        aovPaise,
        paidVsCreatedPct: paidVsCreated,
        toPack,
        inFulfillment,
        lowStock: lowStockRows.length,
        openTickets: openTickets.map((t) => ({
          type: t.type,
          count: t._count,
        })),
        refundCount: refunds._count,
        refundPaise: refunds._sum.refundAmountPaise ?? 0,
        refundRatePct,
        repeatRatePct,
        newCustomers,
        expensePaise,
        pendingStuck,
        returningCustomers: returningPayers,
      },
      deltas: {
        revenuePct: this.pctDelta(revenuePaise, prevRevenue),
        ordersPct: this.pctDelta(orderCount, prevOrderCount),
        aovPct: this.pctDelta(aovPaise, prevAov),
        customersPct: this.pctDelta(newCustomers, prevCustomers),
        expensePct: this.pctDelta(expensePaise, prevExpense),
        createdPct: this.pctDelta(allCreated, prevCreated),
      },
      insights,
      charts: {
        revenueByDay,
        usersByDay,
        ordersByStatus: statusCounts,
        topProducts: topWithImages,
        ticketTrend,
        byCategory,
        byCollection,
        byOccasion,
        bySize,
        byPriceBand,
      },
      tables: {
        topProducts: topWithImages,
        highValueOrders: highValue,
        lowStock: lowWithImages,
      },
    };
  }
}
