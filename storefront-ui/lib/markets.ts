import { getApiUrl } from "@/lib/runtime-config";

export const MARKET_COOKIE = "yyekah_market";

/** sessionStorage flag for first-landing market intro animation. */
export const MARKET_INTRO_STORAGE_KEY = "yyekah_market_intro";

/** Handles from admin / seed — used for URL validation before API hydrate. */
export const MARKET_HANDLE_PATTERN = /^[a-z0-9-]{1,32}$/;

/** Known handles for static `/go/[handle]` export (CloudFront SPA fallback uses `_`). */
export const KNOWN_MARKET_HANDLES = [
  "india",
  "us",
  "uk",
  "europe",
  "canada",
  "australia",
  "uae",
  "singapore",
] as const;

export type MarketPublic = {
  id: string;
  name: string;
  handle: string;
  isPrimary: boolean;
  countryCodes: string[];
  currencyCode: string;
  pricing?: { strategy: string; roundingRule: string } | null;
  tax?: {
    taxInclusive: boolean;
    ratePercent: number;
    dutiesAtDelivery: boolean;
  } | null;
};

let clientMarketHandle: string | null = null;

/** Set after public markets hydrate — true when 2+ ACTIVE markets (console-controlled). */
let multiMarketActive = false;

/** Whether multi-market UX is on (picker, currency switch). Driven by ACTIVE markets from API, not env. */
export function isMarketsEnabled(): boolean {
  return multiMarketActive;
}

export function setMultiMarketActive(active: boolean) {
  multiMarketActive = active;
}

export function setClientMarketHandle(handle: string | null) {
  clientMarketHandle = handle?.trim().toLowerCase() || null;
}

/** Active market handle for catalog API calls (client cookie or in-memory selection). */
export function getCatalogMarketHandle(): string | undefined {
  // Prefer cookie / in-memory before multi-market flag flips so first catalog
  // paint can attach ?market= without waiting on /markets hydrate.
  if (clientMarketHandle) return clientMarketHandle;
  if (typeof document !== "undefined") {
    const fromCookie = getMarketCookie();
    if (fromCookie) return fromCookie;
  }
  return undefined;
}

export function readCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  const prefix = `${name}=`;
  for (const part of document.cookie.split(";")) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) {
      return decodeURIComponent(trimmed.slice(prefix.length));
    }
  }
  return null;
}

export function getMarketCookie(): string | null {
  const raw = readCookie(MARKET_COOKIE);
  return raw?.trim().toLowerCase() || null;
}

export function normalizeMarketHandleParam(
  raw: string | null | undefined,
): string | null {
  const handle = raw?.trim().toLowerCase();
  if (!handle || !MARKET_HANDLE_PATTERN.test(handle)) return null;
  return handle;
}

export function setMarketCookie(handle: string) {
  if (typeof document === "undefined") return;
  const normalized = normalizeMarketHandleParam(handle);
  if (!normalized) return;
  const value = encodeURIComponent(normalized);
  document.cookie = `${MARKET_COOKIE}=${value}; path=/; max-age=31536000; SameSite=Lax`;
}

/**
 * Meta / email landing URL — sets market on first hit via ?market= (stripped client-side).
 * @example buildMarketLandingUrl('/shop', 'us') → '/shop?market=us'
 */
export function buildMarketLandingUrl(
  path: string,
  handle: string,
  query?: Record<string, string>,
): string {
  const normalized = normalizeMarketHandleParam(handle);
  if (!normalized) return path;
  const base = path.startsWith("/") ? path : `/${path}`;
  const params = new URLSearchParams(query);
  params.set("market", normalized);
  const q = params.toString();
  return q ? `${base}?${q}` : base;
}

/** Short redirect path for ads — `/go/us?redirect=/shop`. */
export function buildMarketGoUrl(
  handle: string,
  redirectPath = "/",
): string {
  const normalized = normalizeMarketHandleParam(handle);
  if (!normalized) return redirectPath;
  const redirect = redirectPath.startsWith("/") ? redirectPath : `/${redirectPath}`;
  return `/go/${normalized}?redirect=${encodeURIComponent(redirect)}`;
}

