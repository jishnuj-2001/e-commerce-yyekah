import {
  clearStoredAuth,
  getStoredToken,
  refreshAccessToken,
} from "@/lib/customer-api";

const API_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api";

function notifyAuthUnauthorized() {
  clearStoredAuth();
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent("yyekah-auth-unauthorized"));
}

export function orderInvoiceUrl(orderNumber: string, email?: string) {
  const qs = email ? `?email=${encodeURIComponent(email)}` : "";
  return `${API_URL}/orders/${encodeURIComponent(orderNumber)}/invoice${qs}`;
}

export function myOrderInvoiceUrl(orderNumber: string) {
  return `${API_URL}/me/orders/${encodeURIComponent(orderNumber)}/invoice`;
}

export async function downloadOrderInvoice(
  orderNumber: string,
  opts?: { email?: string; authed?: boolean },
) {
  const url = opts?.authed
    ? myOrderInvoiceUrl(orderNumber)
    : orderInvoiceUrl(orderNumber, opts?.email);
  const headers: HeadersInit = {};
  if (opts?.authed) {
    const token = getStoredToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }
  let res = await fetch(url, { headers });
  if (res.status === 401 && opts?.authed) {
    const refreshed = await refreshAccessToken();
    if (refreshed) {
      const token = getStoredToken();
      if (token) headers.Authorization = `Bearer ${token}`;
      res = await fetch(url, { headers });
    }
  }
  if (res.status === 401 || res.status === 403) {
    if (opts?.authed) notifyAuthUnauthorized();
    throw new Error("Unauthorized");
  }
  if (!res.ok) throw new Error("Invoice not available yet");
  const blob = await res.blob();
  const href = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = href;
  a.download = `invoice-${orderNumber}.pdf`;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(href);
}

export type CheckoutSessionResponse =
  | {
      mockPaid: true;
      order: {
        orderNumber: string;
        email: string;
        totalPaise: number;
        subtotalPaise?: number;
        shippingPaise?: number;
        discountPaise?: number;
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
    }
  | {
      mockPaid: false;
      order: { orderNumber: string; email: string; totalPaise: number };
      razorpay: {
        keyId: string | null;
        orderId: string;
        amount: number;
        currency: string;
      };
    };

async function checkoutFetch(path: string, init?: RequestInit) {
  const doFetch = () => {
    const token = getStoredToken();
    return fetch(`${API_URL}${path}`, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...init?.headers,
      },
    });
  };

  let res = await doFetch();
  if (res.status === 401) {
    const next = await refreshAccessToken();
    if (next) res = await doFetch();
  }
  if (res.status === 401 || res.status === 403) {
    notifyAuthUnauthorized();
  }
  return res;
}

export async function createCheckoutSession(body: {
  items: { productId: string; size: string; quantity: number }[];
  email: string;
  phone?: string;
  couponCode?: string;
  shipping: {
    name: string;
    line1: string;
    line2?: string;
    city: string;
    state: string;
    pincode: string;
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
    });
  }
  return res.json();
}

export async function confirmRazorpayPayment(body: {
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
}) {
  const res = await fetch(`${API_URL}/payments/confirm`, {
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

export async function fetchOrder(orderNumber: string, email?: string) {
  if (!email) {
    throw new Error("Unauthorized");
  }
  const qs = `?email=${encodeURIComponent(email)}`;
  const res = await fetch(
    `${API_URL}/orders/${encodeURIComponent(orderNumber)}${qs}`,
  );
  if (res.status === 401 || res.status === 403) {
    throw new Error("Unauthorized");
  }
  if (!res.ok) throw new Error("Order not found");
  return res.json() as Promise<{
    orderNumber: string;
    email: string;
    status: string;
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

export function loadRazorpayScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof window === "undefined") {
      resolve(false);
      return;
    }
    if (window.Razorpay) {
      resolve(true);
      return;
    }
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}
