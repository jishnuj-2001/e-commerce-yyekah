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
} from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { isIndiaMarket } from '../orders/checkout-market.util';

export type DiscountQuote = {
  coupon: Coupon;
  discountPaise: number;
};

export type CheckoutDiscountContext = {
  subtotalPaise: number;
  productIds?: string[];
  customerEmail?: string;
  customerUserId?: string;
  marketId?: string;
  /** Ignored at checkout — auto-apply only. Kept for admin/staff flows. */
  couponCode?: string;
};

@Injectable()
export class PromotionsService {
  constructor(private readonly prisma: PrismaService) {}

  list() {
    return this.prisma.coupon.findMany({ orderBy: { createdAt: 'desc' } });
  }

  async create(data: {
    code: string;
    label?: string;
    type: CouponType;
    value: number;
    minSubtotalPaise?: number;
    usageLimit?: number;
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
    if (data.type === CouponType.PERCENT && (data.value < 1 || data.value > 100)) {
      throw new BadRequestException('Percent must be 1–100');
    }
    return this.prisma.coupon.create({
      data: {
        code: data.code.trim().toUpperCase(),
        label: data.label?.trim() || null,
        type: data.type,
        value: data.value,
        minSubtotalPaise: data.minSubtotalPaise ?? 0,
        usageLimit: data.usageLimit,
        startsAt: data.startsAt ? new Date(data.startsAt) : null,
        endsAt: data.endsAt ? new Date(data.endsAt) : null,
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
    await this.get(id);
    if (data.type === CouponType.FIXED) {
      throw new BadRequestException(
        'Fixed-amount coupons are deprecated — use percent offers',
      );
    }
    return this.prisma.coupon.update({
      where: { id },
      data: {
        label:
          data.label === undefined
            ? undefined
            : data.label?.trim() || null,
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
    if (
      coupon.usageLimit != null &&
      coupon.usedCount >= coupon.usageLimit
    ) {
      return false;
    }
    return true;
  }

  computeDiscount(coupon: Coupon, subtotalPaise: number) {
    let discount =
      coupon.type === CouponType.PERCENT
        ? Math.floor((subtotalPaise * coupon.value) / 100)
        : coupon.value;
    return Math.min(discount, Math.max(0, subtotalPaise));
  }

  /** Returns discount paise or throws. */
  async quoteDiscount(
    code: string,
    subtotalPaise: number,
    ctx?: CheckoutDiscountContext,
  ): Promise<DiscountQuote> {
    const coupon = await this.prisma.coupon.findUnique({
      where: { code: code.trim().toUpperCase() },
    });
    if (!coupon || !this.isCurrentlyValid(coupon)) {
      throw new BadRequestException('Invalid or inactive coupon');
    }
    if (subtotalPaise < coupon.minSubtotalPaise) {
      throw new BadRequestException(
        `Minimum cart ₹${(coupon.minSubtotalPaise / 100).toLocaleString('en-IN', {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })} required`,
      );
    }
    if (ctx && !(await this.isEligible(coupon, ctx))) {
      throw new BadRequestException('Coupon does not apply to this cart');
    }
    return {
      coupon,
      discountPaise: this.computeDiscount(coupon, subtotalPaise),
    };
  }

  /** Best auto-apply promo for this cart (highest discount). */
  async quoteAuto(ctx: CheckoutDiscountContext): Promise<DiscountQuote | null> {
    const now = new Date();
    const autos = await this.prisma.coupon.findMany({
      where: {
        active: true,
        autoApply: true,
        ...(ctx.marketId
          ? { OR: [{ marketId: null }, { marketId: ctx.marketId }] }
          : {}),
      },
      orderBy: { createdAt: 'desc' },
    });
    let best: DiscountQuote | null = null;
    for (const coupon of autos) {
      if (!this.isCurrentlyValid(coupon, now)) continue;
      if (ctx.subtotalPaise < coupon.minSubtotalPaise) continue;
      if (!(await this.isEligible(coupon, ctx))) continue;
      const discountPaise = this.computeDiscount(coupon, ctx.subtotalPaise);
      if (!best || discountPaise > best.discountPaise) {
        best = { coupon, discountPaise };
      }
    }
    return best;
  }

  /** Storefront bar / offers list — hide customer-scoped offers unless signed in. */
  async isPubliclyVisible(
    coupon: Coupon,
    ctx: { marketId?: string; customerEmail?: string; customerUserId?: string },
  ): Promise<boolean> {
    if (coupon.marketId && ctx.marketId && coupon.marketId !== ctx.marketId) {
      return false;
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

  /** Auto offer line for the storefront announcement bar (within 14 days of expiry). */
  async pickBarOffer(ctx: {
    marketId?: string;
    customerEmail?: string;
    customerUserId?: string;
  }): Promise<Coupon | null> {
    const now = new Date();
    let market: {
      countryCodes: string[];
      handle: string;
      isPrimary: boolean;
    } | null = null;
    if (ctx.marketId) {
      market = await this.prisma.market.findUnique({
        where: { id: ctx.marketId },
        select: { countryCodes: true, handle: true, isPrimary: true },
      });
    }
    const india = isIndiaMarket(market);

    const autos = await this.prisma.coupon.findMany({
      where: {
        active: true,
        autoApply: true,
        type: CouponType.PERCENT,
        endsAt: { gt: now },
        ...(ctx.marketId
          ? {
              OR: [{ marketId: ctx.marketId }, ...(india ? [{ marketId: null }] : [])],
            }
          : {}),
      },
      orderBy: [{ marketId: 'desc' }, { endsAt: 'asc' }, { value: 'desc' }],
    });
    for (const coupon of autos) {
      if (!this.isCurrentlyValid(coupon, now)) continue;
      if (!(await this.isPubliclyVisible(coupon, ctx))) continue;
      if (!coupon.endsAt) continue;
      const daysLeft = Math.ceil(
        (coupon.endsAt.getTime() - now.getTime()) / 86_400_000,
      );
      if (daysLeft <= 14) return coupon;
    }
    return null;
  }

  private async isEligible(
    coupon: Coupon,
    ctx: CheckoutDiscountContext,
  ): Promise<boolean> {
    if (coupon.marketId && ctx.marketId && coupon.marketId !== ctx.marketId) {
      return false;
    }

    const productIds = ctx.productIds ?? [];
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
   * Auto-apply only at checkout. Explicit codes are for staff/admin reporting.
   */
  async resolveCheckoutDiscount(
    ctx: CheckoutDiscountContext,
  ): Promise<DiscountQuote | null> {
    if (ctx.couponCode?.trim()) {
      return this.quoteDiscount(ctx.couponCode, ctx.subtotalPaise, ctx);
    }
    return this.quoteAuto(ctx);
  }

  /** Public list of active offers (for offers page / cart hints). */
  async listPublicOffers(ctx: {
    marketId?: string;
    customerEmail?: string;
    customerUserId?: string;
  } = {}) {
    const now = new Date();
    const rows = await this.prisma.coupon.findMany({
      where: {
        active: true,
        ...(ctx.marketId
          ? { OR: [{ marketId: null }, { marketId: ctx.marketId }] }
          : {}),
      },
      orderBy: [{ autoApply: 'desc' }, { minSubtotalPaise: 'asc' }],
    });
    const visible: Coupon[] = [];
    for (const c of rows) {
      if (!this.isCurrentlyValid(c, now)) continue;
      if (!(await this.isPubliclyVisible(c, ctx))) continue;
      visible.push(c);
    }
    return visible.map((c) => {
        const fallback =
          (c.type === CouponType.PERCENT
            ? `${c.value}% off`
            : `₹${(c.value / 100).toLocaleString('en-IN', {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })} off`) +
          (c.minSubtotalPaise > 0
            ? ` on orders above ₹${(c.minSubtotalPaise / 100).toLocaleString(
                'en-IN',
                {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                },
              )}`
            : '');
        return {
          code: c.autoApply ? null : c.code,
          label: c.label?.trim() || fallback,
          type: c.type,
          value: c.value,
          minSubtotalPaise: c.minSubtotalPaise,
          autoApply: c.autoApply,
          endsAt: c.endsAt,
          appliesTo: c.appliesTo,
          marketId: c.marketId,
        };
      });
  }

  async quotePublic(
    subtotalPaise: number,
    ctx: Omit<CheckoutDiscountContext, 'subtotalPaise'> = {},
  ) {
    const discountCtx: CheckoutDiscountContext = {
      subtotalPaise,
      ...ctx,
      couponCode: undefined,
    };
    const quoted = await this.quoteAuto(discountCtx);
    if (!quoted) {
      return {
        discountPaise: 0,
        code: null as string | null,
        label: null as string | null,
        autoApplied: false,
      };
    }
    return {
      discountPaise: quoted.discountPaise,
      code: quoted.coupon.code,
      label: quoted.coupon.label,
      autoApplied: true,
    };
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
      return { linkKind: null as null, linkId: null as null };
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
          data.ctaHref === undefined
            ? undefined
            : data.ctaHref?.trim() || null,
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

  /** Best matching sale % for a product. */
  async salePercentForProduct(input: {
    category: string;
    collection?: string | null;
    occasion?: string | null;
    categories?: string[];
    collections?: string[];
    occasions?: string[];
  }): Promise<number> {
    const sales = await this.activeSales();
    const cats = new Set(
      [input.category, ...(input.categories || [])]
        .map((x) => x?.trim())
        .filter(Boolean) as string[],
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
      if (match) best = Math.max(best, s.percentOff);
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
    return Math.max(
      0,
      Math.floor((input.pricePaise * (100 - pct)) / 100),
    );
  }

  /** Display prices with sale applied (rupees). */
  async effectiveDisplayPrices(input: {
    pricePaise: number;
    compareAtPaise?: number | null;
    category: string;
    collection?: string | null;
    occasion?: string | null;
    categories?: string[];
    collections?: string[];
    occasions?: string[];
  }) {
    const pct = await this.salePercentForProduct(input);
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
