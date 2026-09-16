"use client";

import { formatINR } from "@/lib/format";
import { useNavTaxonomy } from "@/lib/use-nav-taxonomy";
import { useMarketTaxCopy } from "@/lib/use-market-tax-copy";
import { OrderEyebrow, orderSurface } from "@/components/order-ui";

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
  items?: OrderPriceLine[];
};

export function OrderPriceDetails({
  order,
  className,
}: {
  order: OrderPriceFields;
  className?: string;
}) {
  const { flatShippingPaise } = useNavTaxonomy();
  const { payableFootnote } = useMarketTaxCopy();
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

  const showMrp = productDiscount > 0;
  const totalSavings =
    productDiscount + couponDiscount + (showDeliverySaving ? deliveryList : 0);
  const packCount = order.packCount ?? 0;
  const paidLabel =
    order.status && PAID.has(order.status) ? "Amount paid" : "Amount payable";

  return (
    <section className={className ?? `${orderSurface} px-4 py-4 sm:px-5 sm:py-5`}>
      <OrderEyebrow>Summary</OrderEyebrow>
      {totalSavings > 0 ? (
        <p className="mt-2 text-[12px] font-medium text-ink">
          You save {formatINR(totalSavings)} on this order
        </p>
      ) : null}
      <dl className="mt-4 space-y-2.5 text-[13px]">
        {showMrp ? (
          <div className="flex justify-between gap-4">
            <dt className="text-ink/50">Total MRP</dt>
            <dd className="tabular-nums text-ink/40 line-through">
              {formatINR(mrpTotal)}
            </dd>
          </div>
        ) : null}
        {productDiscount > 0 ? (
          <div className="flex justify-between gap-4">
            <dt className="text-ink/50">Product discount</dt>
            <dd className="tabular-nums text-ink">
              −{formatINR(productDiscount)}
            </dd>
          </div>
        ) : null}
        <div className="flex justify-between gap-4">
          <dt className="text-ink/50">{showMrp ? "Bag total" : "Subtotal"}</dt>
          <dd className="tabular-nums text-ink">{formatINR(subtotal)}</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-ink/50">
            Coupon discount
            {order.couponCode && couponDiscount > 0 ? (
              <span className="mt-0.5 block text-[10px] uppercase tracking-[0.12em] text-ink/45">
                {order.couponCode}
              </span>
            ) : null}
          </dt>
          <dd
            className={`tabular-nums ${couponDiscount ? "text-ink" : "text-ink/35"}`}
          >
            {couponDiscount ? `−${formatINR(couponDiscount)}` : "—"}
          </dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-ink/50">
            Delivery
            {packCount > 1 ? (
              <span className="mt-0.5 block text-[10px] text-ink/35">
                Across {packCount} packs
              </span>
            ) : null}
            {showDeliverySaving ? (
              <span className="mt-0.5 block text-[10px] text-ink/35 line-through">
                {formatINR(deliveryList)}
              </span>
            ) : null}
          </dt>
          <dd
            className={`tabular-nums ${shipping === 0 ? "font-medium text-ink" : "text-ink"}`}
          >
            {shipping === 0 ? "FREE" : formatINR(shipping)}
          </dd>
        </div>
        {showDeliverySaving ? (
          <div className="flex justify-between gap-4">
            <dt className="text-ink/50">Delivery saving</dt>
            <dd className="tabular-nums text-ink">
              −{formatINR(deliveryList)}
            </dd>
          </div>
        ) : null}
        <div className="flex justify-between gap-4 border-t border-ink/10 pt-3">
          <dt className="font-serif text-xl text-ink">{paidLabel}</dt>
          <dd className="font-serif text-xl tabular-nums text-ink">
            {formatINR(order.totalPaise / 100)}
          </dd>
        </div>
      </dl>
      {payableFootnote ? (
        <p className="mt-3 text-[11px] leading-relaxed text-ink/45">
          {payableFootnote}
        </p>
      ) : null}
    </section>
  );
}
