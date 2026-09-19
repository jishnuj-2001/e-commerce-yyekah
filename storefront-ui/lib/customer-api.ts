import { normalizeCatalogProduct } from "@/lib/catalog";
import { fetchJson, preloadImages } from "@/lib/fetch-json";
import { setRuntimeStorefrontTestAuth } from "@/lib/cognito-customer";
import type { OrderDeliveryPack } from "@/components/order-delivery-packs";
import { CUSTOMER_IMAGE_MAX_COUNT } from "@/lib/customer-upload";
import type { OtpEmailQuota } from "@/lib/signin-messages";
import type { Product } from "@/types";
import { getApiUrl } from "@/lib/runtime-config";

/** Send HttpOnly session cookies on API requests (storefront ↔ backend). */
export const API_CREDENTIALS = { credentials: "include" as RequestCredentials };

const LEGACY_TOKEN_KEY = "yyekah-customer-token";
const LEGACY_REFRESH_KEY = "yyekah-customer-refresh";

export type CustomerProfile = {
  id: string;
  email: string | null;
  phone: string | null;
  name: string | null;
  emailVerified?: boolean;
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
  /** ISO 3166-1 alpha-2 */
  countryCode?: string;
  type: string;
  isDefault: boolean;
};

export type OrderTimelineEvent = {
  status: string;
  label: string;
  detail: string;
  at: string;
};

export type CustomerShipmentScan = {
  status: string;
  statusType: string | null;
  location: string | null;
  instructions: string | null;
  at: string;
  source: string;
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
  shippingListPaise?: number;
  shippingDiscountPaise?: number;
  discountPaise: number;
  paymentMethod?: string | null;
  paymentLabel?: string | null;
  refundStatus?: string;
  refundAmountPaise?: number | null;
  refundedAt?: string | null;
  /** Ops / return refund tickets with coupon-aware breakup. */
  refunds?: {
    id: string;
    ticketNumber: string;
    type?: "RETURN" | "REFUND_REQUEST" | "SUPPORT";
    category?: string | null;
    refundSource?:
      | "CANCEL"
      | "RETURN"
      | "PACK_FAIL"
      | "SHORT_PICK"
      | "RTO"
      | "OTHER"
      | null;
    status: string;
    refundAmountPaise?: number | null;
    breakup?: {
      packLabel?: string;
      couponCode?: string | null;
      merchandiseGrossPaise?: number;
      discountSharePaise?: number;
      merchandiseNetPaise?: number;
      shippingPaise?: number;
      totalPaise?: number;
      lines?: {
        productName: string;
        size: string;
        quantity: number;
        unitPaise: number;
        lineGrossPaise: number;
        discountSharePaise: number;
        lineNetPaise: number;
      }[];
    } | null;
    message?: string;
    createdAt?: string;
  }[];
  invoiceUrl?: string | null;
  shippingName: string | null;
  shippingLine1: string | null;
  shippingLine2: string | null;
  shippingCity: string | null;
  shippingState: string | null;
  shippingPincode: string | null;
  trackingNumber: string | null;
  courier: string | null;
  trackingUrl?: string | null;
  estimatedDeliveryDays?: number | null;
  packs?: OrderDeliveryPack[];
  couponCode?: string | null;
  timeline?: OrderTimelineEvent[];
  scans?: CustomerShipmentScan[];
  createdAt: string;
  paidAt?: string | null;
  deliveredAt?: string | null;
  items: {
    id?: string;
    productId?: string | null;
    productName: string;
    imageUrl?: string | null;
    size: string;
    quantity: number;
    unitPaise: number;
    compareAtPaise?: number | null;
  }[];
};

let refreshInFlight: Promise<{ ok: boolean; expired: boolean }> | null = null;

function jsonHeaders(): HeadersInit {
  return { "Content-Type": "application/json" };
}

function clearLegacyTokenStorage() {
  if (typeof window === "undefined") return;
  localStorage.removeItem(LEGACY_TOKEN_KEY);
  localStorage.removeItem(LEGACY_REFRESH_KEY);
}

/** Session lives in HttpOnly cookies — not readable from JS. */
export function getStoredToken() {
  return null;
}

export function getStoredRefreshToken() {
  return null;
}

export function setStoredToken(_token: string | null) {
  /* no-op — cookies only */
}

export function setStoredRefreshToken(_token: string | null) {
  /* no-op — cookies only */
}

