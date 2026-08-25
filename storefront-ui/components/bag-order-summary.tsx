"use client";

import Image from "next/image";
import Link from "next/link";
import type { CartItem } from "@/types";
import { formatINR } from "@/lib/format";
import { computeBagPricing } from "@/lib/bag-pricing";
import {
  getDeliveryEstimate,
  type DeliveryEstimate,
} from "@/lib/delivery-estimate";
import CouponPanel from "@/components/coupon-panel";
import CheckoutTrustStrip from "@/components/checkout-trust-strip";

export type DeliverySummary = {
  fullName: string;
  city: string;
  pincode: string;
  phone?: string;
};

type Props = {
  title?: string;
  itemCount?: number;
  items?: CartItem[];
  showLineItems?: boolean;
  subtotal: number;
  discount: number;
  discountLabel: string | null;
  appliedCode: string | null;
  autoApplied: boolean;
  discountPaise: number;
  shipping: number;
  total: number;
  freeShipAt?: number;
  afterDiscount?: number;
  flatShipFee?: number;
  deliveryPincode?: string | null;
  deliverySummary?: DeliverySummary | null;
  orderEmail?: string | null;
  returnWindowDays?: number;
  couponInput?: string;
  onCouponInputChange?: (v: string) => void;
  onApplyCoupon?: (code: string) => void | Promise<void>;
  onRemoveCoupon?: () => void;
  couponPending?: boolean;
  couponError?: string | null;
  compactCouponWhenApplied?: boolean;
  editBagHref?: string;
  footer?: React.ReactNode;
  showTrustStrip?: boolean;
  paymentMethods?: string[];
  /** bag = offers + full editor; checkout = compact recap + totals only */
  mode?: "bag" | "checkout";
};

function FreeShipBar({
  freeShipAt,
  afterDiscount,
}: {
  freeShipAt: number;
  afterDiscount: number;
}) {
  const toFreeShip = Math.max(0, freeShipAt - afterDiscount);
  const progress = Math.min(
    100,
    Math.round((afterDiscount / freeShipAt) * 100),
  );
  if (toFreeShip <= 0) {
    return (
      <p className="text-xs text-sage">Free delivery on this order</p>
    );
  }
  return (
    <div className="border border-cream-dark bg-cream-muted/40 px-3 py-2.5">
      <p className="text-xs text-ink/80">
        Add{" "}
        <span className="font-medium text-terracotta">
          {formatINR(toFreeShip)}
        </span>{" "}
        for free delivery
      </p>
      <div className="mt-2 h-1 w-full bg-cream-dark">
        <div
          className="h-full bg-sage transition-all duration-500"
          style={{ width: `${progress}%` }}
        />
      </div>
    </div>
  );
}

function DeliveryEstimateBlock({
  pincode,
  estimate,
}: {
  pincode: string;
  estimate: DeliveryEstimate;
}) {
  return (
    <div className="border border-line bg-cream-muted/30 px-3 py-2.5 text-xs">
      <p className="text-[10px] uppercase tracking-[0.14em] text-muted">
        Estimated delivery · {pincode}
      </p>
      <p className="mt-1 font-medium text-ink">{estimate.deliveryLabel}</p>
      <p className="mt-0.5 text-muted">{estimate.dispatchLabel}</p>
    </div>
  );
}

function CheckoutPreview({
  delivery,
  email,
}: {
  delivery?: DeliverySummary | null;
  email?: string | null;
}) {
  if (!delivery && !email) return null;
  return (
    <div className="space-y-2.5 border-b border-cream-dark px-5 py-4 text-xs">
      {delivery ? (
        <div>
          <p className="text-[10px] uppercase tracking-[0.14em] text-muted">
            Deliver to
          </p>
          <p className="mt-1 font-medium text-ink">{delivery.fullName}</p>
          <p className="mt-0.5 text-muted">
            {delivery.city} · PIN {delivery.pincode}
            {delivery.phone ? ` · ${delivery.phone}` : ""}
          </p>
        </div>
      ) : null}
      {email ? (
        <div>
          <p className="text-[10px] uppercase tracking-[0.14em] text-muted">
            Order updates
          </p>
          <p className="mt-1 text-ink">{email}</p>
        </div>
      ) : null}
    </div>
  );
}

