"use client";

import Image from "next/image";
import type { ConfirmedOrder } from "@/lib/last-order";
import { OrderConfirmationSkeleton } from "@/components/skeletons";
import { OrderPriceDetails } from "@/components/order-price-details";
import {
  OrderDeliveryPacks,
  workingDayEddLabel,
  type OrderDeliveryPack,
} from "@/components/order-delivery-packs";
import { formatINR } from "@/lib/format";

const PAID = new Set([
  "PAID",
  "CONFIRMED",
  "PACKED",
  "SHIPPED",
  "PARTIALLY_SHIPPED",
  "DELIVERED",
]);

type NextStep = {
  id: string;
  title: string;
  detail: string;
  done: boolean;
  current?: boolean;
};

/**
 * Customer journey after pay — one payment, then each location ships its pack
 * independently (order may be partially shipped).
 */
export function buildWhatHappensNext(
  order: {
    status?: string;
    estimatedDeliveryDays?: number | null;
  },
  packs: OrderDeliveryPack[],
): NextStep[] {
  const status = order.status || "PENDING_PAYMENT";
  const paid = PAID.has(status);
  const multi = packs.length > 1;
  const packStatuses = packs.map((p) => p.status || "PLANNED");
  const closed = (s: string) =>
    s === "EXCEPTION" || s === "CANCELLED";
  const shippedOrBeyond = (s: string) =>
    s === "SHIPPED" || s === "DELIVERED" || closed(s);
  const deliveredOrClosed = (s: string) =>
    s === "DELIVERED" || closed(s);
  const anyException = packStatuses.some((s) => s === "EXCEPTION");
  const anyShipped =
    packStatuses.some((s) => s === "SHIPPED" || s === "DELIVERED") ||
    status === "PARTIALLY_SHIPPED" ||
    status === "SHIPPED";
  const allShipped =
    packs.length > 0
      ? packStatuses.every(shippedOrBeyond)
      : status === "SHIPPED" || status === "DELIVERED";
  const allDelivered =
    packs.length > 0
      ? packStatuses.every(deliveredOrClosed)
      : status === "DELIVERED";
  const anyPacked = packStatuses.some(
    (s) =>
      s === "PACKED" ||
      s === "LABELLED" ||
      s === "SHIPPED" ||
      s === "DELIVERED" ||
      closed(s),
  );
  const preparing =
    paid &&
    !allShipped &&
    !allDelivered &&
    (packStatuses.some((s) => s === "PLANNED" || s === "PICKING" || !s) ||
      status === "PAID" ||
      status === "CONFIRMED" ||
      (!anyPacked && status === "PACKED"));

  const cities = [
    ...new Set(
      packs
        .map((p) => p.warehouse?.city?.trim())
        .filter((c): c is string => Boolean(c)),
    ),
  ];
  const cityHint =
    cities.length > 1
      ? ` from ${cities.join(" & ")}`
      : cities.length === 1
        ? ` in ${cities[0]}`
        : "";

  const eta =
    order.estimatedDeliveryDays ??
    (packs.length
      ? Math.max(...packs.map((p) => p.estimatedDays ?? 0), 0)
      : 0);

  const steps: NextStep[] = [
    {
      id: "paid",
      title: "Payment received",
      detail: multi
        ? "One charge for the whole order. Your items are reserved and being prepared."
        : "Your payment is confirmed. We're preparing your order.",
      done: paid,
      current: !paid,
    },
    {
      id: "prepare",
      title: multi
        ? `Preparing ${packs.length} shipments`
        : "We prepare your order",
      detail: multi
        ? `Each shipment is prepared separately${cityHint}. They don't wait for each other.`
        : "Our team picks and packs your items.",
      done: anyPacked || anyShipped || allDelivered,
      current: preparing && !anyPacked && !anyShipped,
    },
    {
      id: "courier",
      title: multi ? "Each pack ships separately" : "Shipped",
      detail: multi
        ? "When a pack ships it gets its own tracking number. Your order may show as partially shipped until every pack is on the way."
        : eta > 0
          ? `Expected by ${workingDayEddLabel(eta)}. Tracking appears once this order ships.`
          : "Tracking appears once this order ships.",
      done: allShipped || allDelivered,
      current:
        paid &&
        (anyPacked ||
          status === "PACKED" ||
          status === "PARTIALLY_SHIPPED") &&
        !allShipped &&
        !allDelivered,
    },
    {
      id: "deliver",
      title: allDelivered
        ? anyException
          ? "Complete"
          : "Delivered"
        : anyShipped
          ? multi
            ? "Packs arriving"
            : "On the way"
          : "Delivery",
      detail: allDelivered
        ? anyException
          ? "Your shippable packs are delivered. A refund was opened for any pack we couldn’t ship."
          : "All packs have been delivered."
        : anyException
          ? anyShipped
            ? "Track shipped packs above. A refund was opened for the pack we couldn’t ship."
            : "A refund was opened for the pack we couldn’t ship. Remaining packs continue as normal."
          : multi
            ? anyShipped
              ? "Use Track shipment on each shipped pack above. Packs can arrive on different days."
              : "Each pack gets its own tracking link once it ships. Packs can arrive on different days."
            : "Track your shipment from View order once it ships.",
      done: allDelivered,
      current: anyShipped && !allDelivered,
    },
  ];

  return steps;
}