export function clearStoredAuth() {
  clearLegacyTokenStorage();
  if (typeof window === "undefined") return;
  void fetch(`${getApiUrl()}/auth/logout`, {
    method: "POST",
    ...API_CREDENTIALS,
  }).catch(() => {});
}

/** Routes that require a signed-in customer session. */
export function isAccountPath(pathname: string): boolean {
  return pathname === "/account" || pathname.startsWith("/account/");
}

let expiryUiArmed = false;

function resetExpiryUiGate() {
  expiryUiArmed = false;
}

/** Clear session and show expiry UI once — not for anonymous /me probes. */
export function notifyAuthSessionExpired() {
  clearStoredAuth();
  if (typeof window === "undefined") return;
  if (expiryUiArmed) return;
  expiryUiArmed = true;
  window.dispatchEvent(new CustomEvent("yyekah-auth-unauthorized"));
}

type SessionAwareResponse = Response & { sessionExpired?: boolean };

async function parseError(res: Response): Promise<never> {
  const err = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  const rawMessage = err.message;
  const msg = Array.isArray(rawMessage)
    ? rawMessage.join(", ")
    : typeof rawMessage === "string"
      ? rawMessage
      : `Request failed (${res.status})`;
  throw Object.assign(new Error(msg), {
    status: res.status,
    code: typeof err.code === "string" ? err.code : undefined,
    remaining:
      typeof err.remaining === "number" ? err.remaining : undefined,
    remainingHour:
      typeof err.remainingHour === "number" ? err.remainingHour : undefined,
    remainingDay:
      typeof err.remainingDay === "number" ? err.remainingDay : undefined,
    retryAfterSec:
      typeof err.retryAfterSec === "number" ? err.retryAfterSec : undefined,
    limit: err.limit === "hour" || err.limit === "day" ? err.limit : undefined,
    sessionExpired: Boolean((res as SessionAwareResponse).sessionExpired),
  });
}

/** Refresh access cookie using HttpOnly refresh cookie. */
export async function refreshAccessToken(): Promise<{
  ok: boolean;
  expired: boolean;
}> {
  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      try {
        const res = await fetch(`${getApiUrl()}/auth/token/refresh`, {
          method: "POST",
          headers: jsonHeaders(),
          ...API_CREDENTIALS,
        });
        if (res.ok) return { ok: true, expired: false };
        // 401: no/invalid refresh cookie. 403 is CSRF/origin, not a dead session.
        if (res.status === 401) {
          return { ok: false, expired: true };
        }
        return { ok: false, expired: false };
      } catch {
        return { ok: false, expired: false };
      } finally {
        refreshInFlight = null;
      }
    })();
  }
  return refreshInFlight;
}

export type AuthedFetchInit = RequestInit & {
  /** Session-ended overlay. Off for hydrate probes — guests always 401 /me. */
  notifyOnExpired?: boolean;
};

/** Authenticated fetch: on 401, refresh once and retry. */
export async function authedFetch(
  path: string,
  init?: AuthedFetchInit,
): Promise<Response> {
  const { notifyOnExpired = true, ...req } = init ?? {};
  const doFetch = () =>
    fetch(`${getApiUrl()}${path}`, {
      ...req,
      ...API_CREDENTIALS,
      headers: {
        ...jsonHeaders(),
        ...req.headers,
      },
    });

  let res = await doFetch();
  if (res.status === 401) {
    const refresh = await refreshAccessToken();
    if (refresh.ok) {
      res = await doFetch();
    } else {
      const expired = refresh.expired;
      if (expired && notifyOnExpired) notifyAuthSessionExpired();
      return Object.assign(res, {
        sessionExpired: expired,
      }) as SessionAwareResponse;
    }
  }
  return res;
}

export async function requestOtp(input: { email?: string; phone?: string }) {
  const res = await fetch(`${getApiUrl()}/auth/otp/request`, {
    method: "POST",
    headers: jsonHeaders(),
    ...API_CREDENTIALS,
    body: JSON.stringify(input),
  });
  if (!res.ok) await parseError(res);
  return res.json() as Promise<{
    ok: boolean;
    channel: string;
    destination: string;
    expiresInSec: number;
    emailed?: boolean;
    delivery?: "resend" | "mock" | "skipped" | "msg91" | "brevo";
    testMode?: boolean;
    devHint?: string;
    quota?: OtpEmailQuota;
  }>;
}

