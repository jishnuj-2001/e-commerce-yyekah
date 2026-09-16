import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  CancelRefundMode,
  MarketPricingStrategy,
  MarketReverseMode,
  MarketStatus,
  OrderStatus,
  PriceRoundingRule,
  ShippingRateType,
} from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { isIndiaMarket } from '../orders/checkout-market.util';

const ISO3166_ALPHA2 = /^[A-Z]{2}$/;

function normalizeCountryCodes(codes: string[]): string[] {
  const out: string[] = [];
  for (const raw of codes) {
    const cc = raw.trim().toUpperCase();
    if (!ISO3166_ALPHA2.test(cc)) {
      throw new BadRequestException(`Invalid country code: ${raw}`);
    }
    if (!out.includes(cc)) out.push(cc);
  }
  if (!out.length) {
    throw new BadRequestException('At least one country code is required');
  }
  return out;
}

@Injectable()
export class MarketsService {
  constructor(private readonly prisma: PrismaService) {}

  async adminList() {
    return this.prisma.market.findMany({
      include: {
        pricing: true,
        tax: true,
        _count: {
          select: {
            productPrices: true,
            shippingProfiles: true,
            orders: true,
          },
        },
      },
      orderBy: [{ isPrimary: 'desc' }, { name: 'asc' }],
    });
  }

  async adminGet(idOrHandle: string) {
    const market = await this.prisma.market.findFirst({
      where: {
        OR: [{ id: idOrHandle }, { handle: idOrHandle.toLowerCase() }],
      },
      include: {
        pricing: true,
        tax: true,
        delivery: true,
        commercePolicy: true,
        shippingProfiles: {
          include: {
            zones: {
              include: { rates: true },
              orderBy: { name: 'asc' },
            },
          },
          orderBy: { name: 'asc' },
        },
      },
    });
    if (!market) throw new NotFoundException('Market not found');
    return market;
  }

