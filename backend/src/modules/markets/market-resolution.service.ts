import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import {
  Market,
  MarketPricingSettings,
  MarketPricingStrategy,
  MarketStatus,
  PriceRoundingRule,
  ProductMarketPrice,
} from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';

/** Fallback INR→presentment rates when a market has no fixedRate (matches seed). */
const DEFAULT_FX_FROM_INR: Record<string, number> = {
  USD: 0.012,
  GBP: 0.0095,
  EUR: 0.011,
  CAD: 0.016,
  AUD: 0.018,
  AED: 0.044,
  SGD: 0.016,
};

export type ResolvedMarket = Market & {
  pricing: MarketPricingSettings | null;
};

export type MarketPriceResult = {
  pricePaise: number;
  compareAtPaise: number | null;
  currencyCode: string;
  marketId: string;
  marketHandle: string;
};

@Injectable()
export class MarketResolutionService {
  constructor(private readonly prisma: PrismaService) {}

  /** Active markets for storefront picker. */
  async listActivePublic() {
    const rows = await this.prisma.market.findMany({
      where: { status: MarketStatus.ACTIVE },
      include: { pricing: true, tax: true },
      orderBy: [{ isPrimary: 'desc' }, { name: 'asc' }],
    });
    return rows.map((m) => this.toPublicDto(m));
  }

  /** Resolve by handle, else primary ACTIVE market, else first ACTIVE. */
  async resolve(handle?: string | null): Promise<ResolvedMarket | null> {
    const normalized = handle?.trim().toLowerCase();
    if (normalized) {
      const found = await this.prisma.market.findFirst({
        where: {
          handle: normalized,
          status: MarketStatus.ACTIVE,
        },
        include: { pricing: true },
      });
      if (found) return found;
    }

    const primary = await this.prisma.market.findFirst({
      where: { isPrimary: true, status: MarketStatus.ACTIVE },
      include: { pricing: true },
    });
    if (primary) return primary;

    return this.prisma.market.findFirst({
      where: { status: MarketStatus.ACTIVE },
      include: { pricing: true },
      orderBy: { createdAt: 'asc' },
    });
  }

  async resolveRequired(handle?: string | null): Promise<ResolvedMarket> {
    const market = await this.resolve(handle);
    if (!market) {
      throw new NotFoundException('No active market configured');
    }
    return market;
  }

  /** Country must belong to at least one ACTIVE market (address save / anti-tamper). */
  async assertCountryShippable(countryCode: string): Promise<void> {
    const cc = (countryCode ?? 'IN').trim().toUpperCase();
    if (!/^[A-Z]{2}$/.test(cc)) {
      throw new BadRequestException('Invalid country code');
    }
    const row = await this.prisma.market.findFirst({
      where: {
        status: MarketStatus.ACTIVE,
        countryCodes: { has: cc },
      },
    });
    if (!row) {
      throw new BadRequestException(
        `We do not ship to ${cc}. Choose a country from an active market.`,
      );
    }
  }

  /** Batch-load manual overrides for a product set. */
  async productPriceMap(
    productIds: string[],
    marketId: string,
  ): Promise<Map<string, ProductMarketPrice>> {
    const unique = [...new Set(productIds.filter(Boolean))];
    if (!unique.length) return new Map();
    const rows = await this.prisma.productMarketPrice.findMany({
      where: { marketId, productId: { in: unique } },
    });
    return new Map(rows.map((r) => [r.productId, r]));
  }

  resolveProductPrice(params: {
    basePricePaise: number;
    baseCompareAtPaise: number | null;
    market: ResolvedMarket;
    manualOverride?: ProductMarketPrice | null;
  }): MarketPriceResult {
    const { market, manualOverride } = params;
    const pricing = market.pricing;
    let priceMinor = params.basePricePaise;
    let compareAtMinor = params.baseCompareAtPaise;

    const strategy = pricing?.strategy ?? MarketPricingStrategy.AUTOMATIC;
    const currency = market.currencyCode.toUpperCase();

    if (strategy === MarketPricingStrategy.MANUAL && manualOverride) {
      priceMinor = manualOverride.amountMinor;
      compareAtMinor = manualOverride.compareAtMinor ?? null;
    } else {
      // Catalog prices are stored in INR minor units. Convert whenever the
      // presentment currency differs so "$4,999" never means "₹4,999 with a $".
      const rate = this.conversionRateFromInr(market);
      if (rate != null) {
        priceMinor = Math.round(params.basePricePaise * rate);
        compareAtMinor =
          params.baseCompareAtPaise != null
            ? Math.round(params.baseCompareAtPaise * rate)
            : null;
      }

      if (strategy === MarketPricingStrategy.AUTOMATIC) {
        const pct = pricing?.priceAdjustmentPercent ?? 0;
        if (pct !== 0) {
          const factor = 1 + pct / 100;
          priceMinor = Math.round(priceMinor * factor);
          compareAtMinor =
            compareAtMinor != null
              ? Math.round(compareAtMinor * factor)
              : null;
        }
      }
    }

    const rounding = pricing?.roundingRule ?? PriceRoundingRule.NEAREST;
    priceMinor = this.applyRounding(priceMinor, rounding);
    if (compareAtMinor != null) {
      compareAtMinor = this.applyRounding(compareAtMinor, rounding);
    }

    return {
      pricePaise: priceMinor,
      compareAtPaise: compareAtMinor,
      currencyCode: currency,
      marketId: market.id,
      marketHandle: market.handle,
    };
  }

  /** INR → presentment FX. Prefer market fixedRate; else seeded defaults. */
  private conversionRateFromInr(market: ResolvedMarket): number | null {
    const currency = market.currencyCode.toUpperCase();
    if (currency === 'INR') return null;
    const configured = market.pricing?.fixedRate;
    if (configured != null && configured > 0) return configured;
    return DEFAULT_FX_FROM_INR[currency] ?? null;
  }

  private applyRounding(amountMinor: number, rule: PriceRoundingRule): number {
    switch (rule) {
      case PriceRoundingRule.CEIL:
        return Math.ceil(amountMinor / 100) * 100;
      case PriceRoundingRule.FLOOR:
        return Math.floor(amountMinor / 100) * 100;
      case PriceRoundingRule.NEAREST:
        return Math.round(amountMinor / 100) * 100;
      default:
        return amountMinor;
    }
  }

  private toPublicDto(
    m: Market & {
      pricing: MarketPricingSettings | null;
      tax: { taxInclusive: boolean; ratePercent: number; dutiesAtDelivery: boolean } | null;
    },
  ) {
    return {
      id: m.id,
      name: m.name,
      handle: m.handle,
      isPrimary: m.isPrimary,
      countryCodes: m.countryCodes,
      currencyCode: m.currencyCode,
      pricing: m.pricing
        ? {
            strategy: m.pricing.strategy,
            roundingRule: m.pricing.roundingRule,
          }
        : null,
      tax: m.tax
        ? {
            taxInclusive: m.tax.taxInclusive,
            ratePercent: m.tax.ratePercent,
            dutiesAtDelivery: m.tax.dutiesAtDelivery,
          }
        : null,
    };
  }
}
