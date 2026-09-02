"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Account-only: when the session expires (401), show a calm card and redirect home.
 */
export default function AuthUnauthorizedRedirect() {
  const [visible, setVisible] = useState(false);
  const [seconds, setSeconds] = useState(5);
  const redirectedRef = useRef(false);

  useEffect(() => {
    function onUnauthorized() {
      redirectedRef.current = false;
      setVisible(true);
      setSeconds(5);
    }
    window.addEventListener("yyekah-auth-unauthorized", onUnauthorized);
    return () => {
      window.removeEventListener("yyekah-auth-unauthorized", onUnauthorized);
    };
  }, []);

  useEffect(() => {
    if (!visible || redirectedRef.current) return;

    if (seconds <= 0) {
      redirectedRef.current = true;
      window.location.replace("/");
      return;
    }

    const t = window.setTimeout(() => setSeconds((s) => s - 1), 1000);
    return () => window.clearTimeout(t);
  }, [visible, seconds]);

  if (!visible) return null;

  function goHome() {
    redirectedRef.current = true;
    window.location.replace("/");
  }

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
          Your sign-in expired. We&apos;ll take you back to the shop in{" "}
          <span className="font-medium tabular-nums text-ink">{seconds}</span>s.
        </p>
        <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
          <button
            type="button"
            onClick={goHome}
            className="inline-flex h-11 items-center justify-center bg-ink px-6 text-[10px] font-medium uppercase tracking-[0.18em] text-paper transition hover:bg-ink/90"
          >
            Continue shopping
          </button>
          <button
            type="button"
            className="inline-flex h-11 items-center justify-center border border-ink/15 px-6 text-[10px] font-medium uppercase tracking-[0.18em] text-ink/70 transition hover:border-ink/30 hover:text-ink"
            onClick={() => {
              window.dispatchEvent(new CustomEvent("yyekah-open-login"));
              setVisible(false);
            }}
          >
            Sign in
          </button>
        </div>
      </div>
    </div>
  );
}
