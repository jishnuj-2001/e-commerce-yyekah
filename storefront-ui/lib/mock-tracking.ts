import type { CustomerOrder } from "@/lib/customer-api";

export type TrackingEvent = {
  id: string;
  title: string;
  detail: string;
  at: Date;
  done: boolean;
  current: boolean;
};

const FLOW = [
  "PENDING_PAYMENT",
  "PAID",
  "CONFIRMED",
  "PACKED",
  "SHIPPED",
  "DELIVERED",
] as const;

const TERMINAL = ["CANCELLED", "FAILED_PAYMENT"] as const;

export type OrderFlowStatus = (typeof FLOW)[number];
export type OrderDisplayStatus =
  | OrderFlowStatus
  | (typeof TERMINAL)[number]
  | "PARTIALLY_SHIPPED"
  | "CANCEL_REQUESTED";

const STATUS_COPY: Record<
  OrderDisplayStatus,
  { label: string; headline: string }
> = {
  PENDING_PAYMENT: {
    label: "Awaiting payment",
    headline: "Payment is still pending for this order.",
  },
  PAID: {
    label: "Paid",
    headline: "Payment received. We're preparing your order for dispatch.",
  },
  CONFIRMED: {
    label: "Confirmed",
    headline: "Order confirmed. Packs are being prepared for courier pickup.",
  },
  CANCEL_REQUESTED: {
    label: "Cancel requested",
    headline:
      "Cancellation requested — Support will confirm, then Finance processes the refund.",
  },
  PACKED: {
    label: "Packed",
    headline: "Packed and waiting for courier pickup.",
  },
  SHIPPED: {
    label: "Shipped",
    headline: "On the way to you.",
  },
  PARTIALLY_SHIPPED: {
    label: "Partially shipped",
    headline: "Some packs are in transit; others are still preparing.",
  },
  DELIVERED: {
    label: "Delivered",
    headline: "Delivered. We hope it feels like home.",
  },
  CANCELLED: {
    label: "Cancelled",
    headline: "This order was cancelled.",
  },
  FAILED_PAYMENT: {
    label: "Payment failed",
    headline: "Payment did not go through. You can try again from checkout.",
  },
};

function addHours(base: Date, hours: number) {
  return new Date(base.getTime() + hours * 60 * 60 * 1000);
}

function addDays(base: Date, days: number) {
  return new Date(base.getTime() + days * 24 * 60 * 60 * 1000);
}

/** Deterministic mock tracking number from order number */
export function mockTrackingNumber(orderNumber: string) {
  const seed =
    orderNumber.replace(/\W/g, "").slice(-6).toUpperCase() || "YYK000";
  return `YYK${seed}${String(seed.length * 17).padStart(4, "0")}`;
}

export function mockCourier(_orderNumber: string) {
  return "Courier";
}

export function statusIndex(status: string) {
  if (status === "CANCELLED" || status === "FAILED_PAYMENT") return -1;
  if (status === "CANCEL_REQUESTED") return FLOW.indexOf("CONFIRMED");
  if (status === "PARTIALLY_SHIPPED") return FLOW.indexOf("SHIPPED");
  const idx = FLOW.indexOf(status as OrderFlowStatus);
  return idx >= 0 ? idx : 0;
}

export function getStatusCopy(status: string) {
  if (status in STATUS_COPY) {
    return STATUS_COPY[status as OrderDisplayStatus];
  }
  return STATUS_COPY.PENDING_PAYMENT;
}

export function isTerminalStatus(status: string) {
  return status === "CANCELLED" || status === "FAILED_PAYMENT";
}

export function getRefundCopy(refundStatus?: string | null) {
  switch (refundStatus) {
    case "PENDING":
    case "PROCESSING":
      return { label: "Refund processing", tone: "warn" as const };
    case "COMPLETED":
      return { label: "Refunded", tone: "done" as const };
    case "FAILED":
      return { label: "Refund issue", tone: "warn" as const };
    default:
      return null;
  }
}

