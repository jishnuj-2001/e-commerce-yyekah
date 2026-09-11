export type StaffRole = "OWNER" | "ADMIN" | "OPS" | "VIEWER";

export type OrderStatus =
  | "PENDING_PAYMENT"
  | "PAID"
  | "CONFIRMED"
  | "CANCEL_REQUESTED"
  | "PACKED"
  | "PARTIALLY_SHIPPED"
  | "SHIPPED"
  | "DELIVERED"
  | "CANCELLED"
  | "FAILED_PAYMENT";

/** Display INR with exact paise (always 2 fraction digits). `n` is rupees. */
export function formatINR(n: number) {
  return formatMoney(n, "INR");
}

/** Display major-unit amount in the given ISO currency (defaults INR). */
export function formatMoney(n: number, currency = "INR") {
  const value = Number.isFinite(n) ? n : 0;
  const code = (currency || "INR").toUpperCase();
  try {
    return new Intl.NumberFormat(code === "INR" ? "en-IN" : "en", {
      style: "currency",
      currency: code,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value);
  } catch {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value);
  }
}

export function formatDate(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

export const STATUS_LABEL: Record<OrderStatus, string> = {
  PENDING_PAYMENT: "Awaiting payment",
  PAID: "Paid",
  CONFIRMED: "Confirmed",
  CANCEL_REQUESTED: "Cancel requested",
  PACKED: "Packed",
  PARTIALLY_SHIPPED: "Partially shipped",
  SHIPPED: "Shipped",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
  FAILED_PAYMENT: "Payment failed",
};

/** Pack badges — do not reuse order “Confirmed”; packs pick independently. */
export const PACK_STATUS_LABEL: Record<string, string> = {
  PLANNED: "To pick",
  PICKING: "Picking",
  PACKING: "Packing",
  PACKED: "Packed",
  LABELLED: "Labelled",
  SHIPPED: "Shipped",
  DELIVERED: "Delivered",
  EXCEPTION: "Failed",
  CANCELLED: "Cancelled",
};

export function packStatusLabel(status: string) {
  return PACK_STATUS_LABEL[status] || status;
}
