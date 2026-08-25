export type ConfirmedOrder = {
  orderNumber: string;
  email: string;
  status?: string;
  totalPaise: number;
  subtotalPaise?: number;
  shippingPaise?: number;
  discountPaise?: number;
  invoiceUrl?: string | null;
  items: {
    productId?: string | null;
    productName: string;
    imageUrl?: string | null;
    size: string;
    quantity: number;
    unitPaise: number;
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

/** Stashed while we wait for webhook / confirm to mark PAID */
export type PendingPayment = {
  orderNumber: string;
  email: string;
  totalPaise: number;
  items: ConfirmedOrder["items"];
  shipping: ConfirmedOrder["shipping"];
  razorpay?: {
    orderId: string;
    paymentId: string;
    signature: string;
  };
};

const KEY = "yyekah-last-order";
const EMAIL_KEY = "yyekah-last-order-email";
const PENDING_KEY = "yyekah-pending-payment";

export function saveConfirmedOrder(order: ConfirmedOrder) {
  if (typeof window === "undefined") return;
  sessionStorage.setItem(KEY, JSON.stringify(order));
  sessionStorage.setItem(EMAIL_KEY, order.email);
}

export function readConfirmedOrder(
  orderNumber?: string | null,
): ConfirmedOrder | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    const order = JSON.parse(raw) as ConfirmedOrder;
    if (orderNumber && order.orderNumber !== orderNumber) return null;
    return order;
  } catch {
    return null;
  }
}

export function readLastOrderEmail() {
  if (typeof window === "undefined") return undefined;
  return sessionStorage.getItem(EMAIL_KEY) || undefined;
}

export function savePendingPayment(pending: PendingPayment) {
  if (typeof window === "undefined") return;
  sessionStorage.setItem(PENDING_KEY, JSON.stringify(pending));
  sessionStorage.setItem(EMAIL_KEY, pending.email);
}

export function readPendingPayment(
  orderNumber?: string | null,
): PendingPayment | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(PENDING_KEY);
    if (!raw) return null;
    const pending = JSON.parse(raw) as PendingPayment;
    if (orderNumber && pending.orderNumber !== orderNumber) return null;
    return pending;
  } catch {
    return null;
  }
}

export function clearPendingPayment() {
  if (typeof window === "undefined") return;
  sessionStorage.removeItem(PENDING_KEY);
}
