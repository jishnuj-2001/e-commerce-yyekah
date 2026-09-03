import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { MarketDeliveryService } from '../markets/market-delivery.service';
import { DelhiveryApiService } from './delhivery-api.service';
import { estimateDeliveryDays } from './eta.util';

export type PlanLineInput = {
  /** Client cart key — productId+size or temporary id */
  key: string;
  variantId: string;
  productId: string;
  productName: string;
  imageUrl?: string | null;
  size: string;
  quantity: number;
  unitPaise: number;
};

export type UnavailableReason =
  | 'OOS'
  | 'UNSERVICEABLE'
  | 'NO_ELIGIBLE_WAREHOUSE'
  | 'QTY_EXCEEDS_ATP'
  | 'INVALID_PIN';

export type PlanUnavailableLine = {
  key: string;
  variantId: string;
  productId: string;
  productName: string;
  imageUrl?: string | null;
  size: string;
  quantity: number;
  code: UnavailableReason;
  message: string;
  /** Remaining ATP when code is OOS / QTY_EXCEEDS_ATP. */
  available?: number;
};

export type PlanPackLine = {
  key: string;
  variantId: string;
  productId: string;
  productName: string;
  imageUrl?: string | null;
  size: string;
  quantity: number;
  unitPaise: number;
};

export type PlanPack = {
  sequence: number;
  label: string;
  warehouseId: string;
  warehouseCode: string;
  warehouseName: string;
  warehouseCity: string;
  fromPin: string;
  estimatedDays: number;
  shippingListPaise: number;
  shippingPaise: number;
  weightG: number;
  lines: PlanPackLine[];
};

export type FulfillmentPlanResult = {
  destPin: string;
  canCheckout: boolean;
  packs: PlanPack[];
  unavailable: PlanUnavailableLine[];
  subtotalPaise: number;
  discountPaise: number;
  afterDiscountPaise: number;
  shippingListPaise: number;
  shippingPaise: number;
  shippingDiscountPaise: number;
  totalPaise: number;
  freeShipping: boolean;
  packCount: number;
  message: string | null;
};

