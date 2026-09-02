import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';

export type ResolvedMarketDelivery = {
  freeShippingMinMinor: number | null;
  flatShippingMinor: number;
  source: 'market' | 'store';
};

const DEFAULT_FREE_SHIPPING_MIN = 100_000;
const DEFAULT_FLAT_SHIPPING = 9_900;

@Injectable()
export class MarketDeliveryService {
  constructor(private readonly prisma: PrismaService) {}
  qualifiesForFreeShipping(
    afterDiscountMinor: number,
    freeShippingMinMinor: number | null,
  ) {
    return (
      freeShippingMinMinor != null &&
      afterDiscountMinor >= freeShippingMinMinor
    );
  }

  /** Per-market delivery thresholds with global store fallback. */
  async resolve(params: {
    marketId?: string | null;
  }): Promise<ResolvedMarketDelivery> {
    if (params.marketId) {
      const delivery = await this.prisma.marketDeliverySettings.findUnique({
        where: { marketId: params.marketId },
      });
      if (delivery) {
        return {
          freeShippingMinMinor: delivery.freeShippingMinMinor,
          flatShippingMinor: delivery.flatShippingMinor,
          source: 'market',
        };
      }
    }

    const store = await this.prisma.storeSettings.findUnique({
      where: { id: 'default' },
    });
    return {
      freeShippingMinMinor:
        store?.freeShippingMinPaise ?? DEFAULT_FREE_SHIPPING_MIN,
      flatShippingMinor: store?.flatShippingPaise ?? DEFAULT_FLAT_SHIPPING,
      source: 'store',
    };
  }
}