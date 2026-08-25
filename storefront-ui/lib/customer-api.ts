import { normalizeCatalogProduct } from "@/lib/catalog";
import { fetchJson, preloadImages } from "@/lib/fetch-json";
import type { Product } from "@/types";

const API_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api";
const TOKEN_KEY = "yyekah-customer-token";
const REFRESH_KEY = "yyekah-customer-refresh";

export type CustomerProfile = {
  id: string;
  email: string | null;
  phone: string | null;
  name: string | null;
  emailVerified?: boolean;
  phoneVerified?: boolean;
  announceEmailOptIn?: boolean;
  addresses: CustomerAddress[];
};

export type CustomerAddress = {
  id: string;
  fullName: string;
  phone: string;
  addressLine1: string;
  addressLine2?: string | null;
  city: string;
  state: string;
  pincode: string;
  type: string;
  isDefault: boolean;
};

export type OrderTimelineEvent = {
  status: string;
  label: string;
  detail: string;
  at: string;
};

export type CustomerOrder = {
  id: string;
  orderNumber: string;
  status: string;
  email: string;
  phone: string | null;
  totalPaise: number;
  subtotalPaise: number;
  shippingPaise: number;
  discountPaise: number;
  paymentMethod?: string | null;
  paymentLabel?: string | null;
  refundStatus?: string;
  refundAmountPaise?: number | null;
  refundedAt?: string | null;
  invoiceUrl?: string | null;
  shippingName: string | null;
  shippingLine1: string | null;
  shippingLine2: string | null;
  shippingCity: string | null;
  shippingState: string | null;
  shippingPincode: string | null;
  trackingNumber: string | null;
  courier: string | null;
  createdAt: string;
  deliveredAt?: string | null;
  timeline?: OrderTimelineEvent[];
  items: {
    id?: string;
    productId?: string | null;
    productName: string;
    imageUrl?: string | null;
    size: string;
    quantity: number;
    unitPaise: number;
  }[];
};

let refreshInFlight: Promise<string | null> | null = null;

function authHeaders(): HeadersInit {
  const token =
    typeof window !== "undefined" ? localStorage.getItem(TOKEN_KEY) : null;
  return token
    ? { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }
    : { "Content-Type": "application/json" };
}

export function getStoredToken() {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(TOKEN_KEY);
}

export function getStoredRefreshToken() {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(REFRESH_KEY);
}

export function setStoredToken(token: string | null) {
  if (typeof window === "undefined") return;
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export function setStoredRefreshToken(token: string | null) {
  if (typeof window === "undefined") return;
  if (token) localStorage.setItem(REFRESH_KEY, token);
  else localStorage.removeItem(REFRESH_KEY);
}

export function clearStoredAuth() {
  setStoredToken(null);
  setStoredRefreshToken(null);
}

function storeTokenPair(accessToken: string, refreshToken?: string) {
  setStoredToken(accessToken);
  if (refreshToken) setStoredRefreshToken(refreshToken);
}

async function parseError(res: Response) {
  const err = await res.json().catch(() => ({}));
  const msg = Array.isArray(err.message)
    ? err.message.join(", ")
    : err.message || `Request failed (${res.status})`;
  throw new Error(msg);
}

/** Exchange refresh token for a new access (+ refresh) pair. */
export async function refreshAccessToken(): Promise<string | null> {
  const refresh = getStoredRefreshToken();
  if (!refresh) return null;
  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      try {
        const res = await fetch(`${API_URL}/auth/token/refresh`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ refreshToken: refresh }),
        });
        if (!res.ok) {
          clearStoredAuth();
          return null;
        }
        const data = (await res.json()) as {
          accessToken: string;
          refreshToken?: string;
        };
        storeTokenPair(data.accessToken, data.refreshToken || refresh);
        return data.accessToken;
      } catch {
        clearStoredAuth();
        return null;
      } finally {
        refreshInFlight = null;
      }
    })();
  }
  return refreshInFlight;
}

/** Authenticated fetch: on 401, refresh once and retry. */
export async function authedFetch(
  path: string,
  init?: RequestInit,
): Promise<Response> {
  const doFetch = () =>
    fetch(`${API_URL}${path}`, {
      ...init,
      headers: {
        ...authHeaders(),
        ...init?.headers,
      },
    });

  let res = await doFetch();
  if (res.status === 401 && getStoredRefreshToken()) {
    const next = await refreshAccessToken();
    if (next) res = await doFetch();
  }
  // If the refresh attempt still fails, force a consistent UX by
  // clearing auth and redirecting away from protected screens.
  if (res.status === 401 || res.status === 403) {
    clearStoredAuth();
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("yyekah-auth-unauthorized"));
    }
  }
  return res;
}

