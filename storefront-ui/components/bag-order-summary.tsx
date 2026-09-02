"use client";

import Image from "next/image";
import Link from "next/link";
import type { CartItem } from "@/types";
import { useFormatPrice } from "@/lib/use-format-price";
import { computeBagPricing } from "@/lib/bag-pricing";
import {
  getDeliveryEstimate,
  type DeliveryEstimate,
} from "@/lib/delivery-estimate";
import CheckoutTrustStrip from "@/components/checkout-trust-strip";
import { FulfillmentPlanBlocks } from "@/components/fulfillment-plan-blocks";
import type { FulfillmentPlan, FulfillmentPlanUnavailable } from "@/lib/checkout-api";
import { useMarketTaxCopy } from "@/lib/use-market-tax-copy";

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
  /** Selected checkout/cart address PIN — ETA is computed for this PIN only */
  deliveryPincode?: string | null;
  /** Working days from Delhivery serviceability for deliveryPincode */
  deliveryTransitDays?: number | null;
  deliveryServiceable?: boolean | null;
  deliveryEtaMessage?: string | null;
  deliveryFromPin?: string | null;
  deliverySummary?: DeliverySummary | null;
  /** Multi-pack fulfillment plan (preferred over single ETA when set) */
  fulfillmentPlan?: FulfillmentPlan | null;
  fulfillmentPlanLoading?: boolean;
  fulfillmentPlanError?: string | null;
  onRemoveUnavailable?: (line: FulfillmentPlanUnavailable) => void;
  orderEmail?: string | null;
  returnWindowDays?: number;
  editBagHref?: string;
  footer?: React.ReactNode;
  showTrustStrip?: boolean;
  paymentMethods?: string[];
  /**
   * bag = full pre-pay aside (coupons + delivery preview).
   * checkout kept as alias of bag (single page before payment).
   */
  mode?: "bag" | "checkout";
};

function AutoOfferBadge({
  discountPaise,
  discountLabel,
  appliedCode,
  autoApplied,
}: {
  discountPaise: number;
  discountLabel: string | null;
  appliedCode: string | null;
  autoApplied: boolean;
}) {
  const formatPrice = useFormatPrice();
  if (discountPaise <= 0) return null;
  const pctOrAmount = discountLabel?.trim() || appliedCode || "Offer";
  return (
    <div className="inline-flex max-w-full flex-wrap items-center gap-2 rounded-full border border-ink/15 bg-[#fafafa] px-3 py-1.5 text-[12px] text-ink">
      <span className="font-medium">
        {autoApplied ? "Auto offer" : "Offer"} · −{formatPrice(discountPaise / 100)}
      </span>
      <span className="truncate text-ink/55">{pctOrAmount}</span>
    </div>
  );
}