function PriceBreakup({
  pricing,
  appliedCode,
  autoApplied,
  payableLabel,
}: {
  pricing: ReturnType<typeof computeBagPricing>;
  appliedCode: string | null;
  autoApplied: boolean;
  payableLabel: string;
}) {
  const { mrpTotal, subtotal, productDiscount, couponDiscount, shipping, flatShippingFee, deliverySaving, total, totalSavings } =
    pricing;
  const showMrp = productDiscount > 0;

  return (
    <div className="px-5 py-4">
      <p className="text-[10px] uppercase tracking-[0.16em] text-muted">
        Price details
      </p>
      {totalSavings > 0 ? (
        <p className="mt-2 border border-sage/25 bg-sage/5 px-3 py-2 text-xs font-medium text-sage">
          You save {formatINR(totalSavings)} on this order
        </p>
      ) : null}
      <dl className="mt-3 space-y-2 text-sm">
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
          <dt className="text-muted">
            {showMrp ? "Bag total" : "Subtotal"}
          </dt>
          <dd className="tabular-nums">{formatINR(subtotal)}</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-muted">
            Coupon discount
            {appliedCode && couponDiscount > 0 ? (
              <span className="mt-0.5 block text-[10px] uppercase tracking-[0.12em] text-sage">
                {autoApplied ? "Auto · " : ""}
                {appliedCode}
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
            {flatShippingFee > 0 && shipping === 0 ? (
              <span className="mt-0.5 block text-[10px] text-muted line-through">
                {formatINR(flatShippingFee)}
              </span>
            ) : null}
          </dt>
          <dd
            className={`tabular-nums ${shipping === 0 ? "font-medium text-sage" : ""}`}
          >
            {shipping === 0 ? "FREE" : formatINR(shipping)}
          </dd>
        </div>
        {deliverySaving > 0 ? (
          <div className="flex justify-between gap-4">
            <dt className="text-muted">Delivery saving</dt>
            <dd className="tabular-nums text-sage">
              −{formatINR(deliverySaving)}
            </dd>
          </div>
        ) : null}
        <div className="flex justify-between gap-4 border-t border-cream-dark pt-3">
          <dt className="font-serif text-xl text-ink">{payableLabel}</dt>
          <dd className="font-serif text-xl tabular-nums text-terracotta">
            {formatINR(total)}
          </dd>
        </div>
      </dl>
      <p className="mt-2 text-[11px] text-muted">Inclusive of all taxes</p>
    </div>
  );
}

export default function BagOrderSummary({
  title = "Order summary",
  itemCount,
  items = [],
  showLineItems = false,
  subtotal,
  discount,
  discountLabel,
  appliedCode,
  autoApplied,
  discountPaise,
  shipping,
  total,
  freeShipAt,
  afterDiscount,
  flatShipFee = 0,
  deliveryPincode,
  deliverySummary,
  orderEmail,
  returnWindowDays,
  couponInput = "",
  onCouponInputChange = () => {},
  onApplyCoupon = () => {},
  onRemoveCoupon = () => {},
  couponPending,
  couponError,
  compactCouponWhenApplied,
  editBagHref,
  footer,
  showTrustStrip = true,
  paymentMethods,
  mode = "bag",
}: Props) {
  const isCheckout = mode === "checkout";
  const deliveryEstimate =
    deliveryPincode && getDeliveryEstimate(deliveryPincode);
  const pricing = computeBagPricing(items, discount, shipping, flatShipFee);
  const payableLabel = isCheckout ? "Amount payable" : "Total";
  const showItems = isCheckout || showLineItems;
  const showCoupons = !isCheckout;

  return (
    <aside className="h-fit border border-cream-dark bg-white lg:sticky lg:top-24">
      <div className="flex items-baseline justify-between gap-3 border-b border-cream-dark px-5 py-4">
        <div>
          <h2 className="font-serif text-xl">{title}</h2>
          {itemCount != null ? (
            <p className="mt-0.5 text-xs text-muted">
              {itemCount} {itemCount === 1 ? "item" : "items"}
            </p>
          ) : null}
        </div>
        {editBagHref ? (
          <Link
            href={editBagHref}
            className="text-[11px] uppercase tracking-[0.12em] text-terracotta hover:underline"
          >
            Edit bag
          </Link>
        ) : null}
      </div>

      {showItems && items.length > 0 ? (
        <div className="space-y-3 border-b border-cream-dark px-5 py-4">
          {items.map((item) => {
            const lineMrp =
              (item.product.compareAtPrice ?? item.product.price) *
              item.quantity;
            const linePrice = item.product.price * item.quantity;
            const hasSale = lineMrp > linePrice;
            return (
              <div
                key={`${item.productId}-${item.size}`}
                className="flex gap-3"
              >
                <div className="relative h-16 w-12 shrink-0 overflow-hidden bg-cream-muted">
                  {item.product.images[0] ? (
                    <Image
                      src={item.product.images[0]}
                      alt=""
                      fill
                      className="object-cover"
                      sizes="48px"
                    />
                  ) : null}
                </div>
                <div className="min-w-0 flex-1 text-xs">
                  <p className="font-medium leading-snug">{item.product.name}</p>
                  <p className="mt-0.5 text-muted">
                    {item.product.color} · Size {item.size} · Qty{" "}
                    {item.quantity}
                  </p>
                  <div className="mt-1 flex flex-wrap items-baseline gap-2">
                    <p className="tabular-nums text-ink/90">
                      {formatINR(linePrice)}
                    </p>
                    {hasSale ? (
                      <p className="tabular-nums text-muted line-through">
                        {formatINR(lineMrp)}
                      </p>
                    ) : null}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : null}

      {!isCheckout ? (
        <CheckoutPreview delivery={deliverySummary} email={orderEmail} />
      ) : null}

      {!isCheckout && freeShipAt != null && afterDiscount != null ? (
        <div className="border-b border-cream-dark px-5 py-4">
          <FreeShipBar freeShipAt={freeShipAt} afterDiscount={afterDiscount} />
        </div>
      ) : null}

      {showCoupons ? (
        <div className="border-b border-cream-dark px-5 py-4">
          <CouponPanel
            subtotalPaise={Math.round(subtotal * 100)}
            couponInput={couponInput}
            onCouponInputChange={onCouponInputChange}
            appliedCode={appliedCode}
            discountPaise={discountPaise}
            discountLabel={discountLabel}
            autoApplied={autoApplied}
            couponError={couponError}
            pending={couponPending}
            onApply={onApplyCoupon}
            onRemove={onRemoveCoupon}
            compactWhenApplied={compactCouponWhenApplied}
          />
        </div>
      ) : appliedCode && discount > 0 ? (
        <div className="border-b border-cream-dark px-5 py-3 text-xs">
          <p className="text-[10px] uppercase tracking-[0.14em] text-sage">
            {autoApplied ? "Offer applied" : "Coupon applied"}
          </p>
          <p className="mt-1 font-medium text-ink">
            {appliedCode}
            {discountLabel && discountLabel !== appliedCode
              ? ` · ${discountLabel}`
              : ""}
          </p>
          <p className="mt-0.5 text-muted">
            Saving {formatINR(discount)} ·{" "}
            <Link href="/cart" className="text-terracotta hover:underline">
              Change in bag
            </Link>
          </p>
        </div>
      ) : (
        <div className="border-b border-cream-dark px-5 py-3 text-xs text-muted">
          Offers are applied in your bag.{" "}
          <Link href="/cart" className="text-terracotta hover:underline">
            Edit bag
          </Link>
        </div>
      )}

      {deliveryEstimate ? (
        <div className="border-b border-cream-dark px-5 py-4">
          <DeliveryEstimateBlock
            pincode={deliveryPincode!}
            estimate={deliveryEstimate}
          />
        </div>
      ) : null}

      <div className="border-b border-cream-dark">
        <PriceBreakup
          pricing={pricing}
          appliedCode={appliedCode}
          autoApplied={autoApplied}
          payableLabel={payableLabel}
        />
      </div>

      {footer ? (
        <div className="border-t border-cream-dark px-5 py-4">{footer}</div>
      ) : null}

      {showTrustStrip ? (
        <div className="border-t border-cream-dark px-5 py-4">
          <CheckoutTrustStrip
            returnWindowDays={returnWindowDays}
            paymentMethods={paymentMethods}
          />
        </div>
      ) : null}
    </aside>
  );
}
