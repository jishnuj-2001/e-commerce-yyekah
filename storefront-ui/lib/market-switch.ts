import { flushSync } from "react-dom";
import { invalidateCatalogCache } from "@/lib/catalog";
import {
  getMarketCookie,
  setClientMarketHandle,
  setMarketCookie,
  type MarketPublic,
} from "@/lib/markets";
import { MARKET_INTRO_STORAGE_KEY } from "@/lib/markets";
import { NAV_LOGO_CYCLE_MS } from "@/lib/logo-ink-motion";
import { useMarketStore } from "@/store/market";

/** Hold at least one full nav ink loop before the overlay exits. */
export const MARKET_SWITCH_MIN_MS = NAV_LOGO_CYCLE_MS;

/** Fade-out before unmount on intro-only overlays. */
export const MARKET_SWITCH_EXIT_MS = 520;

export type MarketSwitchTarget = Pick<
  MarketPublic,
  "handle" | "name" | "currencyCode"
>;

export type MarketSwitchMode = "navigate" | "intro";

export const MARKET_HANDLE_LABELS: Record<
  string,
  { name: string; currencyCode: string }
> = {
  india: { name: "India", currencyCode: "INR" },
  us: { name: "United States", currencyCode: "USD" },
  uk: { name: "United Kingdom", currencyCode: "GBP" },
  europe: { name: "Europe", currencyCode: "EUR" },
  canada: { name: "Canada", currencyCode: "CAD" },
  australia: { name: "Australia", currencyCode: "AUD" },
  uae: { name: "United Arab Emirates", currencyCode: "AED" },
  singapore: { name: "Singapore", currencyCode: "SGD" },
};

export function marketPreviewFromHandle(handle: string): MarketSwitchTarget {
  const normalized = handle.trim().toLowerCase();
  const known = MARKET_HANDLE_LABELS[normalized];
  return {
    handle: normalized,
    name:
      known?.name ??
      (normalized
        ? normalized.charAt(0).toUpperCase() + normalized.slice(1)
        : "YYEKAH"),
    currencyCode: known?.currencyCode ?? "",
  };
}

export function resolveSwitchTarget(
  target?: MarketSwitchTarget | null,
): MarketSwitchTarget | null {
  if (target?.handle) return target;
  const cookie = getMarketCookie();
  if (cookie) return marketPreviewFromHandle(cookie);
  return null;
}

/** Deep-link / ?market= landing — play intro once, no reload. */
export function consumeMarketIntroHandle(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(MARKET_INTRO_STORAGE_KEY);
    sessionStorage.removeItem(MARKET_INTRO_STORAGE_KEY);
    return raw?.trim().toLowerCase() || null;
  } catch {
    return null;
  }
}

function mountOverlay(target: MarketSwitchTarget, mode: MarketSwitchMode) {
  flushSync(() => {
    useMarketStore.setState({
      switching: true,
      switchingTo: target,
      switchMode: mode,
      switchExiting: false,
    });
  });
}

function finishIntroOverlay() {
  useMarketStore.setState({ switchExiting: true });
  window.setTimeout(() => {
    useMarketStore.setState({
      switching: false,
      switchingTo: null,
      switchMode: null,
      switchExiting: false,
    });
  }, MARKET_SWITCH_EXIT_MS);
}

/** First page load from Meta ?market= — reveal then dismiss in place. */
export function playMarketIntro(target: MarketSwitchTarget) {
  mountOverlay(target, "intro");
  window.setTimeout(finishIntroOverlay, MARKET_SWITCH_MIN_MS);
}

type BeginMarketSwitchOpts = {
  /** Replace location (e.g. `/go/us` → `/shop`). Default: full reload. */
  redirectTo?: string;
};

/** Ship-to change — overlay then navigate. */
export function beginMarketSwitch(
  target: MarketSwitchTarget,
  opts?: BeginMarketSwitchOpts,
) {
  mountOverlay(target, "navigate");
  setMarketCookie(target.handle);
  setClientMarketHandle(target.handle);
  invalidateCatalogCache();

  const navigate = () => {
    if (opts?.redirectTo) {
      window.location.replace(opts.redirectTo);
    } else {
      window.location.reload();
    }
  };

  window.requestAnimationFrame(() => {
    window.setTimeout(navigate, MARKET_SWITCH_MIN_MS);
  });
}

/** After hydrate — show intro when inline script queued a market landing. */
export function maybePlayMarketIntroFromStorage(
  market: MarketPublic | null,
): void {
  const introHandle = consumeMarketIntroHandle();
  if (!introHandle || !market || market.handle !== introHandle) return;
  playMarketIntro({
    handle: market.handle,
    name: market.name,
    currencyCode: market.currencyCode,
  });
}
