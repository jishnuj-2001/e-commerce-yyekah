"use client";

import { useEffect, useState } from "react";

/**
 * Live shop console — not local, not console.dev.yyekah.com.
 * NODE_ENV is "production" for every `next build` (including Release_Dev), so hostname is the source of truth.
 */
export function isLiveProductionHost(hostname: string) {
  const host = hostname.toLowerCase().split(":")[0].replace(/\.$/, "");
  if (!host || host === "localhost" || host === "127.0.0.1" || host === "[::1]") {
    return false;
  }
  if (host.includes(".dev.") || host.startsWith("dev.")) return false;
  return host === "console.yyekah.com";
}

export function useLiveProduction() {
  const [live, setLive] = useState(false);
  useEffect(() => {
    setLive(isLiveProductionHost(window.location.hostname));
  }, []);
  return live;
}
