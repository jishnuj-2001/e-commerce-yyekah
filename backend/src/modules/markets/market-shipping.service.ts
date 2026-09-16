import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';

export type MarketShippingQuote = {
  rateId: string;
  rateName: string;
  priceMinor: number;
  /** Heuristic transit days for international lanes. */
  estimatedDays: number;
};

/** Reference ETA by destination country (business days, apparel intl). */
const INTL_ETA_DAYS: Record<string, number> = {
  US: 12,
  CA: 14,
  GB: 8,
  DE: 10,
  FR: 10,
  IT: 10,
  ES: 10,
  NL: 10,
  AU: 14,
  AE: 7,
  SG: 6,
};

@Injectable()
export class MarketShippingService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Cheapest flat rate for market + destination country from seeded/admin profiles.
   * Returns null when no zone/rate is configured (caller should block checkout).
   */
  async quoteStandard(params: {
    marketId: string;
    countryCode: string;
  }): Promise<MarketShippingQuote | null> {
    const cc = params.countryCode.trim().toUpperCase();
    const profile = await this.prisma.shippingProfile.findFirst({
      where: { marketId: params.marketId },
      include: {
        zones: {
          where: { countryCodes: { has: cc } },
          include: {
            rates: {
              where: { type: 'FLAT' },
              orderBy: [{ priceMinor: 'asc' }, { name: 'asc' }],
            },
          },
        },
      },
    });
    if (!profile) return null;

    const zone = profile.zones.find((z) => z.rates.length > 0);
    if (!zone?.rates[0]) return null;

    const preferred =
      zone.rates.find((r) => /standard/i.test(r.name)) ?? zone.rates[0];
    const express = zone.rates.find((r) => /express/i.test(r.name));
    const isExpress = preferred.id === express?.id;
    const baseDays = INTL_ETA_DAYS[cc] ?? 12;

    return {
      rateId: preferred.id,
      rateName: preferred.name,
      priceMinor: preferred.priceMinor,
      estimatedDays: isExpress ? Math.max(5, baseDays - 5) : baseDays,
    };
  }

  async quoteRequired(params: {
    marketId: string;
    countryCode: string;
  }): Promise<MarketShippingQuote> {
    const quote = await this.quoteStandard(params);
    if (!quote) {
      throw new NotFoundException(
        `No shipping rate configured for ${params.countryCode} in this market`,
      );
    }
    return quote;
  }
}