export function WhatHappensNextSection({
  order,
  packs,
}: {
  order: {
    status?: string;
    estimatedDeliveryDays?: number | null;
  };
  packs: OrderDeliveryPack[];
}) {
  const nextSteps = buildWhatHappensNext(order, packs);
  const multi = packs.length > 1;
  return (
    <section className="border border-line bg-white px-4 py-4 sm:px-5 sm:py-5">
      <h2 className="font-serif text-xl">What happens next</h2>
      <p className="mt-2 text-sm text-muted">
        {multi
          ? "Same order, separate shipments — each location ships on its own schedule."
          : "We'll prepare your order and ship it to you."}
      </p>
      <ol className="mt-4 space-y-4">
        {nextSteps.map((step) => (
          <li key={step.id} className="flex gap-3">
            <span
              className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                step.done || step.current ? "bg-terracotta" : "bg-cream-dark"
              }`}
              aria-hidden
            />
            <div className="min-w-0">
              <p
                className={`text-sm ${
                  step.done || step.current
                    ? "font-medium text-ink"
                    : "text-muted"
                }`}
              >
                {step.title}
              </p>
              <p className="text-xs text-muted">{step.detail}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function OrderConfirmationDetails({
  order,
  loading = false,
}: {
  order?: ConfirmedOrder | null;
  loading?: boolean;
}) {
  if (loading || !order) {
    return <OrderConfirmationSkeleton />;
  }

  const packs = order.packs ?? [];
  const etaDays =
    order.estimatedDeliveryDays ??
    (packs.length
      ? Math.max(...packs.map((p) => p.estimatedDays ?? 0), 0)
      : null);

  return (
    <div className="stagger-children mt-8 space-y-6">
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

      {/* Price first (same breakup as bag), then pack plan */}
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

      {packs.length > 0 ? (
        <OrderDeliveryPacks
          packs={packs}
          estimatedDeliveryDays={order.estimatedDeliveryDays}
          showTrackLinks
        />
      ) : etaDays && etaDays > 0 ? (
        <section className="border border-line bg-white px-4 py-4 sm:px-5">
          <h2 className="font-serif text-xl">Delivery</h2>
          <p className="mt-2 text-sm text-muted">
            Expected by{" "}
            <span className="font-medium text-ink">
              {workingDayEddLabel(etaDays)}
            </span>
            {order.shipping?.pincode ? ` · PIN ${order.shipping.pincode}` : ""}
          </p>
          <p className="mt-1 text-xs text-muted">
            We&apos;ll prepare your order and ship it to you.
          </p>
        </section>
      ) : null}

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
          {order.email ? (
            <p className="mt-3 text-xs text-muted">
              Updates · <span className="text-ink">{order.email}</span>
            </p>
          ) : null}
        </section>
      ) : null}

      <WhatHappensNextSection order={order} packs={packs} />
    </div>
  );
}