  async adminCreate(body: {
    name: string;
    handle: string;
    status?: MarketStatus;
    isPrimary?: boolean;
    countryCodes: string[];
    currencyCode: string;
    pricing?: {
      strategy?: MarketPricingStrategy;
      fixedRate?: number | null;
      priceAdjustmentPercent?: number;
      roundingRule?: PriceRoundingRule;
    };
    tax?: {
      taxInclusive?: boolean;
      ratePercent?: number;
      dutiesAtDelivery?: boolean;
    };
    delivery?: {
      freeShippingMinMinor?: number | null;
      flatShippingMinor?: number;
    };
    commercePolicy?: {
      cancelUntilStatus?: OrderStatus;
      cancelRefundMode?: CancelRefundMode;
      autoRefundMaxMinor?: number | null;
      returnsEnabled?: boolean;
      returnWindowDays?: number;
      returnShipBackDays?: number;
      reverseMode?: MarketReverseMode;
      reversePickupFeeMinor?: number;
      freeReturnReasons?: string[];
      refundOriginalShippingOnFullReturn?: boolean;
      refundDuties?: boolean;
      rvpQcEnabled?: boolean;
      exchangePreferred?: boolean;
      restockingFeeMinor?: number;
      serialReturnerWindowDays?: number | null;
      serialReturnerFeeBumpMinor?: number;
    };
  }) {
    const handle = body.handle.trim().toLowerCase();
    if (!handle) throw new BadRequestException('handle required');
    const countryCodes = normalizeCountryCodes(body.countryCodes);
    const india = countryCodes.includes('IN');

    return this.prisma.$transaction(async (tx) => {
      if (body.isPrimary) {
        await tx.market.updateMany({
          data: { isPrimary: false },
          where: { isPrimary: true },
        });
      }

      const market = await tx.market.create({
        data: {
          name: body.name.trim(),
          handle,
          status: body.status ?? MarketStatus.INACTIVE,
          isPrimary: Boolean(body.isPrimary),
          countryCodes,
          currencyCode: body.currencyCode.toUpperCase(),
          pricing: {
            create: {
              strategy:
                body.pricing?.strategy ?? MarketPricingStrategy.AUTOMATIC,
              fixedRate: body.pricing?.fixedRate ?? null,
              priceAdjustmentPercent: body.pricing?.priceAdjustmentPercent ?? 0,
              roundingRule:
                body.pricing?.roundingRule ?? PriceRoundingRule.NEAREST,
            },
          },
          tax: {
            create: {
              taxInclusive: body.tax?.taxInclusive ?? true,
              ratePercent: body.tax?.ratePercent ?? 0,
              dutiesAtDelivery: body.tax?.dutiesAtDelivery ?? false,
            },
          },
          delivery: {
            create: {
              freeShippingMinMinor: body.delivery?.freeShippingMinMinor ?? null,
              flatShippingMinor: body.delivery?.flatShippingMinor ?? 9900,
            },
          },
          commercePolicy: {
            create: {
              cancelUntilStatus:
                body.commercePolicy?.cancelUntilStatus ?? OrderStatus.CONFIRMED,
              cancelRefundMode:
                body.commercePolicy?.cancelRefundMode ??
                CancelRefundMode.FINANCE_APPROVAL,
              autoRefundMaxMinor:
                body.commercePolicy?.autoRefundMaxMinor ?? null,
              returnsEnabled: body.commercePolicy?.returnsEnabled ?? true,
              returnWindowDays: body.commercePolicy?.returnWindowDays ?? 1,
              returnShipBackDays: body.commercePolicy?.returnShipBackDays ?? 7,
              reverseMode:
                body.commercePolicy?.reverseMode ??
                (india ? MarketReverseMode.RVP : MarketReverseMode.SELF_SHIP),
              reversePickupFeeMinor:
                body.commercePolicy?.reversePickupFeeMinor ?? 0,
              freeReturnReasonsJson:
                body.commercePolicy?.freeReturnReasons ?? [
                  'DEFECT',
                  'WRONG_ITEM',
                  'SIZE_FIT',
                ],
              refundOriginalShippingOnFullReturn:
                body.commercePolicy?.refundOriginalShippingOnFullReturn ?? true,
              refundDuties: body.commercePolicy?.refundDuties ?? false,
              rvpQcEnabled:
                body.commercePolicy?.rvpQcEnabled ?? india,
              exchangePreferred:
                body.commercePolicy?.exchangePreferred ?? false,
              restockingFeeMinor:
                body.commercePolicy?.restockingFeeMinor ?? 0,
              serialReturnerWindowDays:
                body.commercePolicy?.serialReturnerWindowDays ?? null,
              serialReturnerFeeBumpMinor:
                body.commercePolicy?.serialReturnerFeeBumpMinor ?? 0,
            },
          },
        },
        include: {
          pricing: true,
          tax: true,
          delivery: true,
          commercePolicy: true,
        },
      });

      return market;
    });
  }

