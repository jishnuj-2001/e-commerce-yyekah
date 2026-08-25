"use client";

import Image from "next/image";
import { useState } from "react";
import { formatINR } from "@/lib/format";
import { downloadOrderInvoice } from "@/lib/checkout-api";
import type { ConfirmedOrder, PendingPayment } from "@/lib/last-order";
import type { TrackingEvent } from "@/lib/mock-tracking";
import { formatTrackWhen } from "@/lib/mock-tracking";
import { getDeliveryEstimate } from "@/lib/delivery-estimate";
import { OrderConfirmationSkeleton } from "@/components/skeletons";
import { BusyContent } from "@/components/loader";
import { useNavTaxonomy } from "@/lib/use-nav-taxonomy";

export function OrderConfirmationDetails({
  order,
  timeline = [],
  loading = false,
}: {
  order?: ConfirmedOrder | null;
  timeline?: TrackingEvent[];
  loading?: boolean;
}) {
  const { flatShippingPaise } = useNavTaxonomy();

  if (loading && !order) {
    return <OrderConfirmationSkeleton />;
  }

  if (!order) return null;

  const deliveryEstimate =
    order.shipping?.pincode ? getDeliveryEstimate(order.shipping.pincode) : null;
  const nextEvent = timeline.find((e) => !e.done) || timeline[timeline.length - 1];
  const shipping = (order.shippingPaise ?? 0) / 100;
  const flatShip = flatShippingPaise / 100;
  const deliverySaving = shipping === 0 && flatShip > 0 ? flatShip : 0;
  const discount = (order.discountPaise ?? 0) / 100;
  const subtotal = (order.subtotalPaise ?? order.totalPaise) / 100;

  const paid =
    order.status &&
    order.status !== "PENDING_PAYMENT" &&
    order.status !== "CANCELLED" &&
    order.status !== "FAILED_PAYMENT";

  return (
    <div className="stagger-children mt-8 space-y-6">
      {paid ? (
        <InvoiceDownloadBar order={order} />
      ) : null}
      <ul className="divide-y divide-line border border-line bg-white">
        {order.items.map((item, i) => (
          <li
            key={`${item.productName}-${item.size}-${i}`}
            className="flex gap-3 px-4 py-3"
          >
            <div className="relative h-16 w-12 shrink-0 overflow-hidden bg-cream-muted">
              {item.imageUrl ? (
                <Image
                  src={item.imageUrl}
                  alt=""
                  fill
                  className="object-cover"
                  sizes="48px"
                />
              ) : null}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate font-serif text-base">{item.productName}</p>
              <p className="text-xs text-muted">
                Size {item.size} · Qty {item.quantity}
              </p>
            </div>
            <p className="shrink-0 text-sm tabular-nums">
              {formatINR((item.unitPaise * item.quantity) / 100)}
            </p>
          </li>
        ))}
      </ul>

      <section className="border border-line bg-white px-4 py-4 text-sm sm:px-5">
        <p className="text-[10px] uppercase tracking-[0.16em] text-muted">
          Price details
        </p>

        {discount > 0 || deliverySaving > 0 ? (
          <p className="mt-2 border border-sage/25 bg-sage/5 px-3 py-2 text-xs font-medium text-sage">
            You save {formatINR(discount + deliverySaving)} on this order
          </p>
        ) : null}

        <dl className="mt-3 space-y-2">
          <div className="flex justify-between text-muted">
            <dt>Subtotal</dt>
            <dd className="tabular-nums">{formatINR(subtotal)}</dd>
          </div>

          {discount > 0 ? (
            <div className="flex justify-between text-terracotta">
              <dt>Discount</dt>
              <dd className="tabular-nums">−{formatINR(discount)}</dd>
            </div>
          ) : null}

          <div className="flex justify-between text-muted">
            <dt>
              Delivery
              {deliverySaving > 0 ? (
                <span className="mt-0.5 block text-[10px] text-muted line-through">
                  {formatINR(flatShip)}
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
            <div className="flex justify-between text-sage">
              <dt>Delivery saving</dt>
              <dd className="tabular-nums">−{formatINR(deliverySaving)}</dd>
            </div>
          ) : null}

          {deliveryEstimate ? (
            <div className="border border-line bg-cream-muted/30 px-3 py-2 text-xs text-ink">
              <p className="text-[10px] uppercase tracking-[0.14em] text-muted">
                Estimated delivery
                {order.shipping.pincode ? ` · ${order.shipping.pincode}` : ""}
              </p>
              <p className="mt-1 font-medium">{deliveryEstimate.deliveryLabel}</p>
              <p className="mt-0.5 text-muted">{deliveryEstimate.dispatchLabel}</p>
            </div>
          ) : null}

          <div className="flex justify-between border-t border-cream-dark pt-2 font-serif text-lg text-ink">
            <dt>Total</dt>
            <dd className="tabular-nums text-terracotta">
              {formatINR(order.totalPaise / 100)}
            </dd>
          </div>
        </dl>
        <p className="pt-2 text-[11px] text-muted">Inclusive of all taxes</p>
      </section>

      {order.shipping?.line1 ? (
        <section className="border border-line bg-white px-4 py-4 sm:px-5 sm:py-5">
          <h2 className="font-serif text-xl">Delivery address</h2>
          <p className="mt-3 text-sm leading-relaxed text-ink/80">
            {order.shipping.name}
            <br />
            {order.shipping.line1}
            {order.shipping.line2 ? (
              <>
                <br />
                {order.shipping.line2}
              </>
            ) : null}
            <br />
            {order.shipping.city}, {order.shipping.state}{" "}
            {order.shipping.pincode}
          </p>
        </section>
      ) : null}

      {timeline.length > 0 ? (
        <section className="border border-line bg-white px-4 py-4 sm:px-5 sm:py-5">
          <h2 className="font-serif text-xl">What happens next</h2>

          {nextEvent ? (
            <p className="mt-3 text-sm text-muted">
              Next: <span className="font-medium text-ink">{nextEvent.title}</span>
            </p>
          ) : null}

          <ol className="mt-4 space-y-4">
            {timeline.map((event, i) => (
              <li key={event.id} className="flex gap-3">
                <span
                  className={`mt-1.5 h-2 w-2 shrink-0 rounded-full transition duration-300 ${
                    event.done || event.current
                      ? "bg-terracotta"
                      : "bg-cream-dark"
                  }`}
                />
                <div className="min-w-0">
                  <p
                    className={`text-sm ${
                      event.done || event.current
                        ? "font-medium text-ink"
                        : "text-muted"
                    }`}
                  >
                    {event.title}
                  </p>
                  <p className="text-xs text-muted">
                    {i === 0 ? formatTrackWhen(event.at) : event.detail}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </section>
      ) : null}
    </div>
  );
}

export function pendingToConfirmed(pending: PendingPayment): ConfirmedOrder {
  return {
    orderNumber: pending.orderNumber,
    email: pending.email,
    status: "PENDING_PAYMENT",
    totalPaise: pending.totalPaise,
    items: pending.items,
    shipping: pending.shipping,
  };
}

function InvoiceDownloadBar({ order }: { order: ConfirmedOrder }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function download() {
    setBusy(true);
    setErr(null);
    try {
      await downloadOrderInvoice(order.orderNumber, { email: order.email });
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="border border-line bg-white px-4 py-4 sm:px-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-serif text-xl">Payment invoice</h2>
          <p className="mt-1 text-sm text-muted">
            Download your tax invoice for this order.
          </p>
        </div>
        <button
          type="button"
          className="btn-outline !min-h-10"
          disabled={busy}
          onClick={() => void download()}
        >
          <BusyContent busy={busy} spinnerClassName="h-3.5 w-3.5">
            Download invoice
          </BusyContent>
        </button>
      </div>
      {err ? <p className="mt-2 text-xs text-terracotta">{err}</p> : null}
    </section>
  );
}
