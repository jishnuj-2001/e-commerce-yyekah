import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  Coupon,
  CouponAppliesTo,
  CouponType,
  Prisma,
  ProductStatus,
} from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { MarketResolutionService } from '../markets/market-resolution.service';
import { formatCouponOfferCopy, shopHrefForCoupon } from './coupon-copy';

export type DiscountQuote = {
  coupon: Coupon;
  discountPaise: number;
  qualifyingProductIds: string[];
  qualifyingSubtotalPaise: number;
};

export type LinePaise = {
  productId: string;
  paise: number;
};

export type ShopperQuoteItem = {
  productId: string;
  size: string;
  quantity: number;
};

export type PublicNearMiss = {
  label: string | null;
  value: number;
  needPaise: number;
  appliesTo: CouponAppliesTo;
  qualifyingSubtotalPaise: number;
};

export type CheckoutDiscountContext = {
  subtotalPaise: number;
  productIds?: string[];
  /** Per-product bag amounts (sale prices). Used for collection/product line-level %. */
  linePaise?: LinePaise[];
  customerEmail?: string;
  customerUserId?: string;
  marketId?: string;
  /** Staff-only: apply this code even if it is not the auto winner. */
  couponCode?: string;
  allowExplicitCode?: boolean;
};

function dayStart(isoDate: string) {
  const [y, m, d] = isoDate.slice(0, 10).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 0, 0, 0, 0);
}

function dayEnd(isoDate: string) {
  const [y, m, d] = isoDate.slice(0, 10).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 23, 59, 59, 999);
}

