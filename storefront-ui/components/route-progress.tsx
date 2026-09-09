"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import {
  ROUTE_BUSY_START_EVENT,
  ROUTE_COMMITTED_EVENT,
  clearRouteBusyTarget,
  isRouteProgressBarOnly,
  setRouteBusyTarget,
} from "@/components/loader";

type ProgressMode = "grow" | "sweep";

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
 * Hairline under the nav + inline busy on the clicked control.
 * Stay busy until the destination page shell has mounted and painted —
 * not merely until Next updates the URL.
 */
function RouteProgressInner() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const search = searchParams.toString();
  const [active, setActive] = useState(false);
  const [mode, setMode] = useState<ProgressMode>("grow");
  const [progress, setProgress] = useState(0);
  const [finishing, setFinishing] = useState(false);
  const originRef = useRef<RouteKey | null>(null);
  const routeRef = useRef<RouteKey>({ path: pathname, search });
  const startedAt = useRef(0);
  const finishTimer = useRef(0);
  const paintTimer = useRef(0);
  const rafRef = useRef(0);
  const finishingRef = useRef(false);
  const activeRef = useRef(false);

  routeRef.current = { path: pathname, search };

  function hideChrome() {
    window.cancelAnimationFrame(rafRef.current);
    window.clearTimeout(finishTimer.current);
    window.clearTimeout(paintTimer.current);
    clearRouteBusyTarget();
    originRef.current = null;
    finishingRef.current = false;
    activeRef.current = false;
    setActive(false);
    setFinishing(false);
    setProgress(0);
  }

  function beginBusy(nextMode: ProgressMode) {
    window.cancelAnimationFrame(rafRef.current);
    window.clearTimeout(finishTimer.current);
    window.clearTimeout(paintTimer.current);
    finishingRef.current = false;
    if (!originRef.current) originRef.current = snapshotLocation();
    startedAt.current = performance.now();
    activeRef.current = true;
    setFinishing(false);
    setActive(true);
    setMode(nextMode);
    if (nextMode === "grow") setProgress(14);
  }

  function armFinish() {
    if (!activeRef.current || finishingRef.current) return;
    const origin = originRef.current;
    if (!origin) return;
    if (sameRoute(routeRef.current, origin)) return;

    finishingRef.current = true;
    window.cancelAnimationFrame(rafRef.current);
    window.clearTimeout(paintTimer.current);
    // Two frames: new page is in the DOM. Hold through the start of page-enter
    // so chrome doesn't die on the still-visible previous view.
    const hold = Math.max(160, 560 - (performance.now() - startedAt.current));
    rafRef.current = window.requestAnimationFrame(() => {
      rafRef.current = window.requestAnimationFrame(() => {
        paintTimer.current = window.setTimeout(() => {
          setFinishing(true);
          setProgress(100);
        }, hold);
      });
    });
  }

  useEffect(() => {
    activeRef.current = active;
  }, [active]);

  useEffect(() => {
    armFinish();
  }, [active, pathname, search]);

  useEffect(() => {
    if (!finishing) return;
    finishTimer.current = window.setTimeout(hideChrome, 400);
    return () => window.clearTimeout(finishTimer.current);
  }, [finishing]);

  useEffect(() => {
    const onStart = () => {
      if (activeRef.current) return;
      beginBusy("grow");
    };
    const onCommitted = () => armFinish();
    window.addEventListener(ROUTE_BUSY_START_EVENT, onStart);
    window.addEventListener(ROUTE_COMMITTED_EVENT, onCommitted);
    return () => {
      window.removeEventListener(ROUTE_BUSY_START_EVENT, onStart);
      window.removeEventListener(ROUTE_COMMITTED_EVENT, onCommitted);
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
      let url: URL;
      try {
        url = new URL(href, window.location.origin);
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
      beginBusy(barOnly ? "sweep" : "grow");
      if (!barOnly) setRouteBusyTarget(anchor);
    };

    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  useEffect(() => {
    if (!active || finishing || mode !== "grow") return;
    const tick = window.setInterval(() => {
      setProgress((p) => (p >= 90 ? p : p + Math.random() * 12));
    }, 160);
    const stuck = window.setTimeout(() => {
      finishingRef.current = true;
      setFinishing(true);
      setProgress(100);
    }, 14000);
    return () => {
      window.clearInterval(tick);
      window.clearTimeout(stuck);
    };
  }, [active, finishing, mode]);

  if (!active && !finishing) return null;

  return (
    <div className="route-progress-rail" aria-hidden>
      {mode === "sweep" ? (
        <div
          className={`route-progress-sweep ${
            finishing ? "route-progress-sweep-finishing" : ""
          }`}
        />
      ) : (
        <div
          className={`route-progress-grow ${
            finishing ? "route-progress-grow-finishing" : ""
          }`}
          style={{ width: `${progress}%` }}
        />
      )}
    </div>
  );
}

export default function RouteProgress() {
  return (
    <Suspense fallback={null}>
      <RouteProgressInner />
    </Suspense>
  );
}
