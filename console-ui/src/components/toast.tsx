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

type ToastItem = {
  id: number;
  message: string;
  tone: ToastTone;
  sticky?: boolean;
};

type ToastApi = {
  success: (message: string) => void;
  error: (message: string) => void;
  info: (message: string) => void;
  loading: (message: string) => number;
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
      timers.current.delete(id);
    }
  }, []);

  const dismiss = useCallback(
    (id: number) => {
      clearTimer(id);
      setItems((prev) => prev.filter((t) => t.id !== id));
    },
    [clearTimer],
  );

  const push = useCallback(
    (message: string, tone: ToastTone, sticky = false) => {
      const id = idRef.current++;
      setItems((prev) => {
        const next = [...prev.filter((t) => !(t.sticky && tone === "loading")), { id, message, tone, sticky }];
        return next.slice(-3);
      });
      if (!sticky) {
        const ms = tone === "error" ? 3600 : 2600;
        const timer = window.setTimeout(() => dismiss(id), ms);
        timers.current.set(id, timer);
      }
      return id;
    },
    [dismiss],
  );

  const api = useMemo<ToastApi>(
    () => ({
      success: (message) => {
        push(message, "success");
      },
      error: (message) => {
        push(message, "error");
      },
      info: (message) => {
        push(message, "info");
      },
      loading: (message) => push(message, "loading", true),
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
              className="island-toast-stack pointer-events-none fixed inset-x-0 top-3 z-[220] flex flex-col items-center gap-2 px-3"
              aria-live="polite"
            >
              {items.map((t) => (
                <div
                  key={t.id}
                  className={`island-toast pointer-events-auto ${
                    t.tone === "error"
                      ? "is-error"
                      : t.tone === "success"
                        ? "is-success"
                        : t.tone === "loading"
                          ? "is-loading"
                          : "is-info"
                  }`}
                  role={t.tone === "error" ? "alert" : "status"}
                >
                  {t.tone === "loading" ? (
                    <Spinner size="sm" className="!border-t-current shrink-0" />
                  ) : (
                    <span className="island-toast-dot" aria-hidden />
                  )}
                  <span className="min-w-0 truncate">{t.message}</span>
                </div>
              ))}
            </div>,
            document.body,
          )
        : null}
    </ToastContext.Provider>
  );
}
