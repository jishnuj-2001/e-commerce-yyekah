"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { toast } from "@/components/toast-host";
import {
  fetchBootstrap,
  fetchEngagementHints,
  fetchOffers,
} from "@/lib/customer-api";
import { hasOrderAction } from "@/lib/order-actions";
import { useAuthStore } from "@/store/auth";
import { useCartStore } from "@/store/cart";
import { useMarketStore } from "@/store/market";
import { useUiStore } from "@/store/ui";

const SESSION_KEY = "yyekah_nudge_session";
const NUDGE_STORAGE_ID = "yyekah_nudge_v1";
const WAIT_MS = 15_000;
const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS;

type NudgeKind = "review" | "bag" | "offer";

type NudgeStore = {
  lastAt?: number;
  byKind?: Partial<Record<NudgeKind, number>>;
};

function isNudgePath(pathname: string) {
  if (pathname === "/shop" || pathname.startsWith("/shop/")) return true;
  if (pathname === "/collections" || pathname.startsWith("/collections/")) {
    return true;
  }
  if (pathname.startsWith("/c/")) return true;
  return false;
}

function readStore(): NudgeStore {
  try {
    const raw = localStorage.getItem(NUDGE_STORAGE_ID);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as NudgeStore;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writeStore(next: NudgeStore) {
  try {
    localStorage.setItem(NUDGE_STORAGE_ID, JSON.stringify(next));
  } catch {
    /* ignore */
  }
}

function sessionUsed() {
  try {
    return sessionStorage.getItem(SESSION_KEY) === "1";
  } catch {
    return true;
  }
}

function markSessionUsed() {
  try {
    sessionStorage.setItem(SESSION_KEY, "1");
  } catch {
    /* ignore */
  }
}

function kindReady(kind: NudgeKind, now: number, store: NudgeStore) {
  if (store.lastAt && now - store.lastAt < DAY_MS) return false;
  const lastKind = store.byKind?.[kind];
  if (lastKind && now - lastKind < WEEK_MS) return false;
  return true;
}

function overlayOpen() {
  if (typeof document === "undefined") return true;
  if (document.hidden) return true;
  const ui = useUiStore.getState();
  if (ui.bagOpen || ui.searchOpen || ui.loginOpen || ui.mobileNav) return true;
  if (document.documentElement.classList.contains("overlay-open")) return true;
  if (document.querySelector('[aria-label="Cookie notice"]')) return true;
  if (document.querySelector(".market-geo-hint-open")) return true;
  if (useMarketStore.getState().switching) return true;
  return false;
}

function record(kind: NudgeKind) {
  const now = Date.now();
  const prev = readStore();
  writeStore({
    lastAt: now,
    byKind: { ...prev.byKind, [kind]: now },
  });
  markSessionUsed();
}

export default function EngagementNudge() {
  const pathname = usePathname();

  useEffect(() => {
    if (!isNudgePath(pathname)) return;
    if (sessionUsed()) return;

    let cancelled = false;
    let timer = 0;

    async function runNudge() {
      if (cancelled || sessionUsed()) return;
      const now = Date.now();
      const store = readStore();
      const loggedIn = useAuthStore.getState().isLoggedIn();
      const bootstrap = await fetchBootstrap().catch(() => null);
      if (cancelled || sessionUsed()) return;
      if (overlayOpen()) {
        scheduleWhenClear();
        return;
      }

      if (
        loggedIn &&
        kindReady("review", now, store) &&
        bootstrap?.reviewsEnabled !== false
      ) {
        const hints = await fetchEngagementHints().catch(() => ({
          review: null,
        }));
        const review = hints.review;
        if (
          review &&
          !hasOrderAction(
            review.orderNumber,
            "review_submitted",
            review.productId,
          )
        ) {
          if (cancelled || sessionUsed()) return;
          if (overlayOpen()) {
            scheduleWhenClear();
            return;
          }
          record("review");
          toast(`Leave a review for ${review.productName}`, {
            href: `/account/orders/${encodeURIComponent(review.orderNumber)}`,
            label: "Review",
          });
          return;
        }
      }

      if (kindReady("bag", now, store)) {
        const count = useCartStore.getState().items.length;
        if (count > 0) {
          if (cancelled || sessionUsed()) return;
          if (overlayOpen()) {
            scheduleWhenClear();
            return;
          }
          record("bag");
          toast("Still in your bag", {
            label: "Open",
            onAction: () => useUiStore.getState().openBag(),
          });
          return;
        }
      }

      if (loggedIn && kindReady("offer", now, store)) {
        const marketId = useMarketStore.getState().market?.id;
        const offers = await fetchOffers(
          marketId ? { marketId } : undefined,
        ).catch(() => []);
        if (cancelled || sessionUsed()) return;
        if (overlayOpen()) {
          scheduleWhenClear();
          return;
        }
        if (offers.length > 0) {
          record("offer");
          toast("A shop offer is on", { href: "/offers", label: "See" });
        }
      }
    }

    function scheduleWhenClear() {
      if (cancelled || sessionUsed()) return;
      timer = window.setTimeout(() => {
        if (cancelled || sessionUsed()) return;
        if (overlayOpen()) {
          scheduleWhenClear();
          return;
        }
        void runNudge();
      }, 800);
    }

    timer = window.setTimeout(() => {
      if (cancelled || sessionUsed()) return;
      if (overlayOpen()) {
        scheduleWhenClear();
        return;
      }
      void runNudge();
    }, WAIT_MS);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [pathname]);

  return null;
}