export async function peekOtpQuota(email: string) {
  const res = await fetch(`${getApiUrl()}/auth/otp/quota`, {
    method: "POST",
    headers: jsonHeaders(),
    ...API_CREDENTIALS,
    body: JSON.stringify({ email }),
  });
  if (!res.ok) await parseError(res);
  return res.json() as Promise<OtpEmailQuota>;
}

/** Log a confirmed OTP email send (Brevo accepted), then return remaining quota. */
export async function recordOtpEmailSent(email: string) {
  const res = await fetch(`${getApiUrl()}/auth/otp/sent`, {
    method: "POST",
    headers: jsonHeaders(),
    ...API_CREDENTIALS,
    body: JSON.stringify({ email }),
  });
  if (!res.ok) await parseError(res);
  return res.json() as Promise<OtpEmailQuota>;
}

export async function verifyOtp(input: {
  email?: string;
  phone?: string;
  code: string;
}) {
  clearLegacyTokenStorage();
  const res = await fetch(`${getApiUrl()}/auth/otp/verify`, {
    method: "POST",
    headers: jsonHeaders(),
    ...API_CREDENTIALS,
    body: JSON.stringify(input),
  });
  if (!res.ok) await parseError(res);
  resetExpiryUiGate();
  const data = (await res.json()) as {
    isNewUser?: boolean;
    user: {
      id: string;
      email: string | null;
      phone: string | null;
      name: string | null;
    };
  };
  return {
    isNewUser: data.isNewUser,
    user: data.user,
    accessToken: "",
  };
}

export async function completeCognitoLogin(input: {
  idToken: string;
  refreshToken?: string;
}) {
  clearLegacyTokenStorage();
  const res = await fetch(`${getApiUrl()}/auth/cognito/complete`, {
    method: "POST",
    headers: jsonHeaders(),
    ...API_CREDENTIALS,
    body: JSON.stringify(input),
  });
  if (!res.ok) await parseError(res);
  resetExpiryUiGate();
  const data = (await res.json()) as {
    isNewUser?: boolean;
    user: {
      id: string;
      email: string | null;
      phone: string | null;
      name: string | null;
    };
  };
  return { isNewUser: data.isNewUser, user: data.user };
}

export async function fetchMe(): Promise<CustomerProfile> {
  const res = await authedFetch("/me", { notifyOnExpired: false });
  if (!res.ok) await parseError(res);
  return res.json();
}

export async function submitProductInterest(body: {
  productId: string;
  size?: string;
  variantId?: string;
  collectionId?: string;
  note?: string;
}) {
  const res = await authedFetch("/interest", {
    method: "POST",
    body: JSON.stringify(body),
  });
  if (!res.ok) await parseError(res);
  return res.json() as Promise<{ alreadySubmitted?: boolean }>;
}

export type ProductQuestionItem = {
  id: string;
  displayName: string;
  body: string;
  status: string;
  createdAt: string;
  answer: { body: string; createdAt: string } | null;
};

export async function submitProductQuestion(
  productId: string,
  body: string,
): Promise<ProductQuestionItem> {
  const res = await authedFetch(
    `/me/products/${encodeURIComponent(productId)}/questions`,
    {
      method: "POST",
      body: JSON.stringify({ body }),
    },
  );
  if (!res.ok) await parseError(res);
  return res.json() as Promise<ProductQuestionItem>;
}

export type MyProductQuestion = {
  id: string;
  productId: string;
  product: { id: string; name: string; slug: string };
  displayName: string;
  body: string;
  status: "OPEN" | "ANSWERED" | string;
  createdAt: string;
  href: string;
  answer: { body: string; createdAt: string } | null;
};

export async function fetchMyQuestions(
  productId?: string,
): Promise<MyProductQuestion[]> {
  const q = new URLSearchParams();
  if (productId) q.set("productId", productId);
  q.set("pageSize", "30");
  const suffix = q.toString() ? `?${q}` : "";
  const res = await authedFetch(`/me/questions${suffix}`);
  if (!res.ok) await parseError(res);
  const data = (await res.json()) as { items?: MyProductQuestion[] };
  return Array.isArray(data.items) ? data.items : [];
}

export type ProductReviewCreated = {
  id: string;
  authorName: string;
  rating: number;
  title: string | null;
  body: string;
  verified: boolean;
  createdAt: string;
  images: { url: string; alt?: string | null }[];
};

export async function fetchReviewedProductIds(): Promise<string[]> {
  const res = await authedFetch("/me/products/reviewed-ids");
  if (!res.ok) await parseError(res);
  const data = (await res.json()) as { productIds?: string[] };
  return Array.isArray(data.productIds) ? data.productIds : [];
}

