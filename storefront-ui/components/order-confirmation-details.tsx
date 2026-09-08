"use client";

import type { ConfirmedOrder } from "@/lib/last-order";
import { OrderConfirmationSkeleton } from "@/components/skeletons";
import { OrderPriceDetails } from "@/components/order-price-details";
import {
  OrderDeliveryPacks,
  workingDayEddLabel,
  type OrderDeliveryPack,
} from "@/components/order-delivery-packs";
import {
  OrderEyebrow,
  OrderItemRow,
  OrderSection,
  OrderTimeline,
  orderSurface,
  type OrderTimelineStep,
} from "@/components/order-ui";

const PAID = new Set([
  "PAID",
  "CONFIRMED",
  "PACKED",
  "SHIPPED",
  "PARTIALLY_SHIPPED",
  "DELIVERED",
]);

export function buildWhatHappensNext(
  order: {
    status?: string;
    estimatedDeliveryDays?: number | null;
  },
  packs: OrderDeliveryPack[],
): OrderTimelineStep[] {
  const status = order.status || "PENDING_PAYMENT";
  const paid = PAID.has(status);
  const multi = packs.length > 1;
  const packStatuses = packs.map((p) => p.status || "PLANNED");
  const closed = (s: string) => s === "EXCEPTION" || s === "CANCELLED";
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

  return [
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
      title: multi ? `Preparing ${packs.length} shipments` : "We prepare your order",
      detail: multi
        ? `Each shipment is prepared separately${cityHint}. They don't wait for each other.`
        : "Our team picks and packs your items.",
      done: anyPacked || anyShipped || allDelivered,
      current: preparing && !anyPacked && !anyShipped,
    },
    {
      id: "courier",
      title: multi ? "Each shipment ships separately" : "Shipped",
      detail: multi
        ? "When a shipment leaves the warehouse it gets its own tracking number. Your order may show as partially shipped until every shipment is on the way."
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
          ? "Your shippable packs are delivered. A refund was opened for any pack we couldn't ship."
          : "All packs have been delivered."
        : anyException
          ? anyShipped
            ? "Track shipped packs above. A refund was opened for the pack we couldn't ship."
            : "A refund was opened for the pack we couldn't ship. Remaining packs continue as normal."
          : multi
            ? anyShipped
              ? "Use Track shipment on each shipped pack above. Packs can arrive on different days."
              : "Each pack gets its own tracking link once it ships. Packs can arrive on different days."
            : "Track your shipment from View order once it ships.",
      done: allDelivered,
      current: anyShipped && !allDelivered,
    },
  ];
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
  const multi = packs.length > 1;
  return (
    <OrderSection
      eyebrow="Next"
      title="What happens next"
      description={
        multi
          ? "Same order, separate shipments — each location ships on its own schedule."
          : "We'll prepare your order and ship it to you."
      }
      bodyClassName="px-4 py-5 sm:px-5"
    >
      <OrderTimeline steps={buildWhatHappensNext(order, packs)} />
    </OrderSection>
  );
}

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
  const etaDays =
    order.estimatedDeliveryDays ??
    (packs.length
      ? Math.max(...packs.map((p) => p.estimatedDays ?? 0), 0)
      : null);

  return (
    <div
      className={`mt-10 min-w-0 space-y-6 overflow-x-clip sm:mt-12 ${animate ? "order-details-enter" : ""}`}
    >
      <section className={orderSurface}>
        <div className="border-b border-ink/10 px-4 py-4 sm:px-5">
          <OrderEyebrow>Your bag</OrderEyebrow>
          <h2 className="mt-1 font-serif text-xl tracking-tight text-ink">
            {order.items.length}{" "}
            {order.items.length === 1 ? "item" : "items"}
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

      {packs.length > 0 ? (
        <OrderDeliveryPacks
          packs={packs}
          estimatedDeliveryDays={order.estimatedDeliveryDays}
          showTrackLinks
        />
      ) : etaDays && etaDays > 0 ? (
        <OrderSection
          eyebrow="Delivery"
          title="Estimated arrival"
          bodyClassName="px-4 py-4 sm:px-5"
        >
          <p className="text-[13px] text-ink/55">
            Expected by{" "}
            <span className="font-medium text-ink">
              {workingDayEddLabel(etaDays)}
            </span>
            {order.shipping?.pincode ? ` · PIN ${order.shipping.pincode}` : ""}
          </p>
        </OrderSection>
      ) : null}

      {order.shipping?.line1 ? (
        <OrderSection
          eyebrow="Ship to"
          title="Delivery address"
          bodyClassName="px-4 py-4 sm:px-5"
        >
          <p className="text-[13px] leading-relaxed text-ink/75">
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
        </OrderSection>
      ) : null}

      <WhatHappensNextSection order={order} packs={packs} />
    </div>
  );
}
