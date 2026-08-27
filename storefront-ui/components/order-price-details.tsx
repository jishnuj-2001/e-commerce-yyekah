"use client";

import { formatINR } from "@/lib/format";
import { useNavTaxonomy } from "@/lib/use-nav-taxonomy";

const PAID = new Set([
  "PAID",
  "CONFIRMED",
  "PACKED",
  "SHIPPED",
  "PARTIALLY_SHIPPED",
  "DELIVERED",
]);

export type OrderPriceLine = {
  quantity: number;
  unitPaise: number;
  compareAtPaise?: number | null;
};

export type OrderPriceFields = {
  status?: string;
  totalPaise: number;
  subtotalPaise?: number;
  shippingPaise?: number;
  shippingListPaise?: number;
  shippingDiscountPaise?: number;
  discountPaise?: number;
  couponCode?: string | null;
  packCount?: number;
  /** When set, Total MRP / product discount match bag breakup. */
  items?: OrderPriceLine[];
};

/** Cart / confirmation style price breakup for placed orders. */
export function OrderPriceDetails({
  order,
  className = "border border-line bg-white px-4 py-4 text-sm sm:px-5",
}: {
  order: OrderPriceFields;
  className?: string;
}) {
  const { flatShippingPaise } = useNavTaxonomy();
  const subtotal = (order.subtotalPaise ?? order.totalPaise) / 100;
  const couponDiscount = (order.discountPaise ?? 0) / 100;
  const shipping = (order.shippingPaise ?? 0) / 100;
  const listShip =
    (order.shippingListPaise ??
      (order.shippingDiscountPaise != null
        ? (order.shippingPaise ?? 0) + order.shippingDiscountPaise
        : flatShippingPaise)) / 100;
  const flatShip = flatShippingPaise / 100;
  const deliveryList = listShip > 0 ? listShip : flatShip;
  const showDeliverySaving = shipping === 0 && deliveryList > 0;

  let mrpTotal = subtotal;
  let productDiscount = 0;
  if (order.items?.length) {
    mrpTotal =
      order.items.reduce((sum, line) => {
        const unit = line.unitPaise;
        const mrp = Math.max(line.compareAtPaise ?? unit, unit);
        return sum + mrp * line.quantity;
      }, 0) / 100;
    productDiscount = Math.max(0, mrpTotal - subtotal);
  }

  // Same as bag: MRP + product discount only when merchandise is below list
  const showMrp = productDiscount > 0;
  const totalSavings =
    productDiscount + couponDiscount + (showDeliverySaving ? deliveryList : 0);
  const packCount = order.packCount ?? 0;
  const paidLabel =
    order.status && PAID.has(order.status) ? "Amount paid" : "Amount payable";

  return (
    <section className={className}>
      <p className="text-[10px] uppercase tracking-[0.16em] text-muted">
        Price details
      </p>
      {totalSavings > 0 ? (
        <p className="mt-2 border border-sage/25 bg-sage/5 px-3 py-2 text-xs font-medium text-sage">
          You save {formatINR(totalSavings)} on this order
        </p>
      ) : null}
      <dl className="mt-3 space-y-2">
        {showMrp ? (
          <div className="flex justify-between gap-4">
            <dt className="text-muted">Total MRP</dt>
            <dd className="tabular-nums text-muted line-through">
              {formatINR(mrpTotal)}
            </dd>
          </div>
        ) : null}
        {productDiscount > 0 ? (
          <div className="flex justify-between gap-4">
            <dt className="text-muted">Product discount</dt>
            <dd className="tabular-nums text-sage">
              −{formatINR(productDiscount)}
            </dd>
          </div>
        ) : null}
        <div className="flex justify-between gap-4">
          <dt className="text-muted">{showMrp ? "Bag total" : "Subtotal"}</dt>
          <dd className="tabular-nums">{formatINR(subtotal)}</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-muted">
            Coupon discount
            {order.couponCode && couponDiscount > 0 ? (
              <span className="mt-0.5 block text-[10px] uppercase tracking-[0.12em] text-sage">
                {order.couponCode}
              </span>
            ) : null}
          </dt>
          <dd
            className={`tabular-nums ${couponDiscount ? "text-sage" : "text-muted"}`}
          >
            {couponDiscount ? `−${formatINR(couponDiscount)}` : "—"}
          </dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-muted">
            Delivery
            {packCount > 1 ? (
              <span className="mt-0.5 block text-[10px] text-muted">
                Across {packCount} packs
              </span>
            ) : null}
            {showDeliverySaving ? (
              <span className="mt-0.5 block text-[10px] text-muted line-through">
                {formatINR(deliveryList)}
              </span>
            ) : null}
          </dt>
          <dd
            className={`tabular-nums ${shipping === 0 ? "font-medium text-sage" : ""}`}
          >
            {shipping === 0 ? "FREE" : formatINR(shipping)}
          </dd>
        </div>
        {showDeliverySaving ? (
          <div className="flex justify-between gap-4">
            <dt className="text-muted">Delivery saving</dt>
            <dd className="tabular-nums text-sage">
              −{formatINR(deliveryList)}
            </dd>
          </div>
        ) : null}
        <div className="flex justify-between gap-4 border-t border-cream-dark pt-3">
          <dt className="font-serif text-xl text-ink">{paidLabel}</dt>
          <dd className="font-serif text-xl tabular-nums text-terracotta">
            {formatINR(order.totalPaise / 100)}
          </dd>
        </div>
      </dl>
      <p className="mt-2 text-[11px] text-muted">Inclusive of all taxes</p>
    </section>
  );
}