export async function createProductReview(
  productId: string,
  body: {
    rating: number;
    title?: string;
    body: string;
    orderNumber?: string;
    images?: { url: string; alt?: string }[];
  },
): Promise<ProductReviewCreated> {
  const res = await authedFetch(
    `/me/products/${encodeURIComponent(productId)}/reviews`,
    {
      method: "POST",
      body: JSON.stringify(body),
    },
  );
  if (!res.ok) await parseError(res);
  return res.json() as Promise<ProductReviewCreated>;
}

/** Presign S3 (or mock) upload for review photos. Returns null if unavailable. */
export async function presignCustomerMedia(body: {
  contentType: string;
  filename?: string;
  contentLength?: number;
}): Promise<{
  publicUrl: string;
  uploadUrl: string | null;
  mock?: boolean;
  message?: string;
} | null> {
  try {
    const res = await authedFetch("/me/media/presign", {
      method: "POST",
      body: JSON.stringify(body),
    });
    if (!res.ok) return null;
    return (await res.json()) as {
      publicUrl: string;
      uploadUrl: string | null;
      mock?: boolean;
      message?: string;
    };
  } catch {
    return null;
  }
}

export async function uploadReviewImages(
  files: File[],
): Promise<{ url: string; alt?: string }[]> {
  const out: { url: string; alt?: string }[] = [];
  for (const file of files.slice(0, CUSTOMER_IMAGE_MAX_COUNT)) {
    const presign = await presignCustomerMedia({
      contentType: file.type || "image/jpeg",
      filename: file.name,
      contentLength: file.size,
    });
    if (!presign?.publicUrl) continue;
    if (presign.uploadUrl) {
      const put = await fetch(presign.uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": file.type || "image/jpeg" },
        body: file,
      });
      if (!put.ok) continue;
    } else if (presign.mock) {
      // No real bucket — skip attaching (backend requires https URLs).
      continue;
    }
    out.push({ url: presign.publicUrl, alt: file.name });
  }
  return out;
}

export async function uploadCustomerAttachments(
  files: File[],
): Promise<{ name: string; contentType: string; url: string }[]> {
  const images = await uploadReviewImages(files);
  return images.map((img, i) => ({
    name: files[i]?.name || img.alt || "photo",
    contentType: files[i]?.type || "image/jpeg",
    url: img.url,
  }));
}

