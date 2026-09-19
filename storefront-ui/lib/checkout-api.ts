import {
  API_CREDENTIALS,
  notifyAuthSessionExpired,
  refreshAccessToken,
} from "@/lib/customer-api";
import type { OrderDeliveryPack } from "@/components/order-delivery-packs";
import { getApiUrl } from "@/lib/runtime-config";

export function myOrderInvoiceUrl(orderNumber: string) {
  return `${getApiUrl()}/me/orders/${encodeURIComponent(orderNumber)}/invoice`;
}

export async function downloadOrderInvoice(
  orderNumber: string,
  _opts?: { email?: string; authed?: boolean },
) {
  const url = myOrderInvoiceUrl(orderNumber);
  const doFetch = () =>
    fetch(url, {
      ...API_CREDENTIALS,
    });
  let res = await doFetch();
  if (res.status === 401) {
    const refresh = await refreshAccessToken();
    if (refresh.ok) res = await doFetch();
    else if (refresh.expired) {
      notifyAuthSessionExpired();
      throw new Error("Sign in again to download your invoice");
    }
  }
  if (res.status === 401) {
    throw new Error("Could not download invoice");
  }
  if (!res.ok) {
    let message = "Could not download invoice";
    try {
      const body = (await res.json()) as { message?: string | string[] };
      const raw = body?.message;
      if (typeof raw === "string" && raw.trim()) message = raw;
      else if (Array.isArray(raw) && raw[0]) message = String(raw[0]);
    } catch {
      /* ignore non-JSON */
    }
    throw new Error(message);
  }
  const blob = await res.blob();
  const href = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = href;
  a.download = `YYEKAH-${orderNumber}-Invoice.pdf`;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(href);
}

