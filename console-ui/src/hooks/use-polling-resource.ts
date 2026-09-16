"use client";

import { useEffect, useRef } from "react";

export function usePollingResource(
  refresh: () => void | Promise<void>,
  opts: {
    intervalMs: number;
    enabled?: boolean;
    pauseWhenHidden?: boolean;
    immediate?: boolean;
  },
) {
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;
  const { intervalMs, enabled = true, pauseWhenHidden = true, immediate = false } =
    opts;

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;

    async function tick() {
      if (cancelled) return;
      if (pauseWhenHidden && document.visibilityState === "hidden") return;
      try {
        await refreshRef.current();
      } catch {
        /* callers handle errors */
      }
    }

    if (immediate) void tick();
    const timer = window.setInterval(() => void tick(), intervalMs);
    function onVis() {
      if (document.visibilityState === "visible") void tick();
    }
    if (pauseWhenHidden) {
      document.addEventListener("visibilitychange", onVis);
    }
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [intervalMs, enabled, pauseWhenHidden, immediate]);
}
