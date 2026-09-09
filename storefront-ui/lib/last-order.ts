import type { OrderDeliveryPack } from "@/components/order-delivery-packs";

/**
 * Minimal handoff between checkout → Razorpay → /payment/processing.
 * Do NOT store address, email, or full order PII here — confirmation loads
 * from authenticated GET /me/orders/:id.
 */

export type PendingPayment = {
  orderNumber: string;
  /** Razorpay confirm backup if webhook is slow */
  razorpay?: {
    orderId: string;
    paymentId: string;
    signature: string;
  };
};

export type ConfirmedOrderTimelineEvent = {
  status: string;
  label: string;
  detail: string;
  at: string;
};

/** In-memory / API shape for confirmation UI — not persisted to sessionStorage. */
export type ConfirmedOrder = {
  orderNumber: string;
  email: string;
  status?: string;
  createdAt?: string;
  paymentLabel?: string | null;
  totalPaise: number;
  subtotalPaise?: number;
  shippingPaise?: number;
  shippingListPaise?: number;
  shippingDiscountPaise?: number;
  discountPaise?: number;
  couponCode?: string | null;
  invoiceUrl?: string | null;
  estimatedDeliveryDays?: number | null;
  packs?: OrderDeliveryPack[];
  timeline?: ConfirmedOrderTimelineEvent[];
  items: {
    productId?: string | null;
    productName: string;
    imageUrl?: string | null;
    size: string;
    quantity: number;
    unitPaise: number;
    compareAtPaise?: number | null;
  }[];
  shipping: {
    name: string | null;
    line1: string | null;
    line2: string | null;
    city: string | null;
    state: string | null;
    pincode: string | null;
  };
};

const PENDING_KEY = "yyekah-pending-payment";
/** Legacy keys — cleared so old PII dumps don't linger. */
const LEGACY_ORDER_KEY = "yyekah-last-order";
const LEGACY_EMAIL_KEY = "yyekah-last-order-email";

function scrubLegacy() {
  if (typeof window === "undefined") return;
  sessionStorage.removeItem(LEGACY_ORDER_KEY);
  sessionStorage.removeItem(LEGACY_EMAIL_KEY);
}

export function savePendingPayment(pending: PendingPayment) {
  if (typeof window === "undefined") return;
  scrubLegacy();
  sessionStorage.setItem(
    PENDING_KEY,
    JSON.stringify({
      orderNumber: pending.orderNumber,
      ...(pending.razorpay ? { razorpay: pending.razorpay } : {}),
    } satisfies PendingPayment),
  );
}

export function readPendingPayment(
  orderNumber?: string | null,
): PendingPayment | null {
  if (typeof window === "undefined") return null;
  scrubLegacy();
  try {
    const raw = sessionStorage.getItem(PENDING_KEY);
    if (!raw) return null;
    const pending = JSON.parse(raw) as PendingPayment;
    if (!pending?.orderNumber) return null;
    if (orderNumber && pending.orderNumber !== orderNumber) return null;
    return {
      orderNumber: pending.orderNumber,
      razorpay: pending.razorpay,
    };
  } catch {
    return null;
  }
}

export function clearPendingPayment() {
  if (typeof window === "undefined") return;
  sessionStorage.removeItem(PENDING_KEY);
  scrubLegacy();
}

const PAID_HINT_PREFIX = "yyekah_paid:";

/** Lets confirmation skip a second “Confirming…” flash after processing succeeds. */
export function markOrderPaidHint(orderNumber: string) {
  if (typeof window === "undefined" || !orderNumber) return;
  try {
    sessionStorage.setItem(`${PAID_HINT_PREFIX}${orderNumber}`, "1");
  } catch {
    /* private mode */
  }
}

export function readOrderPaidHint(orderNumber: string) {
  if (typeof window === "undefined" || !orderNumber) return false;
  try {
    return sessionStorage.getItem(`${PAID_HINT_PREFIX}${orderNumber}`) === "1";
  } catch {
    return false;
  }
}

/** No-op — receipt is loaded via authenticated API only. */
export function saveConfirmedOrder(_order: ConfirmedOrder) {
  scrubLegacy();
}

/** Always null — use fetchMyOrder. */
export function readConfirmedOrder(
  _orderNumber?: string | null,
): ConfirmedOrder | null {
  scrubLegacy();
  return null;
}

export function readLastOrderEmail(): undefined {
  scrubLegacy();
  return undefined;
}