  async adminUpdate(
    idOrHandle: string,
    body: {
      name?: string;
      handle?: string;
      status?: MarketStatus;
      isPrimary?: boolean;
      countryCodes?: string[];
      currencyCode?: string;
      pricing?: {
        strategy?: MarketPricingStrategy;
        fixedRate?: number | null;
        priceAdjustmentPercent?: number;
        roundingRule?: PriceRoundingRule;
      };
      tax?: {
        taxInclusive?: boolean;
        ratePercent?: number;
        dutiesAtDelivery?: boolean;
      };
      delivery?: {
        freeShippingMinMinor?: number | null;
        flatShippingMinor?: number;
      };
      commercePolicy?: {
        cancelUntilStatus?: OrderStatus;
        cancelRefundMode?: CancelRefundMode;
        autoRefundMaxMinor?: number | null;
        returnsEnabled?: boolean;
        returnWindowDays?: number;
        returnShipBackDays?: number;
        reverseMode?: MarketReverseMode;
        reversePickupFeeMinor?: number;
        freeReturnReasons?: string[];
        refundOriginalShippingOnFullReturn?: boolean;
        refundDuties?: boolean;
        rvpQcEnabled?: boolean;
        exchangePreferred?: boolean;
        restockingFeeMinor?: number;
        serialReturnerWindowDays?: number | null;
        serialReturnerFeeBumpMinor?: number;
      };
    },
  ) {
    const existing = await this.adminGet(idOrHandle);

    if (existing.isPrimary) {
      if (body.status === MarketStatus.INACTIVE) {
        throw new BadRequestException(
          'Cannot deactivate the primary market (India)',
        );
      }
      if (body.isPrimary === false) {
        throw new BadRequestException(
          'Cannot remove primary flag from the India market',
        );
      }
    }

    if (
      body.status === MarketStatus.ACTIVE &&
      existing.status !== MarketStatus.ACTIVE &&
      !isIndiaMarket(existing)
    ) {
      const profileCount = await this.prisma.shippingProfile.count({
        where: { marketId: existing.id },
      });
      if (profileCount === 0) {
        throw new BadRequestException(
          'Add at least one shipping profile before activating this market',
        );
      }
    }

    const countryCodes = body.countryCodes
      ? normalizeCountryCodes(body.countryCodes)
      : undefined;

    return this.prisma.$transaction(async (tx) => {
      if (body.isPrimary) {
        await tx.market.updateMany({
          data: { isPrimary: false },
          where: { isPrimary: true, NOT: { id: existing.id } },
        });
      }

      const handle = body.handle?.trim().toLowerCase();
      const market = await tx.market.update({
        where: { id: existing.id },
        data: {
          ...(body.name != null ? { name: body.name.trim() } : {}),
          ...(handle ? { handle } : {}),
          ...(body.status != null ? { status: body.status } : {}),
          ...(body.isPrimary != null ? { isPrimary: body.isPrimary } : {}),
          ...(countryCodes ? { countryCodes } : {}),
          ...(body.currencyCode
            ? { currencyCode: body.currencyCode.toUpperCase() }
            : {}),
        },
      });

      if (body.pricing) {
        await tx.marketPricingSettings.upsert({
          where: { marketId: market.id },
          create: {
            marketId: market.id,
            strategy: body.pricing.strategy ?? MarketPricingStrategy.AUTOMATIC,
            fixedRate: body.pricing.fixedRate ?? null,
            priceAdjustmentPercent: body.pricing.priceAdjustmentPercent ?? 0,
            roundingRule: body.pricing.roundingRule ?? PriceRoundingRule.NEAREST,
          },
          update: {
            ...(body.pricing.strategy != null
              ? { strategy: body.pricing.strategy }
              : {}),
            ...(body.pricing.fixedRate !== undefined
              ? { fixedRate: body.pricing.fixedRate }
              : {}),
            ...(body.pricing.priceAdjustmentPercent != null
              ? { priceAdjustmentPercent: body.pricing.priceAdjustmentPercent }
              : {}),
            ...(body.pricing.roundingRule != null
              ? { roundingRule: body.pricing.roundingRule }
              : {}),
          },
        });
      }

      if (body.tax) {
        await tx.marketTaxSettings.upsert({
          where: { marketId: market.id },
          create: {
            marketId: market.id,
            taxInclusive: body.tax.taxInclusive ?? true,
            ratePercent: body.tax.ratePercent ?? 0,
            dutiesAtDelivery: body.tax.dutiesAtDelivery ?? false,
          },
          update: {
            ...(body.tax.taxInclusive != null
              ? { taxInclusive: body.tax.taxInclusive }
              : {}),
            ...(body.tax.ratePercent != null
              ? { ratePercent: body.tax.ratePercent }
              : {}),
            ...(body.tax.dutiesAtDelivery != null
              ? { dutiesAtDelivery: body.tax.dutiesAtDelivery }
              : {}),
          },
        });
      }

      if (body.delivery) {
        const india = isIndiaMarket({
          countryCodes: market.countryCodes,
          handle: market.handle,
          isPrimary: market.isPrimary,
        });
        const freeShippingMinMinor = india
          ? (body.delivery.freeShippingMinMinor ?? null)
          : null;

        await tx.marketDeliverySettings.upsert({
          where: { marketId: market.id },
          create: {
            marketId: market.id,
            freeShippingMinMinor,
            flatShippingMinor: body.delivery.flatShippingMinor ?? 9900,
          },
          update: {
            ...(body.delivery.freeShippingMinMinor !== undefined || !india
              ? { freeShippingMinMinor }
              : {}),
            ...(body.delivery.flatShippingMinor != null
              ? { flatShippingMinor: body.delivery.flatShippingMinor }
              : {}),
          },
        });
      }

      if (body.commercePolicy) {
        const cp = body.commercePolicy;
        await tx.marketCommercePolicy.upsert({
          where: { marketId: market.id },
          create: {
            marketId: market.id,
            cancelUntilStatus: cp.cancelUntilStatus ?? OrderStatus.CONFIRMED,
            cancelRefundMode:
              cp.cancelRefundMode ?? CancelRefundMode.FINANCE_APPROVAL,
            autoRefundMaxMinor: cp.autoRefundMaxMinor ?? null,
            returnsEnabled: cp.returnsEnabled ?? true,
            returnWindowDays: cp.returnWindowDays ?? 1,
            returnShipBackDays: cp.returnShipBackDays ?? 7,
            reverseMode: cp.reverseMode ?? MarketReverseMode.RVP,
            reversePickupFeeMinor: cp.reversePickupFeeMinor ?? 0,
            freeReturnReasonsJson: cp.freeReturnReasons ?? [
              'DEFECT',
              'WRONG_ITEM',
              'SIZE_FIT',
            ],
            refundOriginalShippingOnFullReturn:
              cp.refundOriginalShippingOnFullReturn ?? true,
            refundDuties: cp.refundDuties ?? false,
            rvpQcEnabled: cp.rvpQcEnabled ?? true,
            exchangePreferred: cp.exchangePreferred ?? false,
            restockingFeeMinor: cp.restockingFeeMinor ?? 0,
            serialReturnerWindowDays: cp.serialReturnerWindowDays ?? null,
            serialReturnerFeeBumpMinor: cp.serialReturnerFeeBumpMinor ?? 0,
          },
          update: {
            ...(cp.cancelUntilStatus != null
              ? { cancelUntilStatus: cp.cancelUntilStatus }
              : {}),
            ...(cp.cancelRefundMode != null
              ? { cancelRefundMode: cp.cancelRefundMode }
              : {}),
            ...(cp.autoRefundMaxMinor !== undefined
              ? { autoRefundMaxMinor: cp.autoRefundMaxMinor }
              : {}),
            ...(cp.returnsEnabled != null
              ? { returnsEnabled: cp.returnsEnabled }
              : {}),
            ...(cp.returnWindowDays != null
              ? { returnWindowDays: cp.returnWindowDays }
              : {}),
            ...(cp.returnShipBackDays != null
              ? { returnShipBackDays: cp.returnShipBackDays }
              : {}),
            ...(cp.reverseMode != null ? { reverseMode: cp.reverseMode } : {}),
            ...(cp.reversePickupFeeMinor != null
              ? { reversePickupFeeMinor: cp.reversePickupFeeMinor }
              : {}),
            ...(cp.freeReturnReasons != null
              ? { freeReturnReasonsJson: cp.freeReturnReasons }
              : {}),
            ...(cp.refundOriginalShippingOnFullReturn != null
              ? {
                  refundOriginalShippingOnFullReturn:
                    cp.refundOriginalShippingOnFullReturn,
                }
              : {}),
            ...(cp.refundDuties != null
              ? { refundDuties: cp.refundDuties }
              : {}),
            ...(cp.rvpQcEnabled != null
              ? { rvpQcEnabled: cp.rvpQcEnabled }
              : {}),
            ...(cp.exchangePreferred != null
              ? { exchangePreferred: cp.exchangePreferred }
              : {}),
            ...(cp.restockingFeeMinor != null
              ? { restockingFeeMinor: cp.restockingFeeMinor }
              : {}),
            ...(cp.serialReturnerWindowDays !== undefined
              ? { serialReturnerWindowDays: cp.serialReturnerWindowDays }
              : {}),
            ...(cp.serialReturnerFeeBumpMinor != null
              ? { serialReturnerFeeBumpMinor: cp.serialReturnerFeeBumpMinor }
              : {}),
          },
        });
      }

      return this.adminGet(market.id);
    });
  }

