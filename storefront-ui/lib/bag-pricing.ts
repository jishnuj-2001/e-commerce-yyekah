import type { CartItem } from "@/types";

export type BagPricing = {
  mrpTotal: number;
  subtotal: number;
  productDiscount: number;
  couponDiscount: number;
  afterCoupon: number;
  shipping: number;
  flatShippingFee: number;
  deliverySaving: number;
  total: number;
  totalSavings: number;
};

export function computeBagPricing(
  items: CartItem[],
  couponDiscount: number,
  shipping: number,
  flatShipFee = 0,
): BagPricing {
  const subtotal = items.reduce(
    (sum, item) => sum + item.product.price * item.quantity,
    0,
  );
  const mrpTotal = items.reduce(
    (sum, item) =>
      sum +
      (item.product.compareAtPrice ?? item.product.price) * item.quantity,
    0,
  );
  const productDiscount = Math.max(0, mrpTotal - subtotal);
  const couponDiscountClamped = Math.max(0, couponDiscount);
  const afterCoupon = Math.max(0, subtotal - couponDiscountClamped);
  const deliverySaving = shipping === 0 && flatShipFee > 0 ? flatShipFee : 0;
  const total = afterCoupon + shipping;
  const totalSavings = productDiscount + couponDiscountClamped + deliverySaving;

  return {
    mrpTotal,
    subtotal,
    productDiscount,
    couponDiscount: couponDiscountClamped,
    afterCoupon,
    shipping,
    flatShippingFee: flatShipFee,
    deliverySaving,
    total,
    totalSavings,
  };
}
