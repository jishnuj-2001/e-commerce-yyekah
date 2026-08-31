"use client";

import { useEffect, useState } from "react";

type ToastTone = "default" | "success" | "error";

type Toast = {
  id: number;
  message: string;
  tone: ToastTone;
  leaving?: boolean;
};

let pushToast: ((message: string, tone?: ToastTone) => void) | null = null;
let toastId = 0;

export function toast(message: string, tone: ToastTone = "default") {
  pushToast?.(message, tone);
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

  useEffect(() => {
    pushToast = (message: string, tone: ToastTone = "default") => {
      const id = ++toastId;
      setItems((prev) => [...prev, { id, message, tone }].slice(-4));
      const hold = tone === "error" ? 4800 : 3200;
      window.setTimeout(() => {
        setItems((prev) =>
          prev.map((t) => (t.id === id ? { ...t, leaving: true } : t)),
        );
        window.setTimeout(() => {
          setItems((prev) => prev.filter((t) => t.id !== id));
        }, 320);
      }, hold);
    };
    return () => {
      pushToast = null;
    };
  }, []);

  if (!items.length) return null;

  return (
    <div
      className="toast-host pointer-events-none fixed bottom-3 right-3 flex w-[min(calc(100vw-1.5rem),15rem)] flex-col gap-2 sm:bottom-6 sm:right-6 sm:w-[min(100vw-2rem,22rem)] sm:gap-2.5"
      aria-live="polite"
    >
      {items.map((t, i) => (
        <div
          key={t.id}
          role="status"
          style={{ animationDelay: `${i * 40}ms` }}
          className={`toast-card ${t.tone} ${t.leaving ? "toast-leaving" : "toast-enter"}`}
        >
          <div className="toast-shimmer" aria-hidden />
          <ToastIcon tone={t.tone} />
          <p className="toast-message">{t.message}</p>
        </div>
      ))}
    </div>
  );
}