/** List/detail badge when packs mix success + fail (order.status alone is misleading). */
export function getOrderFulfillmentCopy(order: {
  status: string;
  packs?: { status?: string }[] | null;
  refundStatus?: string | null;
  refundAmountPaise?: number | null;
}): { label: string; headline: string; tone?: "neutral" | "progress" | "done" | "muted" } {
  const packs = order.packs ?? [];
  if (packs.length > 1) {
    const failed = packs.filter(
      (p) => p.status === "EXCEPTION" || p.status === "CANCELLED",
    ).length;
    const active = packs.length - failed;
    const shipped = packs.filter(
      (p) => p.status === "SHIPPED" || p.status === "DELIVERED",
    ).length;
    if (failed > 0 && active > 0) {
      if (shipped > 0) {
        return {
          label: `${shipped} of ${packs.length} shipped`,
          headline: `${failed} pack${failed === 1 ? "" : "s"} could not ship — refund for those items is in progress.`,
          tone: "progress",
        };
      }
      return {
        label: `${active} of ${packs.length} packs ready`,
        headline: `${failed} pack${failed === 1 ? "" : "s"} could not ship. Remaining packs continue; refund covers the failed items.`,
        // Neutral — not an error; refund chip covers the fail separately.
        tone: "neutral",
      };
    }
    if (failed === packs.length) {
      return {
        label: "Cancelled",
        headline: "All packs on this order could not be fulfilled.",
        tone: "muted",
      };
    }
  }
  if (order.status === "CANCEL_REQUESTED") {
    return {
      ...getStatusCopy("CANCEL_REQUESTED"),
      tone: "progress",
    };
  }
  if (
    order.status.startsWith("RETURN_") ||
    order.status.startsWith("RVP_")
  ) {
    return {
      label: "Return in progress",
      headline: "Your return is being processed.",
      tone: "progress",
    };
  }
  return getStatusCopy(order.status);
}

export function buildMockTimeline(order: CustomerOrder): TrackingEvent[] {
  const created = order.createdAt ? new Date(order.createdAt) : new Date();
  const idx = statusIndex(order.status);
  const city = order.shippingCity || "your city";
  const hasShipMeta = Boolean(order.trackingNumber || order.courier);

  const blueprint: Omit<TrackingEvent, "done" | "current">[] = [
    {
      id: "placed",
      title: "Order placed",
      detail: "We received your order and payment details.",
      at: created,
    },
    {
      id: "paid",
      title: "Payment confirmed",
      detail: "Payment captured successfully.",
      at: addHours(created, 0.25),
    },
    {
      id: "confirmed",
      title: "Order confirmed",
      detail: "We're assigning your items for packing and dispatch.",
      at: addHours(created, 6),
    },
    {
      id: "packed",
      title: hasShipMeta ? "Packed for dispatch" : "Preparing for dispatch",
      detail: hasShipMeta
        ? "Packed and ready to ship."
        : "Your order is being prepared. Tracking appears once it ships.",
      at: addDays(created, 1),
    },
  ];

  if (hasShipMeta || idx >= 4) {
    blueprint.push(
      {
        id: "shipped",
        title: "Shipped",
        detail: order.trackingNumber
          ? `Tracking no. ${order.trackingNumber} · In transit toward ${city}.`
          : `In transit toward ${city}.`,
        at: addDays(created, 2),
      },
      {
        id: "hub",
        title: "Reached local hub",
        detail: `Arrived at the sorting hub near ${city}.`,
        at: addHours(addDays(created, 3), 10),
      },
      {
        id: "out",
        title: "Out for delivery",
        detail: "Courier is out for delivery today.",
        at: addHours(addDays(created, 4), 9),
      },
      {
        id: "delivered",
        title: "Delivered",
        detail: "Handed over successfully. Thank you for choosing YYEKAH.",
        at: addHours(addDays(created, 4), 15),
      },
    );
  }

  const progressByStatus: Record<number, number> = {
    0: 0,
    1: 1,
    2: 2,
    3: 3,
    4: hasShipMeta ? 5 : 3,
    5: hasShipMeta ? 7 : 3,
  };
  const currentIdx = Math.min(
    progressByStatus[idx] ?? 1,
    blueprint.length - 1,
  );

  return blueprint.map((event, i) => ({
    ...event,
    done: i <= currentIdx,
    current: i === currentIdx,
  }));
}

export function mockEta(order: CustomerOrder): string {
  if (order.status === "CANCELLED" || order.status === "FAILED_PAYMENT") {
    return "—";
  }
  if (order.status === "PENDING_PAYMENT") {
    return "After payment";
  }
  const created = order.createdAt ? new Date(order.createdAt) : new Date();
  const idx = statusIndex(order.status);
  if (idx >= 5) return "Delivered";
  const eta = addDays(created, idx >= 4 ? 5 : 6);
  return eta.toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}

export function formatTrackWhen(d: Date) {
  return d.toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}