/**
 * Apply ?market= from the current URL: cookie + strip param (no navigation).
 * Returns applied handle or null. Safe to run before React hydrate (inline script).
 */
export function applyMarketQueryFromLocation(): string | null {
  if (typeof window === "undefined") return null;
  const params = new URLSearchParams(window.location.search);
  const handle = normalizeMarketHandleParam(params.get("market"));
  if (!handle) return null;
  setMarketCookie(handle);
  setClientMarketHandle(handle);
  params.delete("market");
  const q = params.toString();
  const next = `${window.location.pathname}${q ? `?${q}` : ""}${window.location.hash}`;
  window.history.replaceState(null, "", next);
  return handle;
}

export async function fetchActiveMarkets(): Promise<MarketPublic[]> {
  try {
    const res = await fetch(`${getApiUrl()}/markets`, { cache: "no-store" });
    if (!res.ok) return [];
    const data = (await res.json()) as MarketPublic[];
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

/** Pick cookie handle when valid, else primary ACTIVE market, else first. */
export function resolveMarketHandle(
  markets: MarketPublic[],
  cookieHandle?: string | null,
): string | null {
  if (!markets.length) return null;
  const normalized = cookieHandle?.trim().toLowerCase();
  if (normalized && markets.some((m) => m.handle === normalized)) {
    return normalized;
  }
  const primary = markets.find((m) => m.isPrimary);
  return (primary ?? markets[0]).handle;
}

export function findMarket(
  markets: MarketPublic[],
  handle?: string | null,
): MarketPublic | null {
  if (!markets.length) return null;
  const normalized = handle?.trim().toLowerCase();
  if (normalized) {
    const found = markets.find((m) => m.handle === normalized);
    if (found) return found;
  }
  return markets.find((m) => m.isPrimary) ?? markets[0] ?? null;
}

export function marketPrimaryCountry(market: MarketPublic | null): string {
  return market?.countryCodes?.[0]?.toUpperCase() || "IN";
}

export function isIndiaMarket(market: MarketPublic | null): boolean {
  return marketPrimaryCountry(market) === "IN";
}

/** Primary / India market — brand default (made & shipped from India). */
export function findIndiaMarket(
  markets: MarketPublic[],
): MarketPublic | null {
  if (!markets.length) return null;
  return (
    markets.find((m) => m.handle === "india") ??
    markets.find((m) => m.isPrimary && isIndiaMarket(m)) ??
    markets.find((m) => isIndiaMarket(m)) ??
    null
  );
}

/** Delivery country allowed for the selected market (browse + ship). */
export function marketAllowsCountry(
  market: MarketPublic | null,
  countryCode: string | null | undefined,
): boolean {
  const cc = (countryCode || "").trim().toUpperCase();
  if (!cc) return false;
  if (!isMarketsEnabled()) return cc === "IN";
  const allowed = market?.countryCodes?.map((c) => c.toUpperCase()) ?? [];
  if (!allowed.length) return cc === "IN";
  return allowed.includes(cc);
}

/** Active market that ships to this country (first match). */
export function findMarketForCountry(
  markets: MarketPublic[],
  countryCode: string,
): MarketPublic | null {
  const cc = countryCode.trim().toUpperCase();
  if (!cc) return null;
  return (
    markets.find((m) =>
      m.countryCodes?.some((c) => c.toUpperCase() === cc),
    ) ?? null
  );
}

/**
 * Weak browser hint for geo banner — not used for enforcement.
 * Prefers locale region (en-US → US), then coarse timezone.
 */
export function suggestCountryFromBrowser(): string | null {
  if (typeof navigator === "undefined") return null;
  const lang = navigator.language || "";
  const region = lang.match(/-([A-Z]{2})\b/i);
  if (region?.[1]) return region[1].toUpperCase();
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
    if (/Asia\/(Kolkata|Calcutta)/i.test(tz)) return "IN";
    if (/America\//i.test(tz)) return "US";
    if (/Europe\/London/i.test(tz)) return "GB";
    if (/Australia\//i.test(tz)) return "AU";
  } catch {
    /* ignore */
  }
  return null;
}