function FreeShipBar({
  freeShipAt,
  afterDiscount,
}: {
  freeShipAt: number;
  afterDiscount: number;
}) {
  const formatPrice = useFormatPrice();
  const toFreeShip = Math.max(0, freeShipAt - afterDiscount);
  const progress = Math.min(
    100,
    Math.round((afterDiscount / Math.max(freeShipAt, 1)) * 100),
  );
  if (toFreeShip <= 0) {
    return (
      <p className="text-[12px] text-ink/70">Free delivery on this order</p>
    );
  }
  return (
    <div className="border border-ink/10 bg-[#fafafa] px-3 py-2.5">
      <p className="text-[12px] text-ink/70">
        Add{" "}
        <span className="font-medium text-ink">
          {formatPrice(toFreeShip)}
        </span>{" "}
        for free delivery
      </p>
      <div className="mt-2 h-px w-full bg-ink/10">
        <div
          className="h-px bg-ink transition-all duration-500 ease-[cubic-bezier(0.2,0,0,1)]"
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
    <div className="text-[12px]">
      <p className="text-[10px] uppercase tracking-[0.16em] text-ink/40">
        Estimated delivery · PIN {pincode}
      </p>
      {estimate.serviceable === false ? (
        <p className="mt-1 font-medium text-ink">
          {estimate.message || "Not serviceable for this PIN"}
        </p>
      ) : (
        <>
          <p className="mt-1 font-medium text-ink">{estimate.deliveryLabel}</p>
          <p className="mt-0.5 text-ink/50">{estimate.dispatchLabel}</p>
          {estimate.message ? (
            <p className="mt-0.5 text-ink/50">{estimate.message}</p>
          ) : null}
        </>
      )}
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
    <div className="space-y-2.5 text-[12px]">
      {delivery ? (
        <div>
          <p className="text-[10px] uppercase tracking-[0.16em] text-ink/40">
            Deliver to
          </p>
          <p className="mt-1 font-medium text-ink">{delivery.fullName}</p>
          <p className="mt-0.5 text-ink/50">
            {delivery.city} · PIN {delivery.pincode}
            {delivery.phone ? ` · ${delivery.phone}` : ""}
          </p>
        </div>
      ) : null}
      {email ? (
        <div>
          <p className="text-[10px] uppercase tracking-[0.16em] text-ink/40">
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
  taxFootnote,
}: {
  pricing: ReturnType<typeof computeBagPricing>;
  appliedCode: string | null;
  autoApplied: boolean;
  payableLabel: string;
  taxFootnote: string | null;
}) {
  const formatPrice = useFormatPrice();
  const { mrpTotal, subtotal, productDiscount, couponDiscount, shipping, flatShippingFee, deliverySaving, total, totalSavings } =
    pricing;
  const showMrp = productDiscount > 0;

  return (
    <div>
      <p className="text-[10px] uppercase tracking-[0.16em] text-ink/40">
        Price details
      </p>
      {totalSavings > 0 ? (
        <p className="mt-2 text-[12px] font-medium text-ink">
          You save {formatPrice(totalSavings)} on this order
        </p>
      ) : null}
      <dl className="mt-3 space-y-2.5 text-[13px]">
        {showMrp ? (
          <div className="flex justify-between gap-4">
            <dt className="text-ink/50">Total MRP</dt>
            <dd className="tabular-nums text-ink/40 line-through">
              {formatPrice(mrpTotal)}
            </dd>
          </div>
        ) : null}
        {productDiscount > 0 ? (
          <div className="flex justify-between gap-4">
            <dt className="text-ink/50">Product discount</dt>
            <dd className="tabular-nums text-ink">
              −{formatPrice(productDiscount)}
            </dd>
          </div>
        ) : null}
        <div className="flex justify-between gap-4">
          <dt className="text-ink/50">
            {showMrp ? "Bag total" : "Subtotal"}
          </dt>
          <dd className="tabular-nums text-ink">{formatPrice(subtotal)}</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-ink/50">
            Coupon discount
            {appliedCode && couponDiscount > 0 ? (
              <span className="mt-0.5 block text-[10px] uppercase tracking-[0.12em] text-ink/45">
                {autoApplied ? "Auto · " : ""}
                {appliedCode}
              </span>
            ) : null}
          </dt>
          <dd
            className={`tabular-nums ${couponDiscount ? "text-ink" : "text-ink/35"}`}
          >
            {couponDiscount ? `−${formatPrice(couponDiscount)}` : "—"}
          </dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-ink/50">
            Delivery
            {flatShippingFee > 0 && shipping === 0 ? (
              <span className="mt-0.5 block text-[10px] text-ink/35 line-through">
                {formatPrice(flatShippingFee)}
              </span>
            ) : null}
          </dt>
          <dd
            className={`tabular-nums ${shipping === 0 ? "font-medium text-ink" : "text-ink"}`}
          >
            {shipping === 0 ? "FREE" : formatPrice(shipping)}
          </dd>
        </div>
        {deliverySaving > 0 ? (
          <div className="flex justify-between gap-4">
            <dt className="text-ink/50">Delivery saving</dt>
            <dd className="tabular-nums text-ink">
              −{formatPrice(deliverySaving)}
            </dd>
          </div>
        ) : null}
        <div className="flex justify-between gap-4 border-t border-ink/10 pt-3">
          <dt className="font-serif text-xl text-ink">{payableLabel}</dt>
          <dd className="font-serif text-xl tabular-nums text-ink">
            {formatPrice(total)}
          </dd>
        </div>
      </dl>
      {taxFootnote ? (
        <p className="mt-2 text-[11px] text-ink/40">{taxFootnote}</p>
      ) : null}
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
  deliveryTransitDays,
  deliveryServiceable,
  deliveryEtaMessage,
  deliveryFromPin,
  deliverySummary,
  fulfillmentPlan = null,
  fulfillmentPlanLoading,
  fulfillmentPlanError,
  onRemoveUnavailable,
  orderEmail,
  returnWindowDays,
  editBagHref,
  footer,
  showTrustStrip = true,
  paymentMethods,
  mode = "bag",
}: Props) {
  const formatPrice = useFormatPrice();
  const { payableFootnote } = useMarketTaxCopy();
  const deliveryEstimate =
    deliveryPincode &&
    getDeliveryEstimate(deliveryPincode, {
      originPincode: deliveryFromPin || undefined,
      transitDays: deliveryTransitDays,
      serviceable:
        deliveryServiceable === null || deliveryServiceable === undefined
          ? undefined
          : deliveryServiceable,
      message: deliveryEtaMessage || undefined,
    });
  const pricing =
    items.length > 0
      ? computeBagPricing(items, discount, shipping, flatShipFee)
      : {
          mrpTotal: subtotal,
          subtotal,
          productDiscount: 0,
          couponDiscount: Math.max(0, discount),
          afterCoupon: Math.max(0, subtotal - discount),
          shipping,
          flatShippingFee: flatShipFee,
          deliverySaving:
            shipping === 0 && flatShipFee > 0 ? flatShipFee : 0,
          total,
          totalSavings:
            Math.max(0, discount) +
            (shipping === 0 && flatShipFee > 0 ? flatShipFee : 0),
        };
  const payableLabel = "Amount payable";
  // Line items live in the bag column; summary only lists them when asked
  const showItems = showLineItems;

  return (
    <aside className="h-fit lg:sticky lg:top-[calc(6rem+0.5rem)]">
      <div className="flex items-baseline justify-between gap-3 pb-4">
        <div>
          <p className="text-[10px] font-medium uppercase tracking-[0.2em] text-ink/40">
            Summary
          </p>
          <h2 className="mt-1 font-serif text-2xl tracking-tight text-ink">
            {title}
          </h2>
          {itemCount != null ? (
            <p className="mt-0.5 text-[12px] text-ink/40">
              {itemCount} {itemCount === 1 ? "item" : "items"}
            </p>
          ) : null}
        </div>
        {editBagHref ? (
          <Link
            href={editBagHref}
            className="text-[11px] uppercase tracking-[0.14em] text-ink/45 transition hover:text-ink"
          >
            Edit bag
          </Link>
        ) : null}
      </div>

      {showItems && items.length > 0 ? (
        <div className="space-y-3 border-t border-ink/10 py-5">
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
                <div className="relative aspect-[3/4] h-16 shrink-0 overflow-hidden bg-[#f0f0f0]">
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
                <div className="min-w-0 flex-1 text-[12px]">
                  <p className="font-medium leading-snug text-ink">
                    {item.product.name}
                  </p>
                  <p className="mt-0.5 text-ink/45">
                    {item.product.color} · Size {item.size} · Qty{" "}
                    {item.quantity}
                  </p>
                  <div className="mt-1 flex flex-wrap items-baseline gap-2">
                    <p className="tabular-nums text-ink">
                      {formatPrice(linePrice, item.product.currencyCode)}
                    </p>
                    {hasSale ? (
                      <p className="tabular-nums text-ink/35 line-through">
                        {formatPrice(lineMrp, item.product.currencyCode)}
                      </p>
                    ) : null}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : null}

      {deliverySummary || orderEmail ? (
        <div className="border-t border-ink/10 py-5">
          <CheckoutPreview delivery={deliverySummary} email={orderEmail} />
        </div>
      ) : null}

      {freeShipAt != null && afterDiscount != null ? (
        <div className="border-t border-ink/10 py-5">
          <FreeShipBar freeShipAt={freeShipAt} afterDiscount={afterDiscount} />
        </div>
      ) : null}

      {(discountPaise > 0 || appliedCode) && (
        <div className="border-t border-ink/10 py-5">
          <AutoOfferBadge
            discountPaise={discountPaise}
            discountLabel={discountLabel}
            appliedCode={appliedCode}
            autoApplied={autoApplied}
          />
        </div>
      )}

      {fulfillmentPlan || fulfillmentPlanLoading || fulfillmentPlanError ? (
        <div className="border-t border-ink/10 py-5">
          <FulfillmentPlanBlocks
            plan={fulfillmentPlan}
            loading={fulfillmentPlanLoading}
            error={fulfillmentPlanError}
            onRemoveUnavailable={onRemoveUnavailable}
          />
        </div>
      ) : deliveryEstimate ? (
        <div className="border-t border-ink/10 py-5">
          <DeliveryEstimateBlock
            pincode={deliveryPincode!}
            estimate={deliveryEstimate}
          />
        </div>
      ) : null}

      <div className="border-t border-ink/10 py-5">
        <PriceBreakup
          pricing={pricing}
          appliedCode={appliedCode}
          autoApplied={autoApplied}
          payableLabel={payableLabel}
          taxFootnote={payableFootnote}
        />
      </div>

      {footer ? <div className="pt-2">{footer}</div> : null}

      {showTrustStrip ? (
        <div className="border-t border-ink/10 py-5">
          <CheckoutTrustStrip
            returnWindowDays={returnWindowDays}
            paymentMethods={paymentMethods}
          />
        </div>
      ) : null}
    </aside>
  );
}
