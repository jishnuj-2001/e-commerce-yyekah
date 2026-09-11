"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { Spinner } from "@/components/loader";

type ToastTone = "success" | "error" | "info" | "loading";

/** Plain string or title + detail for clearer staff feedback. */
export type ToastContent =
  | string
  | {
      title: string;
      message?: string;
    };

type ToastItem = {
  id: number;
  title: string;
  message?: string;
  tone: ToastTone;
  sticky?: boolean;
};

function normalizeContent(content: ToastContent): {
  title: string;
  message?: string;
} {
  if (typeof content === "string") return { title: content };
  return {
    title: content.title,
    message: content.message?.trim() || undefined,
  };
}

type ToastApi = {
  success: (content: ToastContent) => void;
  error: (content: ToastContent) => void;
  info: (content: ToastContent) => void;
  loading: (content: ToastContent) => number;
  dismiss: (id: number) => void;
};

const ToastContext = createContext<ToastApi | null>(null);

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    return {
      success: () => {},
      error: () => {},
      info: () => {},
      loading: () => 0,
      dismiss: () => {},
    };
  }
  return ctx;
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const [mounted, setMounted] = useState(false);
  const idRef = useRef(1);
  const timers = useRef<Map<number, number>>(new Map());

  useEffect(() => setMounted(true), []);

  const clearTimer = useCallback((id: number) => {
    const t = timers.current.get(id);
    if (t) {
      window.clearTimeout(t);
    }
    timers.current.delete(id);
  }, []);

  const dismiss = useCallback(
    (id: number) => {
      clearTimer(id);
      setItems((prev) => prev.filter((t) => t.id !== id));
    },
    [clearTimer],
  );

  const push = useCallback(
    (content: ToastContent, tone: ToastTone, sticky = false) => {
      const { title, message } = normalizeContent(content);
      const id = idRef.current++;
      setItems((prev) => {
        const next = [
          ...prev.filter((t) => !(t.sticky && tone === "loading")),
          { id, title, message, tone, sticky },
        ];
        return next.slice(-3);
      });
      if (!sticky) {
        const ms = tone === "error" ? 5600 : tone === "info" ? 3600 : 2800;
        const timer = window.setTimeout(() => dismiss(id), ms);
        timers.current.set(id, timer);
      }
      return id;
    },
    [dismiss],
  );

  const api = useMemo<ToastApi>(
    () => ({
      success: (content) => {
        push(content, "success");
      },
      error: (content) => {
        push(content, "error");
      },
      info: (content) => {
        push(content, "info");
      },
      loading: (content) => push(content, "loading", true),
      dismiss,
    }),
    [push, dismiss],
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      {mounted
        ? createPortal(
            <div
              className="pointer-events-none fixed inset-x-0 top-3 z-[220] flex flex-col items-center gap-2 px-3"
              aria-live="polite"
            >
              {items.map((t) => (
                <div
                  key={t.id}
                  className={`pointer-events-auto inline-flex max-w-[min(24rem,calc(100vw-1.5rem))] items-start gap-2.5 rounded-[10px] border border-line bg-surface-solid px-3.5 py-2.5 text-ink shadow-sm ${
                    t.tone === "error"
                      ? "border-[var(--danger)]/25"
                      : t.tone === "success"
                        ? "border-[var(--olive)]/25"
                        : t.tone === "info"
                          ? "border-[var(--accent)]/20"
                          : "border-line"
                  }`}
                  role={t.tone === "error" ? "alert" : "status"}
                >
                  {t.tone === "loading" ? (
                    <Spinner
                      size="sm"
                      className="!border-t-current mt-0.5 shrink-0 text-muted"
                    />
                  ) : (
                    <span
                      className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full opacity-80 ${
                        t.tone === "error"
                          ? "bg-[var(--danger)]"
                          : t.tone === "success"
                            ? "bg-[var(--olive)]"
                            : t.tone === "info"
                              ? "bg-[var(--accent)]"
                              : "bg-muted"
                      }`}
                      aria-hidden
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <p
                      className={`text-[13px] font-semibold leading-snug ${
                        t.tone === "error"
                          ? "text-[var(--danger)]"
                          : t.tone === "success"
                            ? "text-[var(--olive)]"
                            : t.tone === "loading"
                              ? "text-muted"
                              : "text-ink"
                      }`}
                    >
                      {t.title}
                    </p>
                    {t.message ? (
                      <p className="mt-0.5 text-[12px] font-normal leading-snug text-muted">
                        {t.message}
                      </p>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>,
            document.body,
          )
        : null}
    </ToastContext.Provider>
  );
}
