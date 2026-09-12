import {

  BadRequestException,

  Injectable,

} from '@nestjs/common';

import {

  StorefrontAnnouncementKind,

} from '@prisma/client';

import { PrismaService } from '../../common/prisma/prisma.service';

import { MarketDeliveryService } from '../markets/market-delivery.service';
import { MarketResolutionService } from '../markets/market-resolution.service';
import { isIndiaMarket } from '../orders/checkout-market.util';
import { PromotionsService } from '../promotions/promotions.service';
import { shopHrefForCoupon } from '../promotions/coupon-copy';
import { safeStorefrontHref } from '../../common/http/safe-href';
import { CouponAppliesTo } from '@prisma/client';



export type StorefrontBarLine = {

  text: string;

  href: string;

  kind: StorefrontAnnouncementKind;

  auto: boolean;

};



export type StorefrontBarContext = {

  marketId?: string;

  customerEmail?: string;

  customerUserId?: string;

};

export type AdminAutoLine = {
  kind: StorefrontAnnouncementKind;
  text: string;
  href: string;
  scope?: 'pieces' | 'collections' | 'whole_shop' | 'invited';
  signedInOnly?: boolean;
};



function formatMinor(amountMinor: number, currencyCode: string) {

  const major = amountMinor / 100;

  try {

    return new Intl.NumberFormat('en', {

      style: 'currency',

      currency: currencyCode,

      minimumFractionDigits: major % 1 === 0 ? 0 : 2,

      maximumFractionDigits: 2,

    }).format(major);

  } catch {

    return `₹${major.toLocaleString('en-IN', {

      minimumFractionDigits: major % 1 === 0 ? 0 : 2,

      maximumFractionDigits: 2,

    })}`;

  }

}



@Injectable()

export class StorefrontBarService {

  constructor(

    private readonly prisma: PrismaService,

    private readonly marketDelivery: MarketDeliveryService,

    private readonly promotions: PromotionsService,

    private readonly markets: MarketResolutionService,

  ) {}



  private isLive(row: {

    active: boolean;

    startsAt: Date | null;

    endsAt: Date | null;

  }) {

    if (!row.active) return false;

    const now = new Date();

    if (row.startsAt && row.startsAt > now) return false;

    if (row.endsAt && row.endsAt < now) return false;

    return true;

  }



  private async deliveryLine(
    ctx: StorefrontBarContext,
  ): Promise<StorefrontBarLine | null> {
    const delivery = await this.marketDelivery.resolve({
      marketId: ctx.marketId,
    });

    let market: {
      currencyCode: string;
      countryCodes: string[];
      handle: string;
      isPrimary: boolean;
    } | null = null;

    if (ctx.marketId) {
      market = await this.prisma.market.findUnique({
        where: { id: ctx.marketId },
        select: {
          currencyCode: true,
          countryCodes: true,
          handle: true,
          isPrimary: true,
        },
      });
    }

    const currencyCode = market?.currencyCode ?? 'INR';
    const india = isIndiaMarket(market);

    if (india) {
      const threshold = delivery.freeShippingMinMinor;
      const text =
        threshold != null
          ? `Free delivery over ${formatMinor(threshold, currencyCode)}`
          : 'Free delivery · rates at checkout';
      return {
        text,
        href: '/shop',
        kind: StorefrontAnnouncementKind.DELIVERY,
        auto: true,
      };
    }

    return {
      text: 'Intl shipping at checkout',
      href: '/shop',
      kind: StorefrontAnnouncementKind.DELIVERY,
      auto: true,
    };
  }



  async listPublic(ctx: StorefrontBarContext = {}): Promise<{

    lines: StorefrontBarLine[];

  }> {

    const now = new Date();

    const lines: StorefrontBarLine[] = [];



    const custom = await this.prisma.storefrontAnnouncement.findMany({

      where: { kind: StorefrontAnnouncementKind.CUSTOM, active: true },

      orderBy: [{ priority: 'desc' }, { createdAt: 'desc' }],

    });

    for (const row of custom) {

      if (!this.isLive(row)) continue;

      lines.push({

        text: row.text,

        href: safeStorefrontHref(row.link),

        kind: row.kind,

        auto: false,

      });

    }



    const delivery = await this.deliveryLine(ctx);

    if (delivery) lines.push(delivery);



    const featured = await this.prisma.collection.findFirst({

      where: { featuredOnHome: true, status: 'LIVE' },

      orderBy: [{ publishAt: 'desc' }, { createdAt: 'desc' }],

    });

    if (featured) {
      const look =
        featured.lookJson && typeof featured.lookJson === 'object'
          ? (featured.lookJson as Record<string, unknown>)
          : {};
      const announcementEnabled =
        look.announcementEnabled === undefined
          ? true
          : Boolean(look.announcementEnabled);
      if (announcementEnabled) {
        const code = featured.periodCode?.trim();
        const title = featured.title?.trim() || 'Latest collection';
        const label = code ? `${code} · ${title}` : title;
        const custom =
          typeof look.announcementText === 'string'
            ? look.announcementText.trim()
            : '';
        const href = code
          ? `/shop?collection=${encodeURIComponent(code)}`
          : featured.slug
            ? `/collections/${featured.slug}`
            : '/collections';
        lines.push({
          text: custom || `Now showing · ${label}`,
          href,
          kind: StorefrontAnnouncementKind.EDITION,
          auto: true,
        });
      }
    }



    const currencyCode = await this.currencyForMarket(ctx.marketId);
    const offers = await this.promotions.listBarOffers(ctx);
    for (const offer of offers) {
      lines.push({
        text: this.offerTickerText(offer, currencyCode, now),
        href: shopHrefForCoupon(offer.appliesTo, offer.code),
        kind: StorefrontAnnouncementKind.OFFER,
        auto: true,
      });
    }

    return { lines };

  }

