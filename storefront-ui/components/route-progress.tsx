"use client";

import { Suspense, useEffect, useRef } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import {
  ROUTE_BUSY_START_EVENT,
  ROUTE_COMMITTED_EVENT,
  clearRouteBusyTarget,
  dispatchNavLogo,
  isRouteProgressBarOnly,
  setRouteBusyTarget,
} from "@/components/loader";
import { msUntilCompleteLogoLoops } from "@/lib/logo-ink-motion";

type RouteKey = {
  path: string;
  search: string;
};

function normSearch(s: string) {
  return s.replace(/^\?/, "");
}

function normPath(p: string) {
  if (p.length > 1 && p.endsWith("/")) return p.slice(0, -1);
  return p;
}

function sameRoute(a: RouteKey, b: RouteKey) {
  return (
    normPath(a.path) === normPath(b.path) &&
    normSearch(a.search) === normSearch(b.search)
  );
}

function snapshotLocation(): RouteKey {
  return {
    path: window.location.pathname,
    search: window.location.search,
  };
}

/**
 * Drives the nav ink logo while a client route is in flight.
 * Stay busy until the destination page shell has mounted and painted —
 * not merely until Next updates the URL.
 */
function RouteProgressInner() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const search = searchParams.toString();
  const originRef = useRef<RouteKey | null>(null);
  const routeRef = useRef<RouteKey>({ path: pathname, search });
  const startedAt = useRef(0);
  const finishTimer = useRef(0);
  const paintTimer = useRef(0);
  const stuckTimer = useRef(0);
  const rafRef = useRef(0);
  const finishingRef = useRef(false);
  const activeRef = useRef(false);
  const leftOriginRef = useRef(false);

  routeRef.current = { path: pathname, search };

  function hideChrome() {
    window.cancelAnimationFrame(rafRef.current);
    window.clearTimeout(finishTimer.current);
    window.clearTimeout(paintTimer.current);
    window.clearTimeout(stuckTimer.current);
    clearRouteBusyTarget();
    originRef.current = null;
    finishingRef.current = false;
    leftOriginRef.current = false;
    activeRef.current = false;
  }

  function beginBusy() {
    window.cancelAnimationFrame(rafRef.current);
    window.clearTimeout(finishTimer.current);
    window.clearTimeout(paintTimer.current);
    window.clearTimeout(stuckTimer.current);
    stuckTimer.current = window.setTimeout(() => {
      finishingRef.current = true;
      dispatchNavLogo("finish");
      hideChrome();
    }, 14000);
    finishingRef.current = false;
    if (!originRef.current) originRef.current = snapshotLocation();
    leftOriginRef.current = false;
    startedAt.current = performance.now();
    activeRef.current = true;
    dispatchNavLogo("start");
  }

  function armFinish() {
    if (!activeRef.current) return;
    const origin = originRef.current;
    if (!origin) return;
    if (sameRoute(routeRef.current, origin)) {
      if (leftOriginRef.current || finishingRef.current) {
        dispatchNavLogo("abort");
        hideChrome();
      }
      return;
    }

    leftOriginRef.current = true;
    if (finishingRef.current) return;
    finishingRef.current = true;
    window.cancelAnimationFrame(rafRef.current);
    window.clearTimeout(paintTimer.current);
    const elapsed = performance.now() - startedAt.current;
    const hold = msUntilCompleteLogoLoops(elapsed);
    rafRef.current = window.requestAnimationFrame(() => {
      rafRef.current = window.requestAnimationFrame(() => {
        paintTimer.current = window.setTimeout(() => {
          dispatchNavLogo("finish");
          hideChrome();
        }, hold);
      });
    });
  }

  useEffect(() => {
    armFinish();
  }, [pathname, search]);

  useEffect(() => {
    const onStart = () => {
      if (activeRef.current) return;
      beginBusy();
    };
    const onCommitted = () => armFinish();
    window.addEventListener(ROUTE_BUSY_START_EVENT, onStart);
    window.addEventListener(ROUTE_COMMITTED_EVENT, onCommitted);
    const onBack = () => {
      dispatchNavLogo("abort");
      hideChrome();
    };
    window.addEventListener("popstate", onBack);
    window.addEventListener("pageshow", onBack);
    return () => {
      window.removeEventListener(ROUTE_BUSY_START_EVENT, onStart);
      window.removeEventListener(ROUTE_COMMITTED_EVENT, onCommitted);
      window.removeEventListener("popstate", onBack);
      window.removeEventListener("pageshow", onBack);
    };
  }, []);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (
        e.defaultPrevented ||
        e.button !== 0 ||
        e.metaKey ||
        e.ctrlKey ||
        e.shiftKey ||
        e.altKey
      ) {
        return;
      }
      const el = e.target as HTMLElement | null;
      if (!el?.closest) return;
      if (
        el.closest(
          "button, [role='button'], input, select, textarea, label, [data-no-route-progress]",
        )
      ) {
        return;
      }
      const anchor = el.closest("a");
      if (!anchor) return;
      const href = anchor.getAttribute("href");
      if (
        !href ||
        href.startsWith("#") ||
        href.startsWith("mailto:") ||
        href.startsWith("tel:")
      ) {
        return;
      }
      if (anchor.target === "_blank" || anchor.hasAttribute("download")) return;
      try {
        const url = new URL(href, window.location.origin);
        if (url.origin !== window.location.origin) return;
        if (
          url.pathname === window.location.pathname &&
          url.search === window.location.search
        ) {
          return;
        }
      } catch {
        return;
      }

      const barOnly = isRouteProgressBarOnly(anchor);
      beginBusy();
      if (!barOnly) setRouteBusyTarget(anchor);
    };

    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  return null;
}

export default function RouteProgress() {
  return (
    <Suspense fallback={null}>
      <RouteProgressInner />
    </Suspense>
  );
}
