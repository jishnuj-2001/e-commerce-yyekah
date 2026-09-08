"use client";

import { useEffect, useRef, useState } from "react";
import { isAccountPath } from "@/lib/customer-api";

/**
 * When a signed-in session dies mid-browse, show a calm card.
 * Do not full-reload public pages — that retriggers hydrate and loops.
 */
export default function AuthUnauthorizedRedirect() {
  const [visible, setVisible] = useState(false);
  const [seconds, setSeconds] = useState(5);
  const visibleRef = useRef(false);
  const closedRef = useRef(false);

  useEffect(() => {
    function onUnauthorized() {
      if (visibleRef.current || closedRef.current) return;
      visibleRef.current = true;
      setVisible(true);
      setSeconds(5);
    }
    window.addEventListener("yyekah-auth-unauthorized", onUnauthorized);
    return () => {
      window.removeEventListener("yyekah-auth-unauthorized", onUnauthorized);
    };
  }, []);

  function finish() {
    if (closedRef.current) return;
    closedRef.current = true;
    visibleRef.current = false;
    setVisible(false);
    if (isAccountPath(window.location.pathname)) {
      window.location.replace("/");
    }
  }

  useEffect(() => {
    if (!visible || closedRef.current) return;

    if (seconds <= 0) {
      finish();
      return;
    }

    const t = window.setTimeout(() => setSeconds((s) => s - 1), 1000);
    return () => window.clearTimeout(t);
    // finish is stable enough for this local overlay
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, seconds]);

  if (!visible) return null;

  const onAccount = isAccountPath(
    typeof window !== "undefined" ? window.location.pathname : "",
  );

  return (
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center bg-ink/40 px-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="session-expired-title"
    >
      <div className="w-full max-w-sm border border-ink/10 bg-paper p-8 text-center shadow-[0_24px_80px_rgba(0,0,0,0.12)]">
        <p className="text-[10px] font-medium uppercase tracking-[0.22em] text-ink/40">
          Session ended
        </p>
        <h2
          id="session-expired-title"
          className="mt-3 font-serif text-2xl tracking-tight text-ink"
        >
          Sign in again
        </h2>
        <p className="mt-3 text-[13px] leading-relaxed text-ink/55">
          {onAccount ? (
            <>
              Your sign-in expired. We&apos;ll take you back to the shop in{" "}
              <span className="font-medium tabular-nums text-ink">{seconds}</span>
              s.
            </>
          ) : (
            <>
              Your sign-in expired. This will close in{" "}
              <span className="font-medium tabular-nums text-ink">{seconds}</span>
              s.
            </>
          )}
        </p>
        <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
          <button
            type="button"
            onClick={finish}
            className="inline-flex h-11 items-center justify-center bg-ink px-6 text-[10px] font-medium uppercase tracking-[0.18em] text-paper transition hover:bg-ink/90"
          >
            Continue shopping
          </button>
          <button
            type="button"
            className="inline-flex h-11 items-center justify-center border border-ink/15 px-6 text-[10px] font-medium uppercase tracking-[0.18em] text-ink/70 transition hover:border-ink/30 hover:text-ink"
            onClick={() => {
              closedRef.current = true;
              visibleRef.current = false;
              setVisible(false);
              window.dispatchEvent(new CustomEvent("yyekah-open-login"));
            }}
          >
            Sign in
          </button>
        </div>
      </div>
    </div>
  );
}