  async adminDelete(idOrHandle: string) {
    const existing = await this.adminGet(idOrHandle);
    if (existing.isPrimary) {
      throw new BadRequestException('Cannot delete the primary market');
    }
    await this.prisma.market.delete({ where: { id: existing.id } });
    return { ok: true };
  }

  async upsertProductPrice(
    marketIdOrHandle: string,
    productId: string,
    body: { amountMinor: number; compareAtMinor?: number | null },
  ) {
    const market = await this.adminGet(marketIdOrHandle);
    return this.prisma.productMarketPrice.upsert({
      where: {
        productId_marketId: { productId, marketId: market.id },
      },
      create: {
        productId,
        marketId: market.id,
        amountMinor: body.amountMinor,
        compareAtMinor: body.compareAtMinor ?? null,
      },
      update: {
        amountMinor: body.amountMinor,
        ...(body.compareAtMinor !== undefined
          ? { compareAtMinor: body.compareAtMinor }
          : {}),
      },
    });
  }

  async createShippingProfile(
    marketIdOrHandle: string,
    body: { name: string },
  ) {
    const market = await this.adminGet(marketIdOrHandle);
    return this.prisma.shippingProfile.create({
      data: { marketId: market.id, name: body.name.trim() },
      include: { zones: { include: { rates: true } } },
    });
  }