@Injectable()
export class AllocationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly delhiveryApi: DelhiveryApiService,
    private readonly marketDelivery: MarketDeliveryService,
  ) {}

  private packLabel(seq: number) {
    // Pack A, Pack B, …
    return `Pack ${String.fromCharCode(64 + seq)}`;
  }

  private suggestedWeightG(qty: number) {
    return Math.max(250, qty * 250);
  }

  async buildPlan(params: {
    lines: PlanLineInput[];
    destPin: string;
    discountPaise?: number;
    marketId?: string;
    tx?: Prisma.TransactionClient;
  }): Promise<FulfillmentPlanResult> {
    const db = params.tx ?? this.prisma;
    const destPin = (params.destPin || '').replace(/\D/g, '').slice(0, 6);
    const delivery = await this.marketDelivery.resolve({
      marketId: params.marketId,
    });
    const discountPaise = Math.max(0, params.discountPaise ?? 0);
    const subtotalPaise = params.lines.reduce(
      (s, l) => s + l.unitPaise * l.quantity,
      0,
    );
    const afterDiscountPaise = Math.max(0, subtotalPaise - discountPaise);

    if (destPin.length !== 6) {
      return {
        destPin,
        canCheckout: false,
        packs: [],
        unavailable: params.lines.map((l) => ({
          key: l.key,
          variantId: l.variantId,
          productId: l.productId,
          productName: l.productName,
          imageUrl: l.imageUrl,
          size: l.size,
          quantity: l.quantity,
          code: 'INVALID_PIN',
          message: 'Enter a valid 6-digit delivery PIN',
        })),
        subtotalPaise,
        discountPaise,
        afterDiscountPaise,
        shippingListPaise: 0,
        shippingPaise: 0,
        shippingDiscountPaise: 0,
        totalPaise: afterDiscountPaise,
        freeShipping: false,
        packCount: 0,
        message: 'Delivery PIN required to plan shipments',
      };
    }

    const warehouses = await db.warehouse.findMany({
      where: { isActive: true },
      orderBy: [{ isPrimary: 'desc' }, { code: 'asc' }],
    });

    type Eligible = {
      warehouseId: string;
      days: number;
      isPrimary: boolean;
    };

    const unavailable: PlanUnavailableLine[] = [];
    const assignable: {
      line: PlanLineInput;
      eligible: Eligible[];
    }[] = [];

    // Dest serviceability once (Delhivery filter_codes is dest PIN only).
    let destServiceable: boolean | undefined;
    const liveDelhivery = this.delhiveryApi.usesLiveDelhivery();

    for (const line of params.lines) {
      if (!line.variantId || line.quantity < 1) {
        unavailable.push({
          key: line.key,
          variantId: line.variantId,
          productId: line.productId,
          productName: line.productName,
          imageUrl: line.imageUrl,
          size: line.size,
          quantity: line.quantity,
          code: 'OOS',
          message: 'Item unavailable',
        });
        continue;
      }

      const eligible: Eligible[] = [];
      let bestPartialQty = 0;
      let hadStockButUnserviceable = false;
      let hadStockButMissingLocationKey = false;

      for (const wh of warehouses) {
        if (liveDelhivery && !wh.shiprocketPickupName?.trim()) {
          const levelSkip = await db.stockLevel.findUnique({
            where: {
              warehouseId_variantId: {
                warehouseId: wh.id,
                variantId: line.variantId,
              },
            },
          });
          const availSkip = levelSkip
            ? Math.max(0, levelSkip.onHand - levelSkip.reserved)
            : 0;
          if (availSkip >= line.quantity) {
            hadStockButMissingLocationKey = true;
          }
          continue;
        }

        const level = await db.stockLevel.findUnique({
          where: {
            warehouseId_variantId: {
              warehouseId: wh.id,
              variantId: line.variantId,
            },
          },
        });
        const available = level
          ? Math.max(0, level.onHand - level.reserved)
          : 0;
        if (available > 0) {
          bestPartialQty = Math.max(bestPartialQty, available);
        }
        if (available < line.quantity) continue;

        if (destServiceable === undefined) {
          if (!liveDelhivery) {
            destServiceable = true;
          } else {
            const lane = await this.delhiveryApi.isLaneServiceable({
              toPin: destPin,
            });
            destServiceable = lane.serviceable;
          }
        }
        if (!destServiceable) {
          hadStockButUnserviceable = true;
          continue;
        }

        // Origin = this warehouse's pin for ETA (and quote o_pin elsewhere).
        eligible.push({
          warehouseId: wh.id,
          days: estimateDeliveryDays(wh.pincode, destPin),
          isPrimary: wh.isPrimary,
        });
      }

      if (!eligible.length) {
        let code: UnavailableReason = 'NO_ELIGIBLE_WAREHOUSE';
        let message =
          'No warehouse can ship this item to your PIN with available stock';
        let available: number | undefined;
        if (bestPartialQty <= 0 && !hadStockButMissingLocationKey) {
          code = 'OOS';
          available = 0;
          message = 'Sold out';
        } else if (bestPartialQty < line.quantity && bestPartialQty > 0) {
          code = 'QTY_EXCEEDS_ATP';
          available = bestPartialQty;
          message =
            bestPartialQty === 1
              ? `Only 1 left — bag has ${line.quantity}`
              : `Only ${bestPartialQty} left — bag has ${line.quantity}`;
        } else if (hadStockButUnserviceable) {
          code = 'UNSERVICEABLE';
          message = `In stock but not deliverable to PIN ${destPin}`;
        } else if (hadStockButMissingLocationKey) {
          code = 'NO_ELIGIBLE_WAREHOUSE';
          message =
            'Warehouse stock exists but Delhivery location key is not configured';
        }
        unavailable.push({
          key: line.key,
          variantId: line.variantId,
          productId: line.productId,
          productName: line.productName,
          imageUrl: line.imageUrl,
          size: line.size,
          quantity: line.quantity,
          code,
          message,
          ...(available !== undefined ? { available } : {}),
        });
        continue;
      }

      assignable.push({ line, eligible });
    }

    // Minimize packs (greedy set cover)
    const remaining = [...assignable];
    const packsRaw: { warehouseId: string; lines: PlanLineInput[] }[] = [];

    while (remaining.length) {
      // Prefer a WH that covers all remaining
      const allWhIds = new Set(
        remaining.flatMap((r) => r.eligible.map((e) => e.warehouseId)),
      );
      let bestWh: string | null = null;
      let bestScore = -1;
      let bestDays = Infinity;
      let bestPrimary = false;

      for (const whId of allWhIds) {
        const covered = remaining.filter((r) =>
          r.eligible.some((e) => e.warehouseId === whId),
        );
        if (!covered.length) continue;
        const days = Math.min(
          ...covered
            .map(
              (r) =>
                r.eligible.find((e) => e.warehouseId === whId)?.days ?? 99,
            ),
        );
        const isPrimary =
          covered[0]?.eligible.find((e) => e.warehouseId === whId)
            ?.isPrimary ?? false;
        const score = covered.length;
        if (
          score > bestScore ||
          (score === bestScore && days < bestDays) ||
          (score === bestScore &&
            days === bestDays &&
            isPrimary &&
            !bestPrimary)
        ) {
          bestScore = score;
          bestWh = whId;
          bestDays = days;
          bestPrimary = isPrimary;
        }
      }

      if (!bestWh) break;

      const taken: PlanLineInput[] = [];
      for (let i = remaining.length - 1; i >= 0; i--) {
        if (remaining[i].eligible.some((e) => e.warehouseId === bestWh)) {
          taken.push(remaining[i].line);
          remaining.splice(i, 1);
        }
      }
      packsRaw.push({ warehouseId: bestWh, lines: taken.reverse() });
    }

    // If somehow leftover assignable failed to place
    for (const left of remaining) {
      unavailable.push({
        key: left.line.key,
        variantId: left.line.variantId,
        productId: left.line.productId,
        productName: left.line.productName,
        imageUrl: left.line.imageUrl,
        size: left.line.size,
        quantity: left.line.quantity,
        code: 'NO_ELIGIBLE_WAREHOUSE',
        message: 'Could not allocate to a delivery pack',
      });
    }

    const whById = new Map(warehouses.map((w) => [w.id, w]));
    const freeShippingMinMinor = delivery.freeShippingMinMinor;
    const flatShippingMinor = delivery.flatShippingMinor;
    const freeShipping = this.marketDelivery.qualifiesForFreeShipping(
      afterDiscountPaise,
      freeShippingMinMinor,
    );
    const packs: PlanPack[] = [];

    for (let i = 0; i < packsRaw.length; i++) {
      const raw = packsRaw[i];
      const wh = whById.get(raw.warehouseId);
      if (!wh) continue;
      const qty = raw.lines.reduce((n, l) => n + l.quantity, 0);
      const weightG = this.suggestedWeightG(qty);
      const days = estimateDeliveryDays(wh.pincode, destPin);
      const quote = await this.delhiveryApi.quote({
        toPin: destPin,
        // Staging: quote() forces DELHIVERY_ORIGIN_PIN / primary — ignore per-WH pin.
        fromPin: wh.pincode,
        afterDiscountPaise: freeShipping
          ? (freeShippingMinMinor ?? 0)
          : 0,
        weightG,
        flatShippingPaise: flatShippingMinor,
        freeShippingMinPaise: freeShippingMinMinor ?? 0,
      });
      // When order qualifies for free shipping, zero all pack charges
      const listPaise =
        quote.listPaise ?? flatShippingMinor;
      const shippingPaise = freeShipping ? 0 : listPaise;

      packs.push({
        sequence: i + 1,
        label: this.packLabel(i + 1),
        warehouseId: wh.id,
        warehouseCode: wh.code,
        warehouseName: wh.name,
        warehouseCity: wh.city,
        fromPin: quote.fromPin || wh.pincode,
        estimatedDays: days,
        shippingListPaise: listPaise,
        shippingPaise,
        weightG,
        lines: raw.lines.map((l) => ({
          key: l.key,
          variantId: l.variantId,
          productId: l.productId,
          productName: l.productName,
          imageUrl: l.imageUrl,
          size: l.size,
          quantity: l.quantity,
          unitPaise: l.unitPaise,
        })),
      });
    }

    const shippingListPaise = packs.reduce(
      (s, p) => s + p.shippingListPaise,
      0,
    );
    const shippingPaise = packs.reduce((s, p) => s + p.shippingPaise, 0);
    const shippingDiscountPaise = Math.max(
      0,
      shippingListPaise - shippingPaise,
    );
    const canCheckout =
      packs.length > 0 &&
      unavailable.length === 0 &&
      params.lines.length > 0;

    let message: string | null = null;
    if (!canCheckout && unavailable.length) {
      const codes = new Set(unavailable.map((u) => u.code));
      const stockOnly = [...codes].every(
        (c) => c === 'OOS' || c === 'QTY_EXCEEDS_ATP',
      );
      const pinOnly = [...codes].every((c) => c === 'UNSERVICEABLE');
      if (stockOnly) {
        if (unavailable.length === 1) {
          const u = unavailable[0];
          message =
            u.code === 'OOS'
              ? `${u.productName} (size ${u.size}) sold out`
              : `${u.productName} (size ${u.size}): ${u.message}`;
        } else {
          message = `${unavailable.length} items sold out or low on stock — adjust your bag`;
        }
      } else if (pinOnly) {
        message = `${unavailable.length} item(s) cannot reach this PIN — change address or remove`;
      } else {
        message = `${unavailable.length} item(s) cannot be fulfilled — adjust your bag`;
      }
    } else if (packs.length > 1) {
      message = `Ships in ${packs.length} packages from different warehouses`;
    }

    return {
      destPin,
      canCheckout,
      packs,
      unavailable,
      subtotalPaise,
      discountPaise,
      afterDiscountPaise,
      shippingListPaise,
      shippingPaise,
      shippingDiscountPaise,
      totalPaise: afterDiscountPaise + shippingPaise,
      freeShipping,
      packCount: packs.length,
      message,
    };
  }
}