  private async currencyForMarket(marketId?: string) {
    if (!marketId) return 'INR';
    const market = await this.prisma.market.findUnique({
      where: { id: marketId },
      select: { currencyCode: true },
    });
    return market?.currencyCode || 'INR';
  }

  private offerTickerText(
    offer: {
      label: string | null;
      value: number;
      minSubtotalPaise: number;
      endsAt: Date | null;
      appliesTo: CouponAppliesTo;
    },
    currencyCode: string,
    now: Date,
  ) {
    const label =
      offer.label?.trim() ||
      `${offer.value}% off` +
        (offer.minSubtotalPaise > 0
          ? ` above ${formatMinor(offer.minSubtotalPaise, currencyCode)}`
          : '');
    if (!offer.endsAt) return label;
    const daysLeft = Math.ceil(
      (offer.endsAt.getTime() - now.getTime()) / 86_400_000,
    );
    if (daysLeft <= 0) return label;
    return `${label} · ends in ${daysLeft} day${daysLeft === 1 ? '' : 's'}`;
  }

  private offerScope(
    appliesTo: CouponAppliesTo,
  ): AdminAutoLine['scope'] {
    switch (appliesTo) {
      case CouponAppliesTo.PRODUCTS:
        return 'pieces';
      case CouponAppliesTo.COLLECTION:
        return 'collections';
      case CouponAppliesTo.CUSTOMERS:
        return 'invited';
      default:
        return 'whole_shop';
    }
  }

  async adminPreview() {
    const market = await this.markets.resolve(null);
    const ctx: StorefrontBarContext = { marketId: market?.id };
    const publicBar = await this.listPublic(ctx);
    const now = new Date();
    const currencyCode = await this.currencyForMarket(ctx.marketId);
    const publicOffers = await this.promotions.listBarOffers(ctx);
    let offerIdx = 0;
    const auto: AdminAutoLine[] = publicBar.lines
      .filter((l) => l.auto)
      .map((l) => {
        const match =
          l.kind === StorefrontAnnouncementKind.OFFER
            ? publicOffers[offerIdx++]
            : undefined;
        return {
          kind: l.kind,
          text: l.text,
          href: l.href,
          scope: match ? this.offerScope(match.appliesTo) : undefined,
        };
      });

    const seen = new Set(publicOffers.map((o) => o.id));
    const customers = await this.promotions.listStaffCustomerOffers(
      ctx.marketId,
    );
    for (const offer of customers) {
      if (seen.has(offer.id)) continue;
      auto.push({
        kind: StorefrontAnnouncementKind.OFFER,
        text: this.offerTickerText(offer, currencyCode, now),
        href: shopHrefForCoupon(offer.appliesTo, offer.code),
        scope: 'invited',
        signedInOnly: true,
      });
    }

    return { lines: publicBar.lines, auto };
  }



  adminList() {

    return this.prisma.storefrontAnnouncement.findMany({

      orderBy: [{ priority: 'desc' }, { createdAt: 'desc' }],

    });

  }



  async adminCreate(body: {

    text: string;

    link?: string | null;

    priority?: number;

    active?: boolean;

    startsAt?: string | null;

    endsAt?: string | null;

  }) {

    if (!body.text.trim()) {

      throw new BadRequestException('Text required');

    }

    return this.prisma.storefrontAnnouncement.create({

      data: {

        kind: StorefrontAnnouncementKind.CUSTOM,

        text: body.text.trim(),

        link: body.link ? safeStorefrontHref(body.link) : null,

        priority: body.priority ?? 0,

        active: body.active ?? true,

        startsAt: body.startsAt ? new Date(body.startsAt) : null,

        endsAt: body.endsAt ? new Date(body.endsAt) : null,

      },

    });

  }



  async adminUpdate(

    id: string,

    body: Partial<{

      text: string;

      link: string | null;

      priority: number;

      active: boolean;

      startsAt: string | null;

      endsAt: string | null;

    }>,

  ) {

    await this.prisma.storefrontAnnouncement.findUniqueOrThrow({

      where: { id },

    });

    return this.prisma.storefrontAnnouncement.update({

      where: { id },

      data: {

        ...(body.text != null ? { text: body.text.trim() } : {}),

        ...(body.link !== undefined
          ? { link: body.link ? safeStorefrontHref(body.link) : null }
          : {}),

        ...(body.priority != null ? { priority: body.priority } : {}),

        ...(body.active != null ? { active: body.active } : {}),

        ...(body.startsAt !== undefined

          ? { startsAt: body.startsAt ? new Date(body.startsAt) : null }

          : {}),

        ...(body.endsAt !== undefined

          ? { endsAt: body.endsAt ? new Date(body.endsAt) : null }

          : {}),

      },

    });

  }



  async adminDelete(id: string) {

    await this.prisma.storefrontAnnouncement.delete({ where: { id } });

    return { ok: true };

  }

}