  async createShippingZone(
    profileId: string,
    body: { name: string; countryCodes: string[] },
  ) {
    return this.prisma.shippingZone.create({
      data: {
        profileId,
        name: body.name.trim(),
        countryCodes: body.countryCodes.map((c) => c.toUpperCase()),
      },
      include: { rates: true },
    });
  }

  async createShippingRate(
    zoneId: string,
    body: { name: string; type?: ShippingRateType; priceMinor: number },
  ) {
    return this.prisma.shippingRate.create({
      data: {
        zoneId,
        name: body.name.trim(),
        type: body.type ?? ShippingRateType.FLAT,
        priceMinor: body.priceMinor,
      },
    });
  }

  async updateShippingProfile(profileId: string, body: { name?: string }) {
    const profile = await this.prisma.shippingProfile.findUnique({
      where: { id: profileId },
    });
    if (!profile) throw new NotFoundException('Shipping profile not found');
    return this.prisma.shippingProfile.update({
      where: { id: profileId },
      data: {
        ...(body.name != null ? { name: body.name.trim() } : {}),
      },
      include: { zones: { include: { rates: true } } },
    });
  }

  async deleteShippingProfile(profileId: string) {
    const profile = await this.prisma.shippingProfile.findUnique({
      where: { id: profileId },
    });
    if (!profile) throw new NotFoundException('Shipping profile not found');
    await this.prisma.shippingProfile.delete({ where: { id: profileId } });
    return { ok: true };
  }

  async updateShippingZone(
    zoneId: string,
    body: { name?: string; countryCodes?: string[] },
  ) {
    const zone = await this.prisma.shippingZone.findUnique({
      where: { id: zoneId },
    });
    if (!zone) throw new NotFoundException('Shipping zone not found');
    const countryCodes = body.countryCodes
      ? normalizeCountryCodes(body.countryCodes)
      : undefined;
    return this.prisma.shippingZone.update({
      where: { id: zoneId },
      data: {
        ...(body.name != null ? { name: body.name.trim() } : {}),
        ...(countryCodes ? { countryCodes } : {}),
      },
      include: { rates: true },
    });
  }

  async deleteShippingZone(zoneId: string) {
    const zone = await this.prisma.shippingZone.findUnique({
      where: { id: zoneId },
    });
    if (!zone) throw new NotFoundException('Shipping zone not found');
    await this.prisma.shippingZone.delete({ where: { id: zoneId } });
    return { ok: true };
  }

  async updateShippingRate(
    rateId: string,
    body: { name?: string; type?: ShippingRateType; priceMinor?: number },
  ) {
    const rate = await this.prisma.shippingRate.findUnique({
      where: { id: rateId },
    });
    if (!rate) throw new NotFoundException('Shipping rate not found');
    return this.prisma.shippingRate.update({
      where: { id: rateId },
      data: {
        ...(body.name != null ? { name: body.name.trim() } : {}),
        ...(body.type != null ? { type: body.type } : {}),
        ...(body.priceMinor != null ? { priceMinor: body.priceMinor } : {}),
      },
    });
  }

  async deleteShippingRate(rateId: string) {
    const rate = await this.prisma.shippingRate.findUnique({
      where: { id: rateId },
    });
    if (!rate) throw new NotFoundException('Shipping rate not found');
    await this.prisma.shippingRate.delete({ where: { id: rateId } });
    return { ok: true };
  }
}
