"use client";

import { useEffect } from "react";

const RECOVERY_KEY = "yyekah_chunk_reload";

/**
 * Dev/prod: recover once from stale webpack chunks after .next invalidation.
 * Prevents stuck ChunkLoadError until manual hard refresh.
 */
export default function ChunkRecovery() {
  useEffect(() => {
    function shouldRecover(message: string) {
      return (
        /Loading chunk .* failed/i.test(message) ||
        /ChunkLoadError/i.test(message) ||
        /Failed to fetch dynamically imported module/i.test(message) ||
        /__webpack_modules__\[moduleId\] is not a function/i.test(message)
      );
    }

    function recover(reason: string) {
      if (typeof window === "undefined") return;
      try {
        if (sessionStorage.getItem(RECOVERY_KEY) === "1") return;
        sessionStorage.setItem(RECOVERY_KEY, "1");
      } catch {
        /* ignore */
      }
      console.warn("[yyekah] Recovering from stale chunk:", reason);
      window.location.reload();
    }

    const onError = (event: ErrorEvent) => {
      const msg = event.message || "";
      if (shouldRecover(msg)) recover(msg);
    };

    const onRejection = (event: PromiseRejectionEvent) => {
      const reason = String(event.reason ?? "");
      if (shouldRecover(reason)) recover(reason);
    };

    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);

  return null;
}
