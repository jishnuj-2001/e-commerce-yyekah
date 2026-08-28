import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Coupon, CouponType, Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';

export type DiscountQuote = {
  coupon: Coupon;
  discountPaise: number;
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
  }) {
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
        autoApply: data.autoApply ?? false,
        active: data.active ?? true,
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
    }>,
  ) {
    await this.get(id);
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
  async quoteDiscount(code: string, subtotalPaise: number): Promise<DiscountQuote> {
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
    return {
      coupon,
      discountPaise: this.computeDiscount(coupon, subtotalPaise),
    };
  }

  /** Best auto-apply promo for this cart (highest discount). */
  async quoteAuto(subtotalPaise: number): Promise<DiscountQuote | null> {
    const now = new Date();
    const autos = await this.prisma.coupon.findMany({
      where: { active: true, autoApply: true },
      orderBy: { createdAt: 'desc' },
    });
    let best: DiscountQuote | null = null;
    for (const coupon of autos) {
      if (!this.isCurrentlyValid(coupon, now)) continue;
      if (subtotalPaise < coupon.minSubtotalPaise) continue;
      const discountPaise = this.computeDiscount(coupon, subtotalPaise);
      if (!best || discountPaise > best.discountPaise) {
        best = { coupon, discountPaise };
      }
    }
    return best;
  }

  /**
   * Prefer explicit coupon code; otherwise best auto-apply.
   */
  async resolveCheckoutDiscount(
    subtotalPaise: number,
    couponCode?: string,
  ): Promise<DiscountQuote | null> {
    if (couponCode?.trim()) {
      return this.quoteDiscount(couponCode, subtotalPaise);
    }
    return this.quoteAuto(subtotalPaise);
  }

  /** Public list of active offers (for offers page / cart hints). */
  async listPublicOffers() {
    const now = new Date();
    const rows = await this.prisma.coupon.findMany({
      where: { active: true },
      orderBy: [{ autoApply: 'desc' }, { minSubtotalPaise: 'asc' }],
    });
    return rows
      .filter((c) => this.isCurrentlyValid(c, now))
      .map((c) => {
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
        };
      });
  }

  async quotePublic(subtotalPaise: number, code?: string) {
    const quoted = await this.resolveCheckoutDiscount(subtotalPaise, code);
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
      autoApplied: quoted.coupon.autoApply && !code?.trim(),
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