@Injectable()
export class PromotionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly markets: MarketResolutionService,
  ) {}

  list() {
    return this.prisma.coupon.findMany({ orderBy: { createdAt: 'desc' } });
  }

  async create(data: {
    code: string;
    label?: string;
    type: CouponType;
    value: number;
    minSubtotalPaise?: number;
    usageLimit?: number | null;
    startsAt?: string;
    endsAt?: string;
    autoApply?: boolean;
    active?: boolean;
    appliesTo?: CouponAppliesTo;
    targetIds?: string[];
    marketId?: string | null;
  }) {
    if (data.type === CouponType.FIXED) {
      throw new BadRequestException(
        'Fixed-amount coupons are deprecated — use percent offers',
      );
    }
    if (
      data.type === CouponType.PERCENT &&
      (data.value < 1 || data.value > 100)
    ) {
      throw new BadRequestException('Percent must be 1–100');
    }
    return this.prisma.coupon.create({
      data: {
        code: data.code.trim().toUpperCase(),
        label: data.label?.trim() || null,
        type: data.type,
        value: data.value,
        minSubtotalPaise: data.minSubtotalPaise ?? 0,
        usageLimit:
          data.usageLimit != null && data.usageLimit > 0
            ? data.usageLimit
            : null,
        startsAt: data.startsAt ? dayStart(data.startsAt) : null,
        endsAt: data.endsAt ? dayEnd(data.endsAt) : null,
        autoApply: data.autoApply ?? true,
        active: data.active ?? true,
        appliesTo: data.appliesTo ?? CouponAppliesTo.ALL,
        targetIds: data.targetIds ?? [],
        marketId: data.marketId ?? null,
      },
    });
  }

  async update(
    id: string,
    data: Partial<{
      label: string | null;
      type: CouponType;
      value: number;
      minSubtotalPaise: number;
      usageLimit: number | null;
      startsAt: string | null;
      endsAt: string | null;
      autoApply: boolean;
      active: boolean;
      appliesTo: CouponAppliesTo;
      targetIds: string[];
      marketId: string | null;
    }>,
  ) {
    const existing = await this.get(id);
    const nextType = data.type ?? existing.type;
    const nextValue = data.value ?? existing.value;
    if (nextType === CouponType.FIXED) {
      throw new BadRequestException(
        'Fixed-amount coupons are deprecated — use percent offers',
      );
    }
    if (nextType === CouponType.PERCENT && (nextValue < 1 || nextValue > 100)) {
      throw new BadRequestException('Percent must be 1–100');
    }
    if (data.minSubtotalPaise != null && data.minSubtotalPaise < 0) {
      throw new BadRequestException('Minimum order cannot be negative');
    }
    return this.prisma.coupon.update({
      where: { id },
      data: {
        label:
          data.label === undefined ? undefined : data.label?.trim() || null,
        type: data.type,
        value: data.value,
        minSubtotalPaise: data.minSubtotalPaise,
        usageLimit: data.usageLimit,
        startsAt:
          data.startsAt === undefined
            ? undefined
            : data.startsAt
              ? new Date(data.startsAt)
              : null,
        endsAt:
          data.endsAt === undefined
            ? undefined
            : data.endsAt
              ? new Date(data.endsAt)
              : null,
        autoApply: data.autoApply,
        active: data.active,
        appliesTo: data.appliesTo,
        targetIds: data.targetIds,
        marketId: data.marketId,
      },
    });
  }

  async get(id: string) {
    const c = await this.prisma.coupon.findUnique({ where: { id } });
    if (!c) throw new NotFoundException('Coupon not found');
    return c;
  }

  private isCurrentlyValid(coupon: Coupon, now = new Date()) {
    if (!coupon.active) return false;
    if (coupon.startsAt && coupon.startsAt > now) return false;
    if (coupon.endsAt && coupon.endsAt < now) return false;
    if (coupon.usageLimit != null && coupon.usedCount >= coupon.usageLimit) {
      return false;
    }
    return true;
  }

  computeDiscount(coupon: Coupon, subtotalPaise: number) {
    const cap = Math.max(0, subtotalPaise);
    if (coupon.type !== CouponType.PERCENT) return 0;
    const pct = Math.min(100, Math.max(0, coupon.value));
    const discount = Math.floor((cap * pct) / 100);
    return Math.min(discount, cap);
  }

  private cartProductIds(ctx: CheckoutDiscountContext): string[] {
    if (ctx.productIds?.length) return [...new Set(ctx.productIds)];
    if (ctx.linePaise?.length) {
      return [...new Set(ctx.linePaise.map((l) => l.productId))];
    }
    return [];
  }

  private collapseLinePaise(lines?: LinePaise[]): LinePaise[] {
    const byProduct = new Map<string, number>();
    for (const l of lines ?? []) {
      const id = l.productId?.trim();
      if (!id) continue;
      const paise = Math.max(0, Math.floor(Number(l.paise) || 0));
      byProduct.set(id, (byProduct.get(id) ?? 0) + paise);
    }
    return [...byProduct.entries()].map(([productId, paise]) => ({
      productId,
      paise,
    }));
  }

  private isScopedToLines(appliesTo: CouponAppliesTo) {
    return (
      appliesTo === CouponAppliesTo.PRODUCTS ||
      appliesTo === CouponAppliesTo.COLLECTION
    );
  }

  private async qualifyingProductIds(
    coupon: Coupon,
    ctx: CheckoutDiscountContext,
  ): Promise<string[]> {
    const ids = this.cartProductIds(ctx);
    switch (coupon.appliesTo) {
      case CouponAppliesTo.PRODUCTS:
        return ids.filter((id) => coupon.targetIds.includes(id));
      case CouponAppliesTo.COLLECTION: {
        if (!coupon.targetIds.length || !ids.length) return [];
        const hits = await this.prisma.collectionProduct.findMany({
          where: {
            collectionId: { in: coupon.targetIds },
            productId: { in: ids },
          },
          select: { productId: true },
        });
        return [...new Set(hits.map((h) => h.productId))];
      }
      default:
        return ids;
    }
  }

  private qualifyingSubtotalPaise(
    coupon: Coupon,
    ctx: CheckoutDiscountContext,
    qualifyingIds: string[],
  ): number {
    const cap = Math.max(0, Math.floor(Number(ctx.subtotalPaise) || 0));
    const lines = this.collapseLinePaise(ctx.linePaise);
    const lineSum = lines.reduce((s, l) => s + l.paise, 0);
    if (!this.isScopedToLines(coupon.appliesTo)) {
      return lineSum > 0 ? Math.min(cap, lineSum) : cap;
    }
    if (!lines.length) return 0;
    const set = new Set(qualifyingIds);
    const raw = lines
      .filter((l) => set.has(l.productId))
      .reduce((s, l) => s + l.paise, 0);
    return Math.min(raw, cap);
  }

  private async quoteForCoupon(
    coupon: Coupon,
    ctx: CheckoutDiscountContext,
  ): Promise<DiscountQuote | null> {
    if (coupon.type !== CouponType.PERCENT) return null;
    if (coupon.value < 1 || coupon.value > 100) return null;
    if (!coupon.autoApply) return null;
    if (!this.isCurrentlyValid(coupon)) return null;
    if (!(await this.isEligible(coupon, ctx))) return null;
    const qualifyingProductIds = await this.qualifyingProductIds(coupon, ctx);
    if (
      this.isScopedToLines(coupon.appliesTo) &&
      qualifyingProductIds.length === 0
    ) {
      return null;
    }
    const qualifyingSubtotalPaise = this.qualifyingSubtotalPaise(
      coupon,
      ctx,
      qualifyingProductIds,
    );
    if (qualifyingSubtotalPaise < coupon.minSubtotalPaise) return null;
    const discountPaise = this.computeDiscount(coupon, qualifyingSubtotalPaise);
    if (discountPaise <= 0) return null;
    return {
      coupon,
      discountPaise,
      qualifyingProductIds,
      qualifyingSubtotalPaise,
    };
  }

  private minOrderMessage(coupon: Coupon) {
    const amount = `₹${(coupon.minSubtotalPaise / 100).toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
    return this.isScopedToLines(coupon.appliesTo)
      ? `Minimum ${amount} of eligible items required`
      : `Minimum cart ${amount} required`;
  }

  /** Returns discount paise or throws. */
  async quoteDiscount(
    code: string,
    subtotalPaise: number,
    ctx?: CheckoutDiscountContext,
  ): Promise<DiscountQuote> {
    if (!ctx?.allowExplicitCode) {
      throw new BadRequestException('Coupon codes are not accepted');
    }
    const coupon = await this.prisma.coupon.findUnique({
      where: { code: code.trim().toUpperCase() },
    });
    if (!coupon || !this.isCurrentlyValid(coupon)) {
      throw new BadRequestException('Invalid or inactive coupon');
    }
    if (!coupon.autoApply) {
      throw new BadRequestException('Coupon does not apply to this cart');
    }
    const discountCtx: CheckoutDiscountContext = { ...ctx, subtotalPaise };
    const quoted = await this.quoteForCoupon(coupon, {
      ...discountCtx,
      subtotalPaise,
    });
    if (!quoted) {
      if (!(await this.isEligible(coupon, discountCtx))) {
        throw new BadRequestException('Coupon does not apply to this cart');
      }
      throw new BadRequestException(this.minOrderMessage(coupon));
    }
    return quoted;
  }

  /** Best auto-apply promo for this cart (highest discount). */
  async quoteAuto(ctx: CheckoutDiscountContext): Promise<DiscountQuote | null> {
    const now = new Date();
    const autos = await this.prisma.coupon.findMany({
      where: {
        active: true,
        autoApply: true,
        type: CouponType.PERCENT,
        ...(ctx.marketId
          ? { OR: [{ marketId: null }, { marketId: ctx.marketId }] }
          : { marketId: null }),
      },
      orderBy: { createdAt: 'desc' },
    });
    let best: DiscountQuote | null = null;
    for (const coupon of autos) {
      if (!this.isCurrentlyValid(coupon, now)) continue;
      const quoted = await this.quoteForCoupon(coupon, ctx);
      if (!quoted) continue;
      if (!best || quoted.discountPaise > best.discountPaise) {
        best = quoted;
      }
    }
    return best;
  }

  /** Storefront bar / offers list — hide customer-scoped offers unless signed in. */
  async isPubliclyVisible(
    coupon: Coupon,
    ctx: { marketId?: string; customerEmail?: string; customerUserId?: string },
  ): Promise<boolean> {
    if (coupon.marketId) {
      if (!ctx.marketId || coupon.marketId !== ctx.marketId) return false;
    }
    if (coupon.appliesTo === CouponAppliesTo.CUSTOMERS) {
      if (!ctx.customerEmail && !ctx.customerUserId) return false;
      return this.isEligible(coupon, {
        subtotalPaise: Math.max(coupon.minSubtotalPaise, 1),
        customerEmail: ctx.customerEmail,
        customerUserId: ctx.customerUserId,
        marketId: ctx.marketId,
      });
    }
    return true;
  }

  /**
   * Live auto offers for the storefront ticker.
   * PRODUCTS / COLLECTION / ALL when market matches.
   * CUSTOMERS only when the signed-in shopper is on the list.
   */
  async listBarOffers(ctx: {
    marketId?: string;
    customerEmail?: string;
    customerUserId?: string;
  }): Promise<Coupon[]> {
    return this.listLiveAutoCoupons(ctx, { customers: 'eligible' });
  }

  /** CUSTOMERS autos staff should see on the announcements page (not in the public ticker). */
  async listStaffCustomerOffers(marketId?: string): Promise<Coupon[]> {
    const rows = await this.listLiveAutoCoupons(
      { marketId },
      { customers: 'all' },
    );
    return rows.filter((c) => c.appliesTo === CouponAppliesTo.CUSTOMERS);
  }

  private async listLiveAutoCoupons(
    ctx: {
      marketId?: string;
      customerEmail?: string;
      customerUserId?: string;
    },
    opts: { customers: 'eligible' | 'all' },
  ): Promise<Coupon[]> {
    const now = new Date();
    const autos = await this.prisma.coupon.findMany({
      where: {
        active: true,
        autoApply: true,
        type: CouponType.PERCENT,
        ...(ctx.marketId
          ? { OR: [{ marketId: null }, { marketId: ctx.marketId }] }
          : { marketId: null }),
      },
      orderBy: [{ value: 'desc' }, { createdAt: 'desc' }],
    });
    const out: Coupon[] = [];
    for (const coupon of autos) {
      if (!this.isCurrentlyValid(coupon, now)) continue;
      if (coupon.marketId && coupon.marketId !== ctx.marketId) continue;
      if (coupon.appliesTo === CouponAppliesTo.CUSTOMERS) {
        if (opts.customers === 'all') {
          out.push(coupon);
          continue;
        }
        if (!(await this.isPubliclyVisible(coupon, ctx))) continue;
        out.push(coupon);
        continue;
      }
      out.push(coupon);
    }
    return out;
  }

  private async isEligible(
    coupon: Coupon,
    ctx: CheckoutDiscountContext,
  ): Promise<boolean> {
    if (coupon.marketId) {
      if (!ctx.marketId || coupon.marketId !== ctx.marketId) {
        return false;
      }
    }

    const productIds = this.cartProductIds(ctx);
    switch (coupon.appliesTo) {
      case CouponAppliesTo.ALL:
        return true;
      case CouponAppliesTo.PRODUCTS:
        if (!coupon.targetIds.length) return false;
        return productIds.some((id) => coupon.targetIds.includes(id));
      case CouponAppliesTo.COLLECTION: {
        if (!coupon.targetIds.length || !productIds.length) return false;
        const hit = await this.prisma.collectionProduct.findFirst({
          where: {
            collectionId: { in: coupon.targetIds },
            productId: { in: productIds },
          },
        });
        return Boolean(hit);
      }
      case CouponAppliesTo.CUSTOMERS: {
        if (!coupon.targetIds.length) return false;
        const targets = new Set(
          coupon.targetIds.map((t) => t.trim().toLowerCase()),
        );
        const email = ctx.customerEmail?.trim().toLowerCase();
        if (email && targets.has(email)) return true;
        if (ctx.customerUserId && targets.has(ctx.customerUserId)) return true;
        return false;
      }
      default:
        return true;
    }
  }

  /**
   * Storefront: always the best eligible auto offer from server-priced lines.
   * Staff: may pass allowExplicitCode + couponCode to apply a specific code.
   */
  async resolveCheckoutDiscount(
    ctx: CheckoutDiscountContext,
  ): Promise<DiscountQuote | null> {
    if (ctx.allowExplicitCode && ctx.couponCode?.trim()) {
      return this.quoteDiscount(ctx.couponCode, ctx.subtotalPaise, {
        ...ctx,
        allowExplicitCode: true,
      });
    }
    return this.quoteAuto({
      ...ctx,
      couponCode: undefined,
      allowExplicitCode: false,
    });
  }

  private offerMetaCache = new Map<
    string,
    {
      at: number;
      value: {
        showFilter: boolean;
        productIds: string[];
        offers: { code: string; label: string; appliesTo: CouponAppliesTo }[];
      };
    }
  >();

  /**
   * Shop PLP “On offer” facet: live auto PRODUCTS/COLLECTION coupons only
   * that are valid in this market. Hidden when an ALL cart offer is live
   * for the market or every published product is covered.
   */
  async shopOfferFilterMeta(marketId?: string): Promise<{
    showFilter: boolean;
    productIds: string[];
    offers: { code: string; label: string; appliesTo: CouponAppliesTo }[];
  }> {
    const cacheKey = marketId?.trim() || '_';
    const nowMs = Date.now();
    const cached = this.offerMetaCache.get(cacheKey);
    if (cached && nowMs - cached.at < 30_000) {
      return cached.value;
    }
    const now = new Date();
    const autos = await this.prisma.coupon.findMany({
      where: {
        active: true,
        autoApply: true,
        type: CouponType.PERCENT,
        ...(marketId ? { OR: [{ marketId: null }, { marketId }] } : {}),
      },
    });
    const live = autos.filter((c) => {
      if (!this.isCurrentlyValid(c, now)) return false;
      if (c.marketId && c.marketId !== marketId) return false;
      return true;
    });
    const done = (value: {
      showFilter: boolean;
      productIds: string[];
      offers: { code: string; label: string; appliesTo: CouponAppliesTo }[];
    }) => {
      this.offerMetaCache.set(cacheKey, { at: Date.now(), value });
      return value;
    };
    const hidden = {
      showFilter: false,
      productIds: [] as string[],
      offers: [] as {
        code: string;
        label: string;
        appliesTo: CouponAppliesTo;
      }[],
    };
    if (live.some((c) => c.appliesTo === CouponAppliesTo.ALL)) {
      return done(hidden);
    }

    const productIds = new Set<string>();
    const collectionIds: string[] = [];
    const offers: {
      code: string;
      label: string;
      appliesTo: CouponAppliesTo;
    }[] = [];
    for (const c of live) {
      if (c.appliesTo === CouponAppliesTo.CUSTOMERS) continue;
      if (c.appliesTo === CouponAppliesTo.PRODUCTS) {
        for (const id of c.targetIds) productIds.add(id);
        offers.push({
          code: c.code,
          label: c.label?.trim() || `${c.value}% off`,
          appliesTo: c.appliesTo,
        });
      } else if (c.appliesTo === CouponAppliesTo.COLLECTION) {
        collectionIds.push(...c.targetIds);
        offers.push({
          code: c.code,
          label: c.label?.trim() || `${c.value}% off`,
          appliesTo: c.appliesTo,
        });
      }
    }
    if (collectionIds.length) {
      const links = await this.prisma.collectionProduct.findMany({
        where: { collectionId: { in: [...new Set(collectionIds)] } },
        select: { productId: true },
      });
      for (const l of links) productIds.add(l.productId);
    }

    if (!productIds.size) {
      return done(hidden);
    }

    const published = await this.prisma.product.count({
      where: {
        status: ProductStatus.PUBLISHED,
        id: { in: [...productIds] },
      },
    });
    const totalPublished = await this.prisma.product.count({
      where: { status: ProductStatus.PUBLISHED },
    });
    if (!published || published >= totalPublished) {
      return done(hidden);
    }
    offers.sort((a, b) => a.label.localeCompare(b.label));
    return done({
      showFilter: true,
      productIds: [...productIds],
      offers,
    });
  }

  /**
   * Shop PLP for `?offer=<couponCode>`: PRODUCTS / COLLECTION target products.
   * ALL / CUSTOMERS / wrong market / inactive → ignore (full catalog).
   */
  async shopOfferProductIdsForCode(
    code: string,
    marketId?: string,
  ): Promise<{
    productIds: string[] | null;
    ignore: boolean;
  }> {
    const token = code.trim();
    if (!token) return { productIds: null, ignore: true };
    const coupon = await this.prisma.coupon.findFirst({
      where: {
        code: { equals: token, mode: 'insensitive' },
        active: true,
      },
    });
    const ignore = { productIds: null as string[] | null, ignore: true };
    if (!coupon || !this.isCurrentlyValid(coupon)) return ignore;
    if (coupon.marketId && coupon.marketId !== marketId) return ignore;
    if (
      coupon.appliesTo === CouponAppliesTo.CUSTOMERS ||
      coupon.appliesTo === CouponAppliesTo.ALL
    ) {
      return ignore;
    }
    const productIds = new Set<string>();
    if (coupon.appliesTo === CouponAppliesTo.PRODUCTS) {
      for (const id of coupon.targetIds) productIds.add(id);
    } else if (coupon.appliesTo === CouponAppliesTo.COLLECTION) {
      if (coupon.targetIds.length) {
        const links = await this.prisma.collectionProduct.findMany({
          where: { collectionId: { in: coupon.targetIds } },
          select: { productId: true },
        });
        for (const l of links) productIds.add(l.productId);
      }
    }
    return { productIds: [...productIds], ignore: false };
  }

  /** Public list of active offers (for offers page / cart hints). */
  async listPublicOffers(
    ctx: {
      marketId?: string;
      customerEmail?: string;
      customerUserId?: string;
    } = {},
  ) {
    const now = new Date();
    const rows = await this.prisma.coupon.findMany({
      where: {
        active: true,
        autoApply: true,
        type: CouponType.PERCENT,
        ...(ctx.marketId
          ? { OR: [{ marketId: null }, { marketId: ctx.marketId }] }
          : { marketId: null }),
      },
      orderBy: [{ minSubtotalPaise: 'asc' }],
    });
    const visible: Coupon[] = [];
    for (const c of rows) {
      if (!this.isCurrentlyValid(c, now)) continue;
      if (!(await this.isPubliclyVisible(c, ctx))) continue;
      visible.push(c);
    }
    const marketIds = [
      ...new Set(
        visible
          .map((c) => c.marketId)
          .filter((id): id is string => Boolean(id)),
      ),
    ];
    const collectionIds = [
      ...new Set(
        visible
          .filter((c) => c.appliesTo === CouponAppliesTo.COLLECTION)
          .flatMap((c) => c.targetIds),
      ),
    ];
    const productIds = [
      ...new Set(
        visible
          .filter((c) => c.appliesTo === CouponAppliesTo.PRODUCTS)
          .flatMap((c) => c.targetIds),
      ),
    ];
    const [markets, collections, products] = await Promise.all([
      marketIds.length
        ? this.prisma.market.findMany({
            where: { id: { in: marketIds } },
            select: { id: true, name: true },
          })
        : Promise.resolve([] as { id: string; name: string }[]),
      collectionIds.length
        ? this.prisma.collection.findMany({
            where: { id: { in: collectionIds } },
            select: { id: true, title: true },
          })
        : Promise.resolve([] as { id: string; title: string }[]),
      productIds.length
        ? this.prisma.product.findMany({
            where: { id: { in: productIds } },
            select: { id: true, name: true },
          })
        : Promise.resolve([] as { id: string; name: string }[]),
    ]);
    const marketName = new Map(markets.map((m) => [m.id, m.name]));
    const collectionTitle = new Map(collections.map((x) => [x.id, x.title]));
    const productName = new Map(products.map((x) => [x.id, x.name]));
    return visible.map((c) => {
      const copy = formatCouponOfferCopy({
        code: c.code,
        label: c.label,
        type: c.type,
        value: c.value,
        minSubtotalPaise: c.minSubtotalPaise,
        usageLimit: c.usageLimit,
        startsAt: c.startsAt,
        endsAt: c.endsAt,
        appliesTo: c.appliesTo,
        autoApply: c.autoApply,
        marketName: c.marketId ? marketName.get(c.marketId) : null,
        collectionTitles:
          c.appliesTo === CouponAppliesTo.COLLECTION
            ? c.targetIds
                .map((id) => collectionTitle.get(id) || '')
                .filter(Boolean)
            : [],
        productNames:
          c.appliesTo === CouponAppliesTo.PRODUCTS
            ? c.targetIds.map((id) => productName.get(id) || '').filter(Boolean)
            : [],
      });
      return {
        code: null,
        label: copy.publicLabel,
        type: c.type,
        value: c.value,
        minSubtotalPaise: c.minSubtotalPaise,
        autoApply: c.autoApply,
        endsAt: c.endsAt,
        appliesTo: c.appliesTo,
        marketId: c.marketId,
        shopHref: shopHrefForCoupon(c.appliesTo, c.code),
      };
    });
  }

  private emptyPublicQuote(nearMiss: PublicNearMiss | null = null) {
    return {
      discountPaise: 0,
      code: null as string | null,
      label: null as string | null,
      autoApplied: false,
      appliesTo: null as CouponAppliesTo | null,
      value: null as number | null,
      qualifyingProductIds: [] as string[],
      qualifyingSubtotalPaise: 0,
      nearMiss,
    };
  }

  private toPublicQuote(quoted: DiscountQuote, bagSubtotalPaise: number) {
    return {
      discountPaise: Math.min(
        quoted.discountPaise,
        quoted.qualifyingSubtotalPaise,
        Math.max(0, bagSubtotalPaise),
      ),
      code: null as string | null,
      label: quoted.coupon.label,
      autoApplied: true,
      appliesTo: quoted.coupon.appliesTo,
      value: quoted.coupon.value,
      qualifyingProductIds: quoted.qualifyingProductIds,
      qualifyingSubtotalPaise: quoted.qualifyingSubtotalPaise,
      nearMiss: null as PublicNearMiss | null,
    };
  }

  /**
   * Best allowed under-min auto offer. Never returns a coupon code.
   * CUSTOMERS only if the shopper is on the list. Scoped offers with
   * zero in-stock eligible lines are not teased.
   */
  private async bestNearMiss(
    ctx: CheckoutDiscountContext,
  ): Promise<PublicNearMiss | null> {
    const now = new Date();
    const autos = await this.prisma.coupon.findMany({
      where: {
        active: true,
        autoApply: true,
        type: CouponType.PERCENT,
        ...(ctx.marketId
          ? { OR: [{ marketId: null }, { marketId: ctx.marketId }] }
          : { marketId: null }),
      },
      orderBy: { createdAt: 'desc' },
    });
    let best: PublicNearMiss | null = null;
    for (const coupon of autos) {
      if (!this.isCurrentlyValid(coupon, now)) continue;
      if (!(await this.isEligible(coupon, ctx))) continue;
      if (coupon.minSubtotalPaise <= 0) continue;
      const qualifyingProductIds = await this.qualifyingProductIds(coupon, ctx);
      if (
        this.isScopedToLines(coupon.appliesTo) &&
        qualifyingProductIds.length === 0
      ) {
        continue;
      }
      const qualifyingSubtotalPaise = this.qualifyingSubtotalPaise(
        coupon,
        ctx,
        qualifyingProductIds,
      );
      if (
        qualifyingSubtotalPaise <= 0 &&
        this.isScopedToLines(coupon.appliesTo)
      ) {
        continue;
      }
      if (qualifyingSubtotalPaise >= coupon.minSubtotalPaise) continue;
      const needPaise = coupon.minSubtotalPaise - qualifyingSubtotalPaise;
      if (needPaise <= 0) continue;
      const candidate: PublicNearMiss = {
        label: coupon.label,
        value: coupon.value,
        needPaise,
        appliesTo: coupon.appliesTo,
        qualifyingSubtotalPaise,
      };
      if (
        !best ||
        candidate.value > best.value ||
        (candidate.value === best.value && candidate.needPaise < best.needPaise)
      ) {
        best = candidate;
      }
    }
    return best;
  }

  /**
   * Storefront quote: reprice + stock-gate on the server, session market/customer.
   * Always 200. Never returns a coupon code.
   */
  async quoteShopperCart(params: {
    items?: ShopperQuoteItem[];
    marketHandle?: string;
    customerEmail?: string;
    customerUserId?: string;
  }) {
    const market = await this.markets.resolve(params.marketHandle);
    const merged = new Map<string, ShopperQuoteItem>();
    for (const raw of params.items ?? []) {
      const productId = raw.productId?.trim();
      const size = raw.size?.trim();
      const quantity = Math.floor(Number(raw.quantity) || 0);
      if (!productId || !size || quantity < 1) continue;
      const key = `${productId}::${size}`;
      const prev = merged.get(key);
      merged.set(key, {
        productId,
        size,
        quantity: Math.min(99, (prev?.quantity ?? 0) + quantity),
      });
    }
    const items = [...merged.values()];
    if (!items.length) {
      return this.emptyPublicQuote();
    }

    const products = await this.prisma.product.findMany({
      where: {
        id: { in: [...new Set(items.map((i) => i.productId))] },
        status: ProductStatus.PUBLISHED,
      },
      include: {
        variants: {
          select: { id: true, size: true, onHand: true, reserved: true },
        },
      },
    });
    const productById = new Map(products.map((p) => [p.id, p]));
    const overrides =
      market != null
        ? await this.markets.productPriceMap(
            products.map((p) => p.id),
            market.id,
          )
        : new Map();

    const linePaise = new Map<string, number>();
    for (const item of items) {
      const product = productById.get(item.productId);
      const variant = product?.variants.find((v) => v.size === item.size);
      if (!product || !variant) continue;
      const atp = Math.max(0, variant.onHand - variant.reserved);
      if (atp < item.quantity) continue;
      const catalogInr = await this.effectivePricePaise({
        pricePaise: product.pricePaise,
        compareAtPaise: product.compareAtPaise,
        category: product.category,
        collection: product.collection,
      });
      let unitPaise = catalogInr;
      if (market) {
        unitPaise = this.markets.resolveProductPrice({
          basePricePaise: catalogInr,
          baseCompareAtPaise: product.compareAtPaise,
          market,
          manualOverride: overrides.get(product.id) ?? null,
        }).pricePaise;
      }
      linePaise.set(
        product.id,
        (linePaise.get(product.id) ?? 0) + unitPaise * item.quantity,
      );
    }

    const collapsed = [...linePaise.entries()].map(([productId, paise]) => ({
      productId,
      paise,
    }));
    const subtotalPaise = collapsed.reduce((s, l) => s + l.paise, 0);
    const discountCtx: CheckoutDiscountContext = {
      subtotalPaise,
      linePaise: collapsed,
      productIds: collapsed.map((l) => l.productId),
      marketId: market?.id,
      customerEmail: params.customerEmail,
      customerUserId: params.customerUserId,
      couponCode: undefined,
      allowExplicitCode: false,
    };

    const quoted = await this.quoteAuto(discountCtx);
    if (quoted && quoted.discountPaise > 0) {
      return this.toPublicQuote(quoted, subtotalPaise);
    }
    return this.emptyPublicQuote(await this.bestNearMiss(discountCtx));
  }

  // —— Banners ——

  listBanners(all = false) {
    return this.prisma.banner.findMany({
      where: all ? undefined : { active: true },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }],
    });
  }

  private isSaleCurrentlyValid(
    s: { active: boolean; startsAt: Date | null; endsAt: Date | null },
    now = new Date(),
  ) {
    if (!s.active) return false;
    if (s.startsAt && s.startsAt > now) return false;
    if (s.endsAt && s.endsAt < now) return false;
    return true;
  }

  /** Resolve optional sale/coupon link; throws if invalid. */
  private async assertBannerLink(
    linkKind?: 'SALE' | 'COUPON' | null,
    linkId?: string | null,
  ) {
    if (!linkKind) {
      return { linkKind: null, linkId: null };
    }
    if (!linkId?.trim()) {
      throw new BadRequestException('Select the linked sale or coupon');
    }
    const id = linkId.trim();
    if (linkKind === 'SALE') {
      const sale = await this.prisma.saleWindow.findUnique({ where: { id } });
      if (!sale) throw new BadRequestException('Linked sale not found');
    } else {
      const coupon = await this.prisma.coupon.findUnique({ where: { id } });
      if (!coupon) throw new BadRequestException('Linked coupon not found');
    }
    return { linkKind, linkId: id };
  }

  async listLiveBanners() {
    const now = new Date();
    const [rows, sales, coupons] = await Promise.all([
      this.prisma.banner.findMany({
        where: { active: true },
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }],
      }),
      this.prisma.saleWindow.findMany(),
      this.prisma.coupon.findMany(),
    ]);
    const saleById = new Map(sales.map((s) => [s.id, s]));
    const couponById = new Map(coupons.map((c) => [c.id, c]));

    return rows.filter((b) => {
      if (b.startsAt && b.startsAt > now) return false;
      if (b.endsAt && b.endsAt < now) return false;
      if (!b.linkKind || !b.linkId) return true;
      if (b.linkKind === 'SALE') {
        const sale = saleById.get(b.linkId);
        return sale ? this.isSaleCurrentlyValid(sale, now) : false;
      }
      const coupon = couponById.get(b.linkId);
      return coupon ? this.isCurrentlyValid(coupon, now) : false;
    });
  }

  async createBanner(data: {
    title: string;
    subtitle?: string;
    imageUrl: string;
    ctaLabel?: string;
    ctaHref?: string;
    sortOrder?: number;
    active?: boolean;
    startsAt?: string;
    endsAt?: string;
    linkKind?: 'SALE' | 'COUPON' | null;
    linkId?: string | null;
  }) {
    if (!data.title?.trim()) throw new BadRequestException('Title required');
    if (!data.imageUrl?.trim()) throw new BadRequestException('Image required');
    const link = await this.assertBannerLink(data.linkKind, data.linkId);
    return this.prisma.banner.create({
      data: {
        title: data.title.trim(),
        subtitle: data.subtitle?.trim() || null,
        imageUrl: data.imageUrl.trim(),
        ctaLabel: data.ctaLabel?.trim() || null,
        ctaHref: data.ctaHref?.trim() || null,
        sortOrder: data.sortOrder ?? 0,
        active: data.active ?? true,
        startsAt: data.startsAt ? new Date(data.startsAt) : null,
        endsAt: data.endsAt ? new Date(data.endsAt) : null,
        linkKind: link.linkKind,
        linkId: link.linkId,
      },
    });
  }

  async updateBanner(
    id: string,
    data: Partial<{
      title: string;
      subtitle: string | null;
      imageUrl: string;
      ctaLabel: string | null;
      ctaHref: string | null;
      sortOrder: number;
      active: boolean;
      startsAt: string | null;
      endsAt: string | null;
      linkKind: 'SALE' | 'COUPON' | null;
      linkId: string | null;
    }>,
  ) {
    const existing = await this.prisma.banner.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Banner not found');

    const linkPatch =
      data.linkKind !== undefined || data.linkId !== undefined
        ? await this.assertBannerLink(
            data.linkKind === undefined ? existing.linkKind : data.linkKind,
            data.linkId === undefined ? existing.linkId : data.linkId,
          )
        : undefined;

    return this.prisma.banner.update({
      where: { id },
      data: {
        title: data.title?.trim(),
        subtitle:
          data.subtitle === undefined
            ? undefined
            : data.subtitle?.trim() || null,
        imageUrl: data.imageUrl?.trim(),
        ctaLabel:
          data.ctaLabel === undefined
            ? undefined
            : data.ctaLabel?.trim() || null,
        ctaHref:
          data.ctaHref === undefined ? undefined : data.ctaHref?.trim() || null,
        sortOrder: data.sortOrder,
        active: data.active,
        startsAt:
          data.startsAt === undefined
            ? undefined
            : data.startsAt
              ? new Date(data.startsAt)
              : null,
        endsAt:
          data.endsAt === undefined
            ? undefined
            : data.endsAt
              ? new Date(data.endsAt)
              : null,
        ...(linkPatch
          ? { linkKind: linkPatch.linkKind, linkId: linkPatch.linkId }
          : {}),
      },
    });
  }

  async deleteBanner(id: string) {
    await this.prisma.banner.delete({ where: { id } }).catch(() => {
      throw new NotFoundException('Banner not found');
    });
    return { ok: true };
  }

  async incrementUsage(tx: Prisma.TransactionClient, couponId: string) {
    await tx.$executeRaw`
      SELECT id FROM "Coupon" WHERE id = ${couponId} FOR UPDATE
    `;
    const coupon = await tx.coupon.findUnique({ where: { id: couponId } });
    if (!coupon || !this.isCurrentlyValid(coupon)) {
      throw new BadRequestException(
        coupon?.usageLimit != null && coupon.usedCount >= coupon.usageLimit
          ? 'Offer usage limit reached'
          : 'Offer is no longer available',
      );
    }
    await tx.coupon.update({
      where: { id: couponId },
      data: { usedCount: { increment: 1 } },
    });
  }

  async incrementUsageByCode(
    tx: Prisma.TransactionClient,
    code: string | null | undefined,
  ) {
    if (!code?.trim()) return;
    const coupon = await tx.coupon.findUnique({
      where: { code: code.trim().toUpperCase() },
    });
    if (!coupon) return;
    await this.incrementUsage(tx, coupon.id);
  }

  /**
   * Give back one use after an unfulfilled paid order.
   * Does not change expiry, limit, or any other coupon config — only usedCount.
   */
  async restoreUsageByCode(
    tx: Prisma.TransactionClient,
    code: string | null | undefined,
  ): Promise<boolean> {
    if (!code?.trim()) return false;
    const coupon = await tx.coupon.findUnique({
      where: { code: code.trim().toUpperCase() },
      select: { id: true, usedCount: true },
    });
    if (!coupon || coupon.usedCount < 1) return false;
    const bumped = await tx.coupon.updateMany({
      where: { id: coupon.id, usedCount: { gt: 0 } },
      data: { usedCount: { decrement: 1 } },
    });
    return bumped.count > 0;
  }

  async restoreUsageForUnfulfilledPaidOrder(
    order: {
      couponCode?: string | null;
      paidAt?: Date | null;
    },
    packs?: { status: string }[],
  ): Promise<boolean> {
    if (!order.couponCode?.trim() || !order.paidAt) return false;
    if (
      packs?.some((p) => p.status === 'SHIPPED' || p.status === 'DELIVERED')
    ) {
      return false;
    }
    return this.prisma.$transaction((tx) =>
      this.restoreUsageByCode(tx, order.couponCode),
    );
  }

  // —— Sale windows ——

  listSales() {
    return this.prisma.saleWindow.findMany({
      orderBy: { createdAt: 'desc' },
    });
  }

  async createSale(data: {
    name: string;
    label?: string;
    scope: 'ALL' | 'COLLECTION' | 'CATEGORY' | 'OCCASION';
    target?: string;
    percentOff: number;
    startsAt?: string;
    endsAt?: string;
    active?: boolean;
  }) {
    if (!data.name?.trim()) throw new BadRequestException('Name required');
    if (data.percentOff < 1 || data.percentOff > 90) {
      throw new BadRequestException('Percent off must be 1–90');
    }
    if (
      (data.scope === 'COLLECTION' ||
        data.scope === 'CATEGORY' ||
        data.scope === 'OCCASION') &&
      !data.target?.trim()
    ) {
      throw new BadRequestException('Target required for scoped sales');
    }
    return this.prisma.saleWindow.create({
      data: {
        name: data.name.trim(),
        label: data.label?.trim() || null,
        scope: data.scope,
        target: data.target?.trim() || null,
        percentOff: data.percentOff,
        startsAt: data.startsAt ? new Date(data.startsAt) : null,
        endsAt: data.endsAt ? new Date(data.endsAt) : null,
        active: data.active ?? true,
      },
    });
  }

  async updateSale(
    id: string,
    data: Partial<{
      name: string;
      label: string | null;
      scope: 'ALL' | 'COLLECTION' | 'CATEGORY' | 'OCCASION';
      target: string | null;
      percentOff: number;
      startsAt: string | null;
      endsAt: string | null;
      active: boolean;
    }>,
  ) {
    const existing = await this.prisma.saleWindow.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Sale not found');
    const nextPct = data.percentOff ?? existing.percentOff;
    if (nextPct < 1 || nextPct > 90) {
      throw new BadRequestException('Percent off must be 1–90');
    }
    return this.prisma.saleWindow.update({
      where: { id },
      data: {
        name: data.name?.trim(),
        label:
          data.label === undefined ? undefined : data.label?.trim() || null,
        scope: data.scope,
        target:
          data.target === undefined ? undefined : data.target?.trim() || null,
        percentOff: data.percentOff,
        startsAt:
          data.startsAt === undefined
            ? undefined
            : data.startsAt
              ? new Date(data.startsAt)
              : null,
        endsAt:
          data.endsAt === undefined
            ? undefined
            : data.endsAt
              ? new Date(data.endsAt)
              : null,
        active: data.active,
      },
    });
  }

  async deleteSale(id: string) {
    await this.prisma.saleWindow.delete({ where: { id } }).catch(() => {
      throw new NotFoundException('Sale not found');
    });
    return { ok: true };
  }

  async listPublicSales() {
    const now = new Date();
    const rows = await this.prisma.saleWindow.findMany({
      where: { active: true },
      orderBy: { createdAt: 'desc' },
    });
    return rows
      .filter((s) => {
        if (s.startsAt && s.startsAt > now) return false;
        if (s.endsAt && s.endsAt < now) return false;
        return true;
      })
      .map((s) => ({
        id: s.id,
        name: s.name,
        label: s.label || `${s.percentOff}% off`,
        scope: s.scope,
        target: s.target,
        percentOff: s.percentOff,
        endsAt: s.endsAt,
      }));
  }

  private async activeSales() {
    const now = new Date();
    const rows = await this.prisma.saleWindow.findMany({
      where: { active: true },
    });
    return rows.filter((s) => {
      if (s.startsAt && s.startsAt > now) return false;
      if (s.endsAt && s.endsAt < now) return false;
      return true;
    });
  }

  /** Active sale windows for request-scoped reuse (avoids N+1 on PLP). */
  async getActiveSales() {
    return this.activeSales();
  }

  /** Best matching sale % for a product. */
  async salePercentForProduct(
    input: {
      category: string;
      collection?: string | null;
      occasion?: string | null;
      categories?: string[];
      collections?: string[];
      occasions?: string[];
    },
    preloadedSales?: Awaited<ReturnType<PromotionsService['activeSales']>>,
  ): Promise<number> {
    const sales = preloadedSales ?? (await this.activeSales());
    const cats = new Set(
      [input.category, ...(input.categories || [])]
        .map((x) => x?.trim())
        .filter(Boolean),
    );
    const cols = new Set(
      [input.collection, ...(input.collections || [])]
        .map((x) => x?.trim())
        .filter(Boolean) as string[],
    );
    const occs = new Set(
      [input.occasion, ...(input.occasions || [])]
        .map((x) => x?.trim())
        .filter(Boolean) as string[],
    );
    let best = 0;
    for (const s of sales) {
      const match =
        s.scope === 'ALL' ||
        (s.scope === 'COLLECTION' && s.target && cols.has(s.target)) ||
        (s.scope === 'CATEGORY' && s.target && cats.has(s.target)) ||
        (s.scope === 'OCCASION' && s.target && occs.has(s.target));
      if (match) {
        best = Math.max(best, Math.min(90, Math.max(0, s.percentOff)));
      }
    }
    return best;
  }

  /** Apply active sale window to base price (paise). */
  async effectivePricePaise(input: {
    pricePaise: number;
    compareAtPaise?: number | null;
    category: string;
    collection?: string | null;
    occasion?: string | null;
    categories?: string[];
    collections?: string[];
    occasions?: string[];
  }): Promise<number> {
    const pct = await this.salePercentForProduct(input);
    if (pct <= 0) return input.pricePaise;
    return Math.max(0, Math.floor((input.pricePaise * (100 - pct)) / 100));
  }

  /** Display prices with sale applied (rupees). */
  async effectiveDisplayPrices(
    input: {
      pricePaise: number;
      compareAtPaise?: number | null;
      category: string;
      collection?: string | null;
      occasion?: string | null;
      categories?: string[];
      collections?: string[];
      occasions?: string[];
    },
    preloadedSales?: Awaited<ReturnType<PromotionsService['activeSales']>>,
  ) {
    const pct = await this.salePercentForProduct(input, preloadedSales);
    if (pct <= 0) {
      return {
        price: input.pricePaise / 100,
        compareAtPrice: input.compareAtPaise
          ? input.compareAtPaise / 100
          : undefined,
        salePercent: 0,
      };
    }
    const effective = Math.max(
      0,
      Math.floor((input.pricePaise * (100 - pct)) / 100),
    );
    const compareFrom =
      input.compareAtPaise && input.compareAtPaise > input.pricePaise
        ? input.compareAtPaise
        : input.pricePaise;
    return {
      price: effective / 100,
      compareAtPrice: compareFrom / 100,
      salePercent: pct,
    };
  }
}