export type CheckoutSessionOrder = {
  orderNumber: string;
  email: string;
  totalPaise: number;
  subtotalPaise?: number;
  shippingPaise?: number;
  shippingListPaise?: number;
  shippingDiscountPaise?: number;
  discountPaise?: number;
  couponCode?: string | null;
  estimatedDeliveryDays?: number | null;
  packs?: OrderDeliveryPack[];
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

export type CheckoutSessionResponse =
  | {
      mockPaid: true;
      order: CheckoutSessionOrder;
    }
  | {
      mockPaid: false;
      order: CheckoutSessionOrder;
      razorpay: {
        keyId: string | null;
        orderId: string;
        amount: number;
        currency: string;
      };
    };

async function checkoutFetch(path: string, init?: RequestInit) {
  const doFetch = () =>
    fetch(`${getApiUrl()}${path}`, {
      ...init,
      ...API_CREDENTIALS,
      headers: {
        "Content-Type": "application/json",
        ...init?.headers,
      },
    });

  let res = await doFetch();
  if (res.status === 401) {
    const refresh = await refreshAccessToken();
    if (refresh.ok) res = await doFetch();
  }
  return res;
}

export async function createCheckoutSession(body: {
  items: { productId: string; size: string; quantity: number }[];
  email: string;
  phone?: string;
  couponCode?: string;
  market?: string;
  currencyCode?: string;
  shipping: {
    name: string;
    line1: string;
    line2?: string;
    city: string;
    state: string;
    pincode: string;
    countryCode?: string;
  };
}): Promise<CheckoutSessionResponse> {
  const res = await checkoutFetch("/checkout/session", {
    method: "POST",
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    const msg = Array.isArray(err.message)
      ? err.message.join(", ")
      : err.message || `Checkout failed (${res.status})`;
    throw Object.assign(new Error(msg), {
      code: typeof err.code === "string" ? err.code : undefined,
      sku: err.sku,
      need: err.need,
      available: err.available,
      unavailable: err.unavailable,
    });
  }
  return res.json();
}

export type FulfillmentPlanPack = {
  sequence: number;
  label: string;
  warehouseId: string;
  warehouseCode: string;
  warehouseName: string;
  warehouseCity: string;
  fromPin: string;
  estimatedDays: number;
  shippingListPaise: number;
  shippingPaise: number;
  lines: {
    key: string;
    productId: string;
    productName: string;
    imageUrl?: string | null;
    size: string;
    quantity: number;
    unitPaise: number;
  }[];
};

export type FulfillmentPlanUnavailable = {
  key: string;
  productId: string;
  productName: string;
  imageUrl?: string | null;
  size: string;
  quantity: number;
  code: string;
  message: string;
  /** ATP when known (OOS / QTY_EXCEEDS_ATP). */
  available?: number;
};

export type FulfillmentPlan = {
  destPin: string;
  canCheckout: boolean;
  packs: FulfillmentPlanPack[];
  unavailable: FulfillmentPlanUnavailable[];
  subtotalPaise: number;
  discountPaise: number;
  afterDiscountPaise: number;
  shippingListPaise: number;
  shippingPaise: number;
  shippingDiscountPaise: number;
  totalPaise: number;
  freeShipping: boolean;
  packCount: number;
  message: string | null;
  couponCode?: string | null;
};

export function isTransientCheckoutError(err: unknown): boolean {
  if (err instanceof Error && err.name === "AbortError") return true;
  const msg = (err instanceof Error ? err.message : String(err ?? "")).toLowerCase();
  return (
    msg.includes("failed to fetch") ||
    msg.includes("network") ||
    msg.includes("load failed") ||
    msg.includes("abort")
  );
}

export function friendlyFulfillmentError(err: unknown): string {
  if (isTransientCheckoutError(err)) {
    return "Couldn’t check delivery. Try again.";
  }
  const raw = err instanceof Error ? err.message : String(err ?? "");
  return raw.trim() || "Could not plan delivery";
}

export async function fetchFulfillmentPlan(body: {
  items: { productId: string; size: string; quantity: number }[];
  pincode: string;
  countryCode?: string;
  couponCode?: string;
  market?: string;
}): Promise<FulfillmentPlan> {
  const res = await checkoutFetch("/checkout/fulfillment-plan", {
    method: "POST",
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    const msg = Array.isArray(err.message)
      ? err.message.join(", ")
      : err.message || `Could not plan delivery (${res.status})`;
    throw new Error(msg);
  }
  return res.json();
}

export async function confirmRazorpayPayment(body: {
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
  orderNumber?: string;
}) {
  const res = await fetch(`${getApiUrl()}/payments/confirm`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    orderNumber?: string;
    status?: string;
    error?: string;
    message?: string | string[];
  };
  if (!res.ok) {
    const msg = Array.isArray(data.message)
      ? data.message.join(", ")
      : data.message || data.error || "Payment confirmation failed";
    throw new Error(msg);
  }
  return data as {
    ok: boolean;
    orderNumber?: string;
    status?: string;
    error?: string;
  };
}

/** Ask server to mark PAID if Razorpay already captured (webhook/confirm miss). */
export async function settleRazorpayPayment(body: {
  orderNumber?: string;
  razorpayOrderId?: string;
}) {
  const res = await checkoutFetch("/payments/settle", {
    method: "POST",
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    pending?: boolean;
    alreadyPaid?: boolean;
    orderNumber?: string;
    status?: string;
    message?: string | string[];
    error?: string;
  };
  if (!res.ok) {
    const msg = Array.isArray(data.message)
      ? data.message.join(", ")
      : data.message || data.error || "Could not settle payment";
    throw new Error(msg);
  }
  return data;
}

/** Release reserved stock when Checkout is dismissed or confirm fails. */
export async function cancelRazorpayPayment(body: {
  razorpayOrderId?: string;
  orderNumber?: string;
}) {
  const res = await checkoutFetch("/payments/cancel", {
    method: "POST",
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || "Could not cancel payment hold");
  }
  return res.json() as Promise<{
    ok: boolean;
    cancelled?: boolean;
    alreadyCancelled?: boolean;
    alreadyPaid?: boolean;
    orderNumber?: string;
  }>;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => {
      open: () => void;
      on: (event: string, cb: (r: unknown) => void) => void;
    };
  }
}

const RAZORPAY_SCRIPT_SRC = "https://checkout.razorpay.com/v1/checkout.js";
let razorpayScriptPromise: Promise<boolean> | null = null;

export function loadRazorpayScript(): Promise<boolean> {
  if (typeof window === "undefined") return Promise.resolve(false);
  if (window.Razorpay) return Promise.resolve(true);
  if (razorpayScriptPromise) return razorpayScriptPromise;

  razorpayScriptPromise = new Promise((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${RAZORPAY_SCRIPT_SRC}"]`,
    );
    const finish = (ok: boolean) => {
      if (!ok) razorpayScriptPromise = null;
      resolve(ok);
    };
    if (existing) {
      if (window.Razorpay) {
        finish(true);
        return;
      }
      existing.addEventListener("load", () => finish(true), { once: true });
      existing.addEventListener(
        "error",
        () => finish(false),
        { once: true },
      );
      return;
    }
    const script = document.createElement("script");
    script.src = RAZORPAY_SCRIPT_SRC;
    script.async = true;
    script.onload = () => finish(true);
    script.onerror = () => finish(false);
    document.body.appendChild(script);
  });
  return razorpayScriptPromise;
}
