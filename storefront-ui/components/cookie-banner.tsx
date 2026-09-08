"use client";

import { useEffect, useState } from "react";
import { fetchBootstrap } from "@/lib/customer-api";

const NOTICE_KEY = "yyekah_cookie_notice";

/**
 * Minimal first-party cookie notice (session + prefs). Not a CMP.
 */
export default function CookieBanner() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.localStorage.getItem(NOTICE_KEY) === "1") return;
    let cancelled = false;
    void fetchBootstrap().then((b) => {
      if (cancelled) return;
      if (b?.cookieBannerEnabled) setVisible(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!visible) return null;

  function dismiss() {
    try {
      window.localStorage.setItem(NOTICE_KEY, "1");
    } catch {
      /* ignore */
    }
    setVisible(false);
  }

  return (
    <div
      className="fixed inset-x-0 bottom-0 z-[120] border-t border-ink/10 bg-paper/95 px-4 py-3 backdrop-blur-sm sm:px-6"
      role="dialog"
      aria-label="Cookie notice"
    >
      <div className="mx-auto flex max-w-5xl flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-[12px] leading-relaxed text-ink/70">
          We use essential cookies to keep you signed in and remember your bag.
          See{" "}
          <a href="/policies/privacy" className="underline underline-offset-2">
            Privacy
          </a>
          .
        </p>
        <button
          type="button"
          onClick={dismiss}
          className="inline-flex h-9 shrink-0 items-center justify-center bg-[color:var(--madder)] px-4 text-[10px] font-medium uppercase tracking-[0.16em] text-white"
        >
          OK
        </button>
      </div>
    </div>
  );
}