export function attachmentSrc(a: {
  url?: string;
  dataUrl?: string;
  contentType?: string;
}): string | null {
  const v = (a.url || a.dataUrl || "").trim();
  if (/^https:\/\//i.test(v)) return v;
  if (/^data:image\/(jpeg|jpg|png|webp|gif)/i.test(v)) return v;
  return null;
}

export type ProductInterestRow = {
  id: string;
  productId: string;
  size: string | null;
  variantId: string | null;
  createdAt: string;
};

export async function fetchMyProductInterests(
  productId?: string,
): Promise<ProductInterestRow[]> {
  const qs = productId
    ? `?productId=${encodeURIComponent(productId)}`
    : "";
  const res = await authedFetch(`/interest/mine${qs}`);
  if (res.status === 401) return [];
  if (!res.ok) return [];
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
    emailed?: boolean;
    delivery?: "resend" | "mock" | "skipped" | "msg91";
    testMode?: boolean;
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

export type EngagementHints = {
  review: {
    productId: string;
    productName: string;
    productSlug: string;
    orderNumber: string;
  } | null;
};

export async function fetchEngagementHints(): Promise<EngagementHints> {
  const res = await authedFetch("/me/hints", { notifyOnExpired: false });
  if (!res.ok) return { review: null };
  return res.json();
}

export async function fetchMyOrder(
  orderNumber: string,
): Promise<CustomerOrder> {
  const res = await authedFetch(
    `/me/orders/${encodeURIComponent(orderNumber)}`,
  );
  if (!res.ok) await parseError(res);
  const raw = await res.json();
  return normalizeCustomerOrder(raw);
}

/** Map toPublicOrder (nested shipping) → CustomerOrder flat shipping fields. */
function normalizeCustomerOrder(raw: Record<string, unknown>): CustomerOrder {
  const shipping = raw.shipping as
    | {
        name?: string | null;
        line1?: string | null;
        line2?: string | null;
        city?: string | null;
        state?: string | null;
        pincode?: string | null;
      }
    | undefined;

  return {
    ...(raw as unknown as CustomerOrder),
    shippingName:
      (raw.shippingName as string | null | undefined) ?? shipping?.name ?? null,
    shippingLine1:
      (raw.shippingLine1 as string | null | undefined) ?? shipping?.line1 ?? null,
    shippingLine2:
      (raw.shippingLine2 as string | null | undefined) ?? shipping?.line2 ?? null,
    shippingCity:
      (raw.shippingCity as string | null | undefined) ?? shipping?.city ?? null,
    shippingState:
      (raw.shippingState as string | null | undefined) ?? shipping?.state ?? null,
    shippingPincode:
      (raw.shippingPincode as string | null | undefined) ??
      shipping?.pincode ??
      null,
    paidAt: raw.paidAt != null ? String(raw.paidAt) : null,
  };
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
  receivedAt?: string | null;
  inspectedAt?: string | null;
  returnLabelAwb?: string | null;
  refundAmountPaise?: number | null;
  rvpStatus?: string | null;
  canCancelReturn?: boolean;
  createdAt: string;
  order?: { orderNumber: string; status: string };
  messages?: {
    id: string;
    authorKind: string;
    body: string;
    attachmentsJson?: { name: string; contentType: string; dataUrl?: string; url?: string }[] | null;
    emailedAt?: string | null;
    createdAt: string;
  }[];
  attachmentsJson?: { name: string; contentType: string; dataUrl?: string; url?: string }[] | null;
};

export type ReverseMode = "RVP" | "SELF_SHIP" | "DISABLED";

export type OrderEligibility = {
  canCancel: boolean;
  canCancelReason: string | null;
  /** True when cancel is a request (paid) vs auto-release (unpaid). */
  cancelRequiresSupport: boolean;
  canReturn: boolean;
  canReturnReason: string | null;
  canOpenSupport?: boolean;
  returnBy: string | null;
  returnWindowDays: number;
  returnShipBackDays: number;
  reverseMode?: ReverseMode;
  reversePickupFeeMinor?: number;
  freeReturnReasons?: ReturnReason[];
  estimatedReverseFeePaise?: number | null;
  deliveredAt: string | null;
  status: string;
  refundStatus: string;
  marketId?: string | null;
  cancelPending?: boolean;
  returnPending?: boolean;
  refundPending?: boolean;
  serialReturner?: boolean;
  exchangePreferred?: boolean;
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
  return normalizeCustomerOrder(await res.json());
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
    attachments?: { name: string; contentType: string; dataUrl?: string; url?: string }[];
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

export async function cancelReturnTicket(
  ticketId: string,
): Promise<SupportTicket> {
  const res = await authedFetch(
    `/me/support/tickets/${encodeURIComponent(ticketId)}/cancel-return`,
    { method: "POST", body: JSON.stringify({}) },
  );
  if (!res.ok) await parseError(res);
  return res.json();
}

export async function submitSelfShipTracking(
  ticketId: string,
  trackingNumber: string,
): Promise<SupportTicket> {
  const res = await authedFetch(
    `/me/support/tickets/${encodeURIComponent(ticketId)}/self-ship-tracking`,
    {
      method: "POST",
      body: JSON.stringify({ trackingNumber }),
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
    const res = await fetch(`${getApiUrl()}/promotions/sales`, {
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

type BootstrapPayload = {
  announcement: string | null;
  freeShippingMinPaise: number;
  flatShippingPaise: number;
  supportEmail: string | null;
  supportPhone?: string | null;
  returnWindowDays?: number;
  returnShipBackDays?: number;
  reverseMode?: ReverseMode;
  returnsEnabled?: boolean;
  exchangePreferred?: boolean;
  reversePickupFeeMinor?: number;
  gstin?: string | null;
  legalEntityName?: string | null;
  registeredAddress?: string | null;
  grievanceOfficerName?: string | null;
  grievanceOfficerDesignation?: string | null;
  grievanceOfficerEmail?: string | null;
  grievanceOfficerPhone?: string | null;
  paymentMethods?: string[];
  collectionOptions?: { value: string; label: string }[];
  categories?: string[];
  collections?: string[];
  aboutBody?: string | null;
  brandAccent?: string | null;
  brandBackground?: string | null;
  storeName?: string | null;
  maintenanceMode?: boolean;
  checkoutPaused?: boolean;
  showInterestEnabled?: boolean;
  reviewsEnabled?: boolean;
  cookieBannerEnabled?: boolean;
  storefrontTestAuth?: boolean;
  navJson?: unknown;
};

const BOOTSTRAP_CACHE_TTL_MS = 30_000;
let bootstrapInflight: Promise<BootstrapPayload> | null = null;
let bootstrapCache: { at: number; data: BootstrapPayload } | null = null;

export async function fetchBootstrap() {
  const now = Date.now();
  if (
    bootstrapCache &&
    now - bootstrapCache.at < BOOTSTRAP_CACHE_TTL_MS
  ) {
    return bootstrapCache.data;
  }
  if (bootstrapInflight) return bootstrapInflight;

  bootstrapInflight = fetchJson<BootstrapPayload>(
    `${getApiUrl()}/storefront/bootstrap`,
    { cache: "no-store" },
  )
    .then((data) => {
      if (!data) {
        throw new Error("Bootstrap unavailable");
      }
      if (typeof data.storefrontTestAuth === "boolean") {
        setRuntimeStorefrontTestAuth(data.storefrontTestAuth);
      }
      bootstrapCache = { at: Date.now(), data };
      return data;
    })
    .finally(() => {
      bootstrapInflight = null;
    });

  return bootstrapInflight;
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
  }>(`${getApiUrl()}/storefront/merch`, { cache: "no-store", timeoutMs: 20_000 });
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
  const data = await fetchJson<Record<string, string>>(`${getApiUrl()}/content`, {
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
    `${getApiUrl()}/promotions/banners`,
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
  appliesTo?: "ALL" | "COLLECTION" | "PRODUCTS" | "CUSTOMERS";
  marketId?: string | null;
  shopHref?: string;
};

export async function fetchOffers(ctx?: { marketId?: string }) {
  try {
    const qs = new URLSearchParams();
    if (ctx?.marketId) qs.set("marketId", ctx.marketId);
    const suffix = qs.toString();
    const res = await fetch(
      `${getApiUrl()}/promotions/offers${suffix ? `?${suffix}` : ""}`,
      { cache: "no-store", ...API_CREDENTIALS },
    );
    if (!res.ok) return [] as PublicOffer[];
    return (await res.json()) as PublicOffer[];
  } catch {
    return [] as PublicOffer[];
  }
}

export type PromoNearMiss = {
  label: string | null;
  value: number;
  needPaise: number;
  appliesTo: "ALL" | "COLLECTION" | "PRODUCTS" | "CUSTOMERS";
  qualifyingSubtotalPaise: number;
};

export type PromoQuote = {
  discountPaise: number;
  code: string | null;
  label: string | null;
  autoApplied: boolean;
  appliesTo: "ALL" | "COLLECTION" | "PRODUCTS" | "CUSTOMERS" | null;
  value: number | null;
  qualifyingProductIds: string[];
  qualifyingSubtotalPaise: number;
  nearMiss: PromoNearMiss | null;
};

export async function quotePromotion(
  items: { productId: string; size: string; quantity: number }[],
  marketHandle?: string,
): Promise<PromoQuote> {
  const qs = marketHandle
    ? `?market=${encodeURIComponent(marketHandle)}`
    : "";
  const res = await fetch(`${getApiUrl()}/promotions/quote${qs}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    ...API_CREDENTIALS,
    body: JSON.stringify({ items }),
  });
  if (!res.ok) {
    return {
      discountPaise: 0,
      code: null,
      label: null,
      autoApplied: false,
      appliesTo: null,
      value: null,
      qualifyingProductIds: [],
      qualifyingSubtotalPaise: 0,
      nearMiss: null,
    };
  }
  const data = (await res.json()) as PromoQuote;
  const near = data.nearMiss;
  return {
    discountPaise: data.discountPaise ?? 0,
    code: data.code ?? null,
    label: data.label ?? null,
    autoApplied: Boolean(data.autoApplied),
    appliesTo: data.appliesTo ?? null,
    value: data.value ?? null,
    qualifyingProductIds: Array.isArray(data.qualifyingProductIds)
      ? data.qualifyingProductIds
      : [],
    qualifyingSubtotalPaise: data.qualifyingSubtotalPaise ?? 0,
    nearMiss:
      near && near.needPaise > 0 && near.value > 0
        ? {
            label: near.label ?? null,
            value: near.value,
            needPaise: near.needPaise,
            appliesTo: near.appliesTo,
            qualifyingSubtotalPaise: near.qualifyingSubtotalPaise ?? 0,
          }
        : null,
  };
}