export async function requestOtp(input: { email?: string; phone?: string }) {
  const res = await fetch(`${API_URL}/auth/otp/request`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  if (!res.ok) await parseError(res);
  return res.json() as Promise<{
    ok: boolean;
    channel: string;
    destination: string;
    expiresInSec: number;
    devHint?: string;
  }>;
}

export async function verifyOtp(input: {
  email?: string;
  phone?: string;
  code: string;
}) {
  const res = await fetch(`${API_URL}/auth/otp/verify`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  if (!res.ok) await parseError(res);
  const data = (await res.json()) as {
    accessToken: string;
    refreshToken?: string;
    isNewUser?: boolean;
    user: {
      id: string;
      email: string | null;
      phone: string | null;
      name: string | null;
    };
  };
  storeTokenPair(data.accessToken, data.refreshToken);
  return data;
}

export async function fetchMe(): Promise<CustomerProfile> {
  const res = await authedFetch("/me");
  if (!res.ok) await parseError(res);
  return res.json();
}

export async function updateMe(body: {
  name?: string;
  email?: string;
  phone?: string;
  announceEmailOptIn?: boolean;
}): Promise<CustomerProfile> {
  const res = await authedFetch("/me", {
    method: "PATCH",
    body: JSON.stringify(body),
  });
  if (!res.ok) await parseError(res);
  return res.json();
}

export async function requestContactOtp(input: {
  email?: string;
  phone?: string;
}) {
  const res = await authedFetch("/me/contact/otp/request", {
    method: "POST",
    body: JSON.stringify(input),
  });
  if (!res.ok) await parseError(res);
  return res.json() as Promise<{
    ok: boolean;
    channel: string;
    destination: string;
    expiresInSec: number;
    devHint?: string;
  }>;
}

export async function verifyContactOtp(input: {
  email?: string;
  phone?: string;
  code: string;
}): Promise<CustomerProfile> {
  const res = await authedFetch("/me/contact/otp/verify", {
    method: "POST",
    body: JSON.stringify(input),
  });
  if (!res.ok) await parseError(res);
  return res.json();
}

export async function fetchMyOrders(): Promise<CustomerOrder[]> {
  const res = await authedFetch("/me/orders");
  if (!res.ok) await parseError(res);
  return res.json();
}

export async function fetchMyOrder(
  orderNumber: string,
): Promise<CustomerOrder> {
  const res = await authedFetch(
    `/me/orders/${encodeURIComponent(orderNumber)}`,
  );
  if (!res.ok) await parseError(res);
  return res.json();
}

export type SupportTicketCategory =
  | "RETURN_REFUND"
  | "CANCEL_ORDER"
  | "DAMAGED_ITEM"
  | "WRONG_ITEM"
  | "DELIVERY_ISSUE"
  | "PAYMENT_ISSUE"
  | "OTHER";

export type SupportTicketType = "RETURN" | "REFUND_REQUEST" | "SUPPORT";

export type ReturnReason =
  | "SIZE_FIT"
  | "DEFECT"
  | "WRONG_ITEM"
  | "NOT_AS_DESCRIBED"
  | "CHANGE_OF_MIND"
  | "WANT_EXCHANGE";

export type SupportTicket = {
  id: string;
  ticketNumber: string;
  type?: SupportTicketType;
  category: SupportTicketCategory;
  returnReason?: ReturnReason | null;
  status: string;
  message: string;
  shipByAt?: string | null;
  approvedAt?: string | null;
  refundAmountPaise?: number | null;
  createdAt: string;
  order?: { orderNumber: string; status: string };
  messages?: {
    id: string;
    authorKind: string;
    body: string;
    attachmentsJson?: { name: string; contentType: string; dataUrl: string }[] | null;
    emailedAt?: string | null;
    createdAt: string;
  }[];
  attachmentsJson?: { name: string; contentType: string; dataUrl: string }[] | null;
};

export type OrderEligibility = {
  canCancel: boolean;
  canReturn: boolean;
  returnBy: string | null;
  returnWindowDays: number;
  returnShipBackDays: number;
  deliveredAt: string | null;
  status: string;
  refundStatus: string;
};

export async function cancelMyOrder(
  orderNumber: string,
  reason?: string,
): Promise<CustomerOrder> {
  const res = await authedFetch(
    `/me/orders/${encodeURIComponent(orderNumber)}/cancel`,
    {
      method: "POST",
      body: JSON.stringify({ reason }),
    },
  );
  if (!res.ok) await parseError(res);
  return res.json();
}

export async function fetchOrderEligibility(
  orderNumber: string,
): Promise<OrderEligibility> {
  const res = await authedFetch(
    `/me/orders/${encodeURIComponent(orderNumber)}/eligibility`,
  );
  if (!res.ok) await parseError(res);
  return res.json();
}

export async function createOrderSupportTicket(
  orderNumber: string,
  body: {
    type: SupportTicketType;
    category?: SupportTicketCategory;
    returnReason?: ReturnReason;
    message: string;
    items?: { orderItemId: string; quantity: number }[];
    attachments?: { name: string; contentType: string; dataUrl: string }[];
  },
): Promise<SupportTicket> {
  const res = await authedFetch(
    `/me/orders/${encodeURIComponent(orderNumber)}/support`,
    {
      method: "POST",
      body: JSON.stringify(body),
    },
  );
  if (!res.ok) await parseError(res);
  return res.json();
}

export async function fetchOrderSupportTickets(
  orderNumber: string,
): Promise<SupportTicket[]> {
  const res = await authedFetch(
    `/me/orders/${encodeURIComponent(orderNumber)}/support`,
  );
  if (!res.ok) await parseError(res);
  return res.json();
}

export async function fetchMySupportTickets(): Promise<SupportTicket[]> {
  const res = await authedFetch("/me/support/tickets");
  if (!res.ok) await parseError(res);
  return res.json();
}

export async function replySupportTicket(
  ticketId: string,
  body: string,
): Promise<SupportTicket> {
  const res = await authedFetch(
    `/me/support/tickets/${encodeURIComponent(ticketId)}/reply`,
    {
      method: "POST",
      body: JSON.stringify({ body }),
    },
  );
  if (!res.ok) await parseError(res);
  return res.json();
}

export type PublicSale = {
  id: string;
  name: string;
  label: string;
  scope: string;
  target: string | null;
  percentOff: number;
  endsAt: string | null;
};

export async function fetchSales(): Promise<PublicSale[]> {
  try {
    const res = await fetch(`${API_URL}/promotions/sales`, {
      cache: "no-store",
    });
    if (!res.ok) return [];
    const data = (await res.json()) as PublicSale[];
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

export async function fetchMyAddresses(): Promise<CustomerAddress[]> {
  const res = await authedFetch("/me/addresses");
  if (!res.ok) await parseError(res);
  return res.json();
}

export async function saveAddress(
  body: Omit<CustomerAddress, "id"> & { id?: string },
): Promise<CustomerAddress> {
  const res = await authedFetch("/me/addresses", {
    method: "POST",
    body: JSON.stringify(body),
  });
  if (!res.ok) await parseError(res);
  return res.json();
}

export async function deleteAddress(id: string) {
  const res = await authedFetch(`/me/addresses/${id}`, {
    method: "DELETE",
  });
  if (!res.ok) await parseError(res);
  return res.json();
}

export async function fetchMyWishlist(): Promise<{
  productIds: string[];
  products: Product[];
}> {
  const res = await authedFetch("/me/wishlist");
  if (!res.ok) await parseError(res);
  const data = (await res.json()) as {
    productIds?: string[];
    products?: Parameters<typeof normalizeCatalogProduct>[0][];
  };
  const products = Array.isArray(data.products)
    ? data.products.map(normalizeCatalogProduct)
    : [];
  return {
    productIds: Array.isArray(data.productIds)
      ? data.productIds
      : products.map((p) => p.id),
    products,
  };
}

export async function syncMyWishlist(productIds: string[]) {
  const res = await authedFetch("/me/wishlist", {
    method: "PUT",
    body: JSON.stringify({ productIds }),
  });
  if (!res.ok) await parseError(res);
  return fetchMyWishlistFromPayload(await res.json());
}

export async function fetchMyCart(): Promise<{
  items: {
    productId: string;
    size: string;
    quantity: number;
    product: Product;
  }[];
}> {
  const res = await authedFetch("/me/cart");
  if (!res.ok) await parseError(res);
  return fetchMyCartFromPayload(await res.json());
}

export async function syncMyCart(
  items: { productId: string; size: string; quantity: number }[],
) {
  const res = await authedFetch("/me/cart", {
    method: "PUT",
    body: JSON.stringify({ items }),
  });
  if (!res.ok) await parseError(res);
  return fetchMyCartFromPayload(await res.json());
}

function fetchMyWishlistFromPayload(data: {
  productIds?: string[];
  products?: Parameters<typeof normalizeCatalogProduct>[0][];
}) {
  const products = Array.isArray(data.products)
    ? data.products.map(normalizeCatalogProduct)
    : [];
  return {
    productIds: Array.isArray(data.productIds)
      ? data.productIds
      : products.map((p) => p.id),
    products,
  };
}

function fetchMyCartFromPayload(data: {
  items?: {
    productId: string;
    size: string;
    quantity: number;
    product: Parameters<typeof normalizeCatalogProduct>[0];
  }[];
}) {
  const items = Array.isArray(data.items)
    ? data.items.map((line) => ({
        productId: line.productId,
        size: line.size,
        quantity: line.quantity,
        product: normalizeCatalogProduct(line.product),
      }))
    : [];
  return { items };
}

export async function fetchBootstrap() {
  return fetchJson<{
    announcement: string | null;
    freeShippingMinPaise: number;
    flatShippingPaise: number;
    supportEmail: string | null;
    supportPhone?: string | null;
    returnWindowDays?: number;
    returnShipBackDays?: number;
    gstin?: string | null;
    legalEntityName?: string | null;
    registeredAddress?: string | null;
    grievanceOfficerName?: string | null;
    grievanceOfficerDesignation?: string | null;
    grievanceOfficerEmail?: string | null;
    grievanceOfficerPhone?: string | null;
    paymentMethods?: string[];
    categories?: string[];
    collections?: string[];
  }>(`${API_URL}/storefront/bootstrap`, { cache: "no-store" });
}

export type MerchPayload = {
  homeFeatured: Product[];
  handpicked: Product[];
  originalsHighlight: Product[];
};

export async function fetchMerch(): Promise<MerchPayload | null> {
  const data = await fetchJson<{
    homeFeatured?: Parameters<typeof normalizeCatalogProduct>[0][];
    handpicked?: Parameters<typeof normalizeCatalogProduct>[0][];
    originalsHighlight?: Parameters<typeof normalizeCatalogProduct>[0][];
  }>(`${API_URL}/storefront/merch`, { cache: "no-store" });
  if (!data) return null;
  const mapList = (
    list: Parameters<typeof normalizeCatalogProduct>[0][] | undefined,
  ) => (Array.isArray(list) ? list.map(normalizeCatalogProduct) : []);
  const payload = {
    homeFeatured: mapList(data.homeFeatured),
    handpicked: mapList(data.handpicked),
    originalsHighlight: mapList(data.originalsHighlight),
  };
  preloadImages(
    payload.homeFeatured.flatMap((p) => p.images.slice(0, 2)),
  );
  return payload;
}

export async function fetchContentMap() {
  const data = await fetchJson<Record<string, string>>(`${API_URL}/content`, {
    cache: "no-store",
  });
  return data ?? {};
}

export type StorefrontBanner = {
  id: string;
  title: string;
  subtitle: string | null;
  imageUrl: string;
  ctaLabel: string | null;
  ctaHref: string | null;
  sortOrder: number;
};

export async function fetchBanners() {
  const list = await fetchJson<StorefrontBanner[]>(
    `${API_URL}/promotions/banners`,
    { cache: "no-store" },
  );
  const banners = Array.isArray(list) ? list : [];
  preloadImages(banners.map((b) => b.imageUrl));
  return banners;
}

export type PublicOffer = {
  code: string | null;
  label: string;
  type: "PERCENT" | "FIXED";
  value: number;
  minSubtotalPaise: number;
  autoApply: boolean;
  endsAt: string | null;
};

export async function fetchOffers() {
  try {
    const res = await fetch(`${API_URL}/promotions/offers`, {
      cache: "no-store",
    });
    if (!res.ok) return [] as PublicOffer[];
    return (await res.json()) as PublicOffer[];
  } catch {
    return [] as PublicOffer[];
  }
}

export type PromoQuote = {
  discountPaise: number;
  code: string | null;
  label: string | null;
  autoApplied: boolean;
};

export async function quotePromotion(
  subtotalPaise: number,
  code?: string | null,
): Promise<PromoQuote> {
  const res = await fetch(`${API_URL}/promotions/quote`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      subtotalPaise,
      code: code || undefined,
    }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(
      (err as { message?: string | string[] }).message
        ? Array.isArray((err as { message: string[] }).message)
          ? (err as { message: string[] }).message.join(", ")
          : String((err as { message: string }).message)
        : "Could not apply coupon",
    );
  }
  return res.json() as Promise<PromoQuote>;
}

