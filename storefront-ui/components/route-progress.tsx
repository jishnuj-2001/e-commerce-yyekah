"use client";

import { Suspense, useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import {
  clearRouteBusyTarget,
  isRouteProgressBarOnly,
  setRouteBusyTarget,
} from "@/components/loader";

type ProgressMode = "grow" | "sweep";

/**
 * Fixed overlay progress — never occupies layout space (h-0 shell).
 * Logo / bar-only links: sweeping hairline at the top.
 * Other links: growing bar + inline busy state on the clicked control.
 */
function RouteProgressInner() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [active, setActive] = useState(false);
  const [mode, setMode] = useState<ProgressMode>("grow");
  const [progress, setProgress] = useState(0);
  const [finishing, setFinishing] = useState(false);

  useEffect(() => {
    if (!active) return;
    setFinishing(true);
    setProgress(100);
    clearRouteBusyTarget();
    const t = window.setTimeout(() => {
      setActive(false);
      setFinishing(false);
      setProgress(0);
    }, 280);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname, searchParams]);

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
      setFinishing(false);
      setActive(true);
      if (barOnly) {
        setMode("sweep");
      } else {
        setMode("grow");
        setRouteBusyTarget(anchor);
        setProgress(14);
      }
    };

    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  useEffect(() => {
    if (!active || finishing || mode !== "grow") return;
    const tick = setInterval(() => {
      setProgress((p) => (p >= 90 ? p : p + Math.random() * 12));
    }, 160);
    const stuck = window.setTimeout(() => {
      clearRouteBusyTarget();
      setFinishing(true);
      setProgress(100);
      window.setTimeout(() => {
        setActive(false);
        setFinishing(false);
        setProgress(0);
      }, 280);
    }, 6000);
    return () => {
      clearInterval(tick);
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
