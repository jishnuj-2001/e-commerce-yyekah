import { CouponAppliesTo } from '@prisma/client';
import type { PrismaService } from '../../common/prisma/prisma.service';

/**
 * Allocate order-level coupon/discount onto a failed pack so refund ≈ amount paid
 * for those lines (not list price), plus that pack's shipping.
 * Scoped offers (collection / products) only reduce matching lines.
 */

export type PackRefundLine = {
  productName: string;
  size: string;
  quantity: number;
  unitPaise: number;
  lineGrossPaise: number;
  discountSharePaise: number;
  lineNetPaise: number;
};

export type PackRefundBreakup = {
  packLabel: string;
  couponCode: string | null;
  merchandiseGrossPaise: number;
  discountSharePaise: number;
  merchandiseNetPaise: number;
  shippingPaise: number;
  totalPaise: number;
  lines: PackRefundLine[];
};

export function allocatePackRefund(params: {
  packLabel: string;
  couponCode?: string | null;
  orderDiscountPaise: number;
  /** All order merchandise (unit × qty). */
  orderMerchandisePaise: number;
  shippingPaise: number;
  lines: {
    productName: string;
    size: string;
    quantity: number;
    unitPaise: number;
    productId?: string | null;
  }[];
  /** Full order lines — needed to allocate a scoped (collection/product) offer. */
  orderLines?: {
    productId?: string | null;
    unitPaise: number;
    quantity: number;
  }[];
  /**
   * Product IDs the offer actually discounted.
   * null/undefined = cart-wide (ALL / CUSTOMERS / unknown coupon).
   * [] = scoped offer that matched nothing on this order.
   */
  qualifyingProductIds?: string[] | null;
}): PackRefundBreakup {
  const merchandiseGrossPaise = params.lines.reduce(
    (s, l) => s + l.unitPaise * l.quantity,
    0,
  );
  const discountTotal = Math.max(0, params.orderDiscountPaise);
  const scoped = params.qualifyingProductIds != null;
  const qualify = new Set(params.qualifyingProductIds ?? []);
  const lineQualifies = (productId?: string | null) =>
    !scoped || (Boolean(productId) && qualify.has(productId!));

  const orderMerchBase = scoped
    ? (params.orderLines ?? []).reduce(
        (s, l) =>
          lineQualifies(l.productId) ? s + l.unitPaise * l.quantity : s,
        0,
      )
    : Math.max(0, params.orderMerchandisePaise);
  const packQualifyingGross = scoped
    ? params.lines.reduce(
        (s, l) =>
          lineQualifies(l.productId) ? s + l.unitPaise * l.quantity : s,
        0,
      )
    : merchandiseGrossPaise;

  const share =
    orderMerchBase > 0 && packQualifyingGross > 0
      ? packQualifyingGross / orderMerchBase
      : 0;
  let discountSharePaise = Math.min(
    packQualifyingGross,
    Math.round(discountTotal * share),
  );

  const discountPool = scoped ? packQualifyingGross : merchandiseGrossPaise;
  const lines: PackRefundLine[] = [];
  let allocatedDiscount = 0;
  const qualifyingIdx = params.lines
    .map((l, i) => (lineQualifies(l.productId) ? i : -1))
    .filter((i) => i >= 0);
  const lastQualifying = qualifyingIdx[qualifyingIdx.length - 1];
  params.lines.forEach((l, idx) => {
    const lineGrossPaise = l.unitPaise * l.quantity;
    let lineDiscount = 0;
    const canTakeDiscount = lineQualifies(l.productId);
    if (
      canTakeDiscount &&
      discountSharePaise > 0 &&
      discountPool > 0
    ) {
      if (idx === lastQualifying) {
        lineDiscount = discountSharePaise - allocatedDiscount;
      } else {
        lineDiscount = Math.round(
          discountSharePaise * (lineGrossPaise / discountPool),
        );
        allocatedDiscount += lineDiscount;
      }
    }
    lineDiscount = Math.min(lineGrossPaise, Math.max(0, lineDiscount));
    lines.push({
      productName: l.productName,
      size: l.size,
      quantity: l.quantity,
      unitPaise: l.unitPaise,
      lineGrossPaise,
      discountSharePaise: lineDiscount,
      lineNetPaise: lineGrossPaise - lineDiscount,
    });
  });
  discountSharePaise = lines.reduce((s, l) => s + l.discountSharePaise, 0);

  const merchandiseNetPaise = merchandiseGrossPaise - discountSharePaise;
  const shippingPaise = Math.max(0, params.shippingPaise);
  return {
    packLabel: params.packLabel,
    couponCode: params.couponCode ?? null,
    merchandiseGrossPaise,
    discountSharePaise,
    merchandiseNetPaise,
    shippingPaise,
    totalPaise: merchandiseNetPaise + shippingPaise,
    lines,
  };
}

