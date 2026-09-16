"use client";

import type { ConfirmedOrder } from "@/lib/last-order";
import { OrderConfirmationSkeleton } from "@/components/skeletons";
import { OrderPriceDetails } from "@/components/order-price-details";
import { workingDayEddLabel } from "@/components/order-delivery-packs";
import {
  OrderEyebrow,
  OrderItemRow,
  OrderStatusPill,
  orderSurface,
} from "@/components/order-ui";
import { FulfillmentPipeline } from "@/components/pack-tracking-ui";
import { getOrderFulfillmentCopy } from "@/lib/mock-tracking";

export function OrderConfirmationDetails({
  order,
  loading = false,
  animate = true,
}: {
  order?: ConfirmedOrder | null;
  loading?: boolean;
  /** First reveal only — avoids re-stagger glitch after payment confirms */
  animate?: boolean;
}) {
  if (loading || !order) {
    return <OrderConfirmationSkeleton />;
  }

  const packs = order.packs ?? [];
  const copy = getOrderFulfillmentCopy({
    status: order.status || "PAID",
    packs,
  });
  const packDays = packs
    .map((p) => p.estimatedDays)
    .filter((d): d is number => d != null && d > 0);
  const etaDays =
    order.estimatedDeliveryDays ??
    (packDays.length ? Math.max(...packDays) : null);
  const etaLabel =
    etaDays && etaDays > 0 ? `Arrives by ${workingDayEddLabel(etaDays)}` : null;
  const placedOn = order.createdAt
    ? new Date(order.createdAt).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : "Thank you";

  return (
    <div
      className={`mt-4 min-w-0 space-y-6 overflow-x-clip sm:mt-6 ${animate ? "order-details-enter" : ""}`}
    >
      <header className="border border-ink/10 bg-white px-4 py-6 sm:px-6 sm:py-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-[10px] font-medium uppercase tracking-[0.16em] text-ink/40">
              {placedOn}
              {packs.length > 1 ? ` · ${packs.length} deliveries` : ""}
            </p>
            <h1 className="mt-2 font-serif text-[2rem] leading-none tracking-tight text-ink sm:text-[2.5rem]">
              {copy.label}
            </h1>
            <p className="mt-3 max-w-xl text-[14px] leading-relaxed text-ink/55">
              {copy.headline}
            </p>
            <p className="mt-2 font-mono text-[12px] text-ink/40">
              {order.orderNumber}
            </p>
          </div>
          <OrderStatusPill label={copy.label} tone="active" />
        </div>

        {etaLabel || order.paymentLabel ? (
          <p className="mt-5 text-[13px] text-ink/50">
            {[etaLabel, order.paymentLabel].filter(Boolean).join(" · ")}
            {order.shipping?.pincode ? ` · PIN ${order.shipping.pincode}` : ""}
          </p>
        ) : null}

        {packs.length > 1 ? (
          <ul className="mt-6 grid gap-2 sm:grid-cols-2">
            {packs.map((pack) => (
              <li
                key={pack.id}
                className="flex items-center gap-3 border border-ink/10 bg-white px-3 py-2.5"
              >
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full bg-[color:var(--brass)]/55"
                  aria-hidden
                />
                <span className="min-w-0 text-[13px] text-ink">
                  <span className="font-medium">
                    {pack.label || `Shipment ${pack.sequence}`}
                  </span>
                  <span className="text-ink/45">
                    {" "}
                    · {packStatusLabel(pack.status)}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <FulfillmentPipeline
            status={packs[0]?.status || order.status || "PAID"}
          />
        )}
      </header>

      <section className={orderSurface}>
        <div className="border-b border-ink/10 px-4 py-4 sm:px-5">
          <OrderEyebrow>Items</OrderEyebrow>
          <h2 className="mt-1 font-serif text-xl tracking-tight text-ink">
            {order.items.length}{" "}
            {order.items.length === 1 ? "piece" : "pieces"}
          </h2>
        </div>
        <ul className="divide-y divide-ink/10 px-4 sm:px-5">
          {order.items.map((item, i) => (
            <OrderItemRow
              key={`${item.productName}-${item.size}-${i}`}
              item={item}
              compact
            />
          ))}
        </ul>
      </section>

      <OrderPriceDetails
        order={{
          status: order.status,
          totalPaise: order.totalPaise,
          subtotalPaise: order.subtotalPaise,
          shippingPaise: order.shippingPaise,
          shippingListPaise: order.shippingListPaise,
          shippingDiscountPaise: order.shippingDiscountPaise,
          discountPaise: order.discountPaise,
          couponCode: order.couponCode,
          packCount: packs.length,
          items: order.items,
        }}
      />

      {order.shipping?.line1 ? (
        <section className={`${orderSurface} px-4 py-5 sm:px-5`}>
          <OrderEyebrow>Ship to</OrderEyebrow>
          <h2 className="mt-1 font-serif text-xl text-ink">Delivery address</h2>
          <p className="mt-3 text-[13px] leading-relaxed text-ink/75">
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
          {order.email ? (
            <p className="mt-4 text-[12px] text-ink/45">
              Updates · <span className="text-ink/70">{order.email}</span>
            </p>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}

function packStatusLabel(status?: string) {
  switch (status) {
    case "SHIPPED":
      return "On the way";
    case "DELIVERED":
      return "Delivered";
    case "PACKED":
    case "LABELLED":
      return "Ready to ship";
    case "EXCEPTION":
      return "Couldn't ship";
    case "CANCELLED":
      return "Cancelled";
    case "PLANNED":
    case "PICKING":
    case "PACKING":
      return "Being prepared";
    default:
      return "Being prepared";
  }
}
