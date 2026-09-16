import type { OrderStatus } from "@/lib/mock-data";

export type OrderViewId =
  | "all"
  | "confirm"
  | "pick"
  | "label"
  | "payment"
  | "shipped"
  | "completed";

export const ORDER_VIEWS: {
  id: OrderViewId;
  label: string;
  countKey: string;
  statuses?: OrderStatus[];
  emptyTitle: string;
  emptyDescription: string;
}[] = [
  {
    id: "all",
    label: "All",
    countKey: "all",
    emptyTitle: "No orders yet",
    emptyDescription: "Orders from the storefront will appear here.",
  },
  {
    id: "confirm",
    label: "Confirm order",
    countKey: "needsConfirmation",
    statuses: ["PAID"],
    emptyTitle: "Nothing waiting on confirmation",
    emptyDescription:
      "Paid orders that still need ops confirmation show up here.",
  },
  {
    id: "pick",
    label: "Ready to pick",
    countKey: "needsFulfillment",
    statuses: ["CONFIRMED"],
    emptyTitle: "No orders ready to pick",
    emptyDescription: "Confirmed orders awaiting warehouse work appear here.",
  },
  {
    id: "label",
    label: "Ready to label",
    countKey: "readyToShip",
    statuses: ["PACKED"],
    emptyTitle: "No packed orders",
    emptyDescription:
      "Packed orders waiting for waybill and courier handoff appear here.",
  },
  {
    id: "payment",
    label: "Payment issues",
    countKey: "paymentAttention",
    statuses: ["PENDING_PAYMENT", "FAILED_PAYMENT"],
    emptyTitle: "No payment issues",
    emptyDescription:
      "Pending and failed payments that need follow-up appear here.",
  },
  {
    id: "shipped",
    label: "Shipped",
    countKey: "inTransit",
    statuses: ["PARTIALLY_SHIPPED", "SHIPPED"],
    emptyTitle: "Nothing in transit",
    emptyDescription: "Shipped and partially shipped orders appear here.",
  },
  {
    id: "completed",
    label: "Completed",
    countKey: "closed",
    statuses: ["DELIVERED", "CANCELLED"],
    emptyTitle: "No completed orders",
    emptyDescription: "Delivered and cancelled orders appear here.",
  },
];

/** Legacy `?view=` and `?status=` values mapped to current view ids. */
export const LEGACY_ORDER_VIEW: Record<string, OrderViewId> = {
  all: "all",
  needs_confirmation: "confirm",
  needs_fulfillment: "pick",
  ready_to_ship: "label",
  payment_attention: "payment",
  in_transit: "shipped",
  closed: "completed",
};

export const LEGACY_STATUS_TO_VIEW: Partial<Record<OrderStatus, OrderViewId>> = {
  PAID: "confirm",
  CONFIRMED: "pick",
  PACKED: "label",
  PENDING_PAYMENT: "payment",
  FAILED_PAYMENT: "payment",
  PARTIALLY_SHIPPED: "shipped",
  SHIPPED: "shipped",
  DELIVERED: "completed",
  CANCELLED: "completed",
};

export function resolveOrderView(params: URLSearchParams): OrderViewId {
  const view = params.get("view");
  if (view) {
    if (ORDER_VIEWS.some((v) => v.id === view)) return view as OrderViewId;
    if (LEGACY_ORDER_VIEW[view]) return LEGACY_ORDER_VIEW[view];
  }
  const status = params.get("status") as OrderStatus | null;
  if (status && LEGACY_STATUS_TO_VIEW[status]) {
    return LEGACY_STATUS_TO_VIEW[status]!;
  }
  return "all";
}

export function orderViewById(id: OrderViewId) {
  return ORDER_VIEWS.find((v) => v.id === id) ?? ORDER_VIEWS[0];
}
