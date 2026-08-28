/**
 * Allocate order-level coupon/discount onto a failed pack so refund ≈ amount paid
 * for those lines (not list price), plus that pack's shipping.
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
  }[];
}): PackRefundBreakup {
  const merchandiseGrossPaise = params.lines.reduce(
    (s, l) => s + l.unitPaise * l.quantity,
    0,
  );
  const orderMerch = Math.max(0, params.orderMerchandisePaise);
  const discountTotal = Math.max(0, params.orderDiscountPaise);
  const share =
    orderMerch > 0 && merchandiseGrossPaise > 0
      ? merchandiseGrossPaise / orderMerch
      : 0;
  let discountSharePaise = Math.min(
    merchandiseGrossPaise,
    Math.round(discountTotal * share),
  );

  // Distribute discount across lines by gross share (stable, sums to discountShare).
  const lines: PackRefundLine[] = [];
  let allocatedDiscount = 0;
  params.lines.forEach((l, idx) => {
    const lineGrossPaise = l.unitPaise * l.quantity;
    let lineDiscount = 0;
    if (discountSharePaise > 0 && merchandiseGrossPaise > 0) {
      if (idx === params.lines.length - 1) {
        lineDiscount = discountSharePaise - allocatedDiscount;
      } else {
        lineDiscount = Math.round(
          discountSharePaise * (lineGrossPaise / merchandiseGrossPaise),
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
  }[];
  returnLines: { orderItemId: string; quantity: number }[];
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
      };
    })
    .filter((x): x is NonNullable<typeof x> => !!x);

  const returningAll = params.orderItems.every((ol) => {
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
  });
}
