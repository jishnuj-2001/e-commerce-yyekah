"use client";

import { useEffect, useRef } from "react";
import {
  beginMarketSwitch,
  marketPreviewFromHandle,
} from "@/lib/market-switch";
import {
  isMarketsEnabled,
  normalizeMarketHandleParam,
} from "@/lib/markets";

export default function GoMarketClient({ handle }: { handle: string }) {
  const applied = useRef(false);

  useEffect(() => {
    if (applied.current) return;
    if (!isMarketsEnabled()) {
      applied.current = true;
      window.location.replace("/");
      return;
    }

    const normalized = normalizeMarketHandleParam(handle);
    if (!normalized || normalized === "_") {
      applied.current = true;
      window.location.replace("/");
      return;
    }

    const params = new URLSearchParams(window.location.search);
    const redirectRaw = params.get("redirect") || "/";
    let redirectPath = "/";
    try {
      const url = new URL(redirectRaw, window.location.origin);
      if (url.origin === window.location.origin) {
        redirectPath = `${url.pathname}${url.search}${url.hash}`;
      }
    } catch {
      redirectPath = redirectRaw.startsWith("/") ? redirectRaw : "/";
    }

    applied.current = true;
    beginMarketSwitch(marketPreviewFromHandle(normalized), {
      redirectTo: redirectPath,
    });
  }, [handle]);

  return null;
}
