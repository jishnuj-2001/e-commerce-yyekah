"use client";

import { useEffect, useRef, useState } from "react";

type ToastTone = "default" | "success" | "error";

export type ToastOptions = {
  tone?: ToastTone;
  href?: string;
  label?: string;
  onAction?: () => void;
  holdMs?: number;
};

type Toast = {
  id: number;
  message: string;
  tone: ToastTone;
  href?: string;
  label?: string;
  onAction?: () => void;
  holdMs: number;
  leaving?: boolean;
};

let pushToast: ((toast: Omit<Toast, "id" | "leaving">) => void) | null = null;
let toastId = 0;

function normalizeOpts(
  toneOrOpts?: ToastTone | ToastOptions,
): Omit<Toast, "id" | "leaving" | "message"> {
  if (!toneOrOpts || typeof toneOrOpts === "string") {
    const tone = toneOrOpts ?? "default";
    return { tone, holdMs: tone === "error" ? 4800 : 3200 };
  }
  const tone = toneOrOpts.tone ?? "default";
  const actionable = Boolean(toneOrOpts.href || toneOrOpts.onAction);
  return {
    tone,
    href: toneOrOpts.href,
    label: toneOrOpts.label,
    onAction: toneOrOpts.onAction,
    holdMs: toneOrOpts.holdMs ?? (actionable ? 8000 : tone === "error" ? 4800 : 3200),
  };
}

export function toast(message: string, toneOrOpts?: ToastTone | ToastOptions) {
  const opts = normalizeOpts(toneOrOpts);
  pushToast?.({ message, ...opts });
}

function ToastIcon({ tone }: { tone: ToastTone }) {
  if (tone === "success") {
    return (
      <span className="toast-icon toast-icon-success" aria-hidden>
        <svg viewBox="0 0 24 24" fill="none" className="h-4 w-4">
          <path
            d="M5 12.5 9.5 17 19 7"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
    );
  }
  if (tone === "error") {
    return (
      <span className="toast-icon toast-icon-error" aria-hidden>
        <svg viewBox="0 0 24 24" fill="none" className="h-4 w-4">
          <path
            d="M12 8v5m0 3h.01M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
          />
        </svg>
      </span>
    );
  }
  return (
    <span className="toast-icon toast-icon-default" aria-hidden>
      <svg viewBox="0 0 24 24" fill="none" className="h-4 w-4">
        <circle cx="12" cy="12" r="8" stroke="currentColor" strokeWidth="1.5" />
        <path d="M12 8v4l2.5 2.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    </span>
  );
}

export default function ToastHost() {
  const [items, setItems] = useState<Toast[]>([]);
  const timers = useRef(new Map<number, number>());

  useEffect(() => {
    function dismiss(id: number) {
      setItems((prev) =>
        prev.map((t) => (t.id === id ? { ...t, leaving: true } : t)),
      );
      window.setTimeout(() => {
        setItems((prev) => prev.filter((t) => t.id !== id));
        timers.current.delete(id);
      }, 320);
    }

    pushToast = (next) => {
      setItems((prev) => {
        const existing = prev.find(
          (t) =>
            t.message === next.message &&
            t.tone === next.tone &&
            t.href === next.href &&
            !t.leaving,
        );
        const hold = next.holdMs;
        if (existing) {
          const old = timers.current.get(existing.id);
          if (old) window.clearTimeout(old);
          timers.current.set(
            existing.id,
            window.setTimeout(() => dismiss(existing.id), hold),
          );
          return prev;
        }
        const id = ++toastId;
        timers.current.set(
          id,
          window.setTimeout(() => dismiss(id), hold),
        );
        return [...prev, { id, ...next }].slice(-4);
      });
    };
    return () => {
      pushToast = null;
      timers.current.forEach((id) => window.clearTimeout(id));
      timers.current.clear();
    };
  }, []);

  if (!items.length) return null;

  function runAction(t: Toast) {
    t.onAction?.();
  }

  return (
    <div
      className="toast-host pointer-events-none fixed flex w-[min(calc(100vw-1.5rem),15rem)] flex-col gap-2 sm:w-[min(100vw-2rem,22rem)] sm:gap-2.5"
      aria-live="polite"
    >
      {items.map((t, i) => {
        const actionLabel = t.label || (t.href || t.onAction ? "Open" : null);
        return (
          <div
            key={t.id}
            role="status"
            style={{ animationDelay: `${i * 40}ms` }}
            className={`toast-card ${t.tone} ${t.leaving ? "toast-leaving" : "toast-enter"}`}
          >
            <div className="toast-shimmer" aria-hidden />
            <ToastIcon tone={t.tone} />
            <p className="toast-message">{t.message}</p>
            {actionLabel && t.href ? (
              <a href={t.href} className="toast-action">
                {actionLabel}
              </a>
            ) : actionLabel && t.onAction ? (
              <button
                type="button"
                className="toast-action"
                onClick={() => runAction(t)}
              >
                {actionLabel}
              </button>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