export function formatRefundBreakupText(b: PackRefundBreakup): string {
  const inr = (p: number) =>
    `₹${(p / 100).toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  const parts = [
    `Items ${inr(b.merchandiseGrossPaise)}`,
    b.discountSharePaise > 0
      ? `coupon −${inr(b.discountSharePaise)}${b.couponCode ? ` (${b.couponCode})` : ''}`
      : null,
    b.shippingPaise > 0 ? `delivery ${inr(b.shippingPaise)}` : null,
    `= ${inr(b.totalPaise)}`,
  ].filter(Boolean);
  return parts.join(' · ');
}

/**
 * Coupon-aware return refund. Shipping refunded only when returning every unit
 * on the order (full return); otherwise merchandise net only.
 */
export function allocateReturnRefundNamed(params: {
  couponCode?: string | null;
  orderDiscountPaise: number;
  orderMerchandisePaise: number;
  orderShippingPaise: number;
  orderItems: {
    id: string;
    quantity: number;
    unitPaise: number;
    productName: string;
    size: string;
    productId?: string | null;
  }[];
  returnLines: { orderItemId: string; quantity: number }[];
  qualifyingProductIds?: string[] | null;
  /**
   * Units that actually arrived (exclude EXCEPTION / CANCELLED pack lines).
   * Shipping refunds when all of these are in the return.
   */
  arrivedOrderItems?: { id: string; quantity: number }[];
}): PackRefundBreakup {
  const byId = new Map(params.orderItems.map((l) => [l.id, l]));
  const lines = params.returnLines
    .map((r) => {
      const item = byId.get(r.orderItemId);
      if (!item) return null;
      return {
        productName: item.productName,
        size: item.size,
        quantity: r.quantity,
        unitPaise: item.unitPaise,
        productId: item.productId,
      };
    })
    .filter((x): x is NonNullable<typeof x> => !!x);

  const arrivedBasis =
    params.arrivedOrderItems && params.arrivedOrderItems.length > 0
      ? params.arrivedOrderItems
      : params.orderItems;
  const returningAll =
    arrivedBasis.length > 0 &&
    arrivedBasis.every((ol) => {
      const ret = params.returnLines.find((r) => r.orderItemId === ol.id);
      return !!ret && ret.quantity >= ol.quantity;
    });

  return allocatePackRefund({
    packLabel: returningAll ? 'Full return' : 'Partial return',
    couponCode: params.couponCode,
    orderDiscountPaise: params.orderDiscountPaise,
    orderMerchandisePaise: params.orderMerchandisePaise,
    shippingPaise: returningAll ? Math.max(0, params.orderShippingPaise) : 0,
    lines,
    orderLines: params.orderItems,
    qualifyingProductIds: params.qualifyingProductIds,
  });
}

/** null = cart-wide offer (or no coupon). Array = only these products got the %. */
export async function loadQualifyingProductIdsForRefund(
  prisma: PrismaService,
  couponCode: string | null | undefined,
  cartProductIds: string[],
): Promise<string[] | null> {
  const code = couponCode?.trim().toUpperCase();
  if (!code || cartProductIds.length === 0) return null;
  const coupon = await prisma.coupon.findUnique({ where: { code } });
  if (!coupon) return null;
  if (
    coupon.appliesTo !== CouponAppliesTo.PRODUCTS &&
    coupon.appliesTo !== CouponAppliesTo.COLLECTION
  ) {
    return null;
  }
  const ids = [...new Set(cartProductIds.filter(Boolean))];
  if (coupon.appliesTo === CouponAppliesTo.PRODUCTS) {
    return ids.filter((id) => coupon.targetIds.includes(id));
  }
  if (!coupon.targetIds.length) return [];
  const hits = await prisma.collectionProduct.findMany({
    where: {
      collectionId: { in: coupon.targetIds },
      productId: { in: ids },
    },
    select: { productId: true },
  });
  return [...new Set(hits.map((h) => h.productId))];
}
