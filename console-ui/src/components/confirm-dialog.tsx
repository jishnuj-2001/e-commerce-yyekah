"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui-kit";

export type ConfirmOptions = {
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Optional middle/tertiary action (e.g. Discard while confirm = Save draft) */
  altLabel?: string;
  /** danger = destructive (delete/cancel); default = primary terracotta */
  tone?: "danger" | "default";
  /**
   * Require typing this exact string before Confirm enables
   * (guards accidental money / destructive actions).
   */
  requireText?: string;
  requireTextLabel?: string;
};

/** true = confirm, false = cancel, 'alt' = altLabel button */
export type ConfirmResult = boolean | "alt";

type ConfirmFn = (options: ConfirmOptions) => Promise<ConfirmResult>;

type Pending = ConfirmOptions & {
  resolve: (value: ConfirmResult) => void;
};

const ConfirmContext = createContext<ConfirmFn | null>(null);

export function useConfirm(): ConfirmFn {
  const ctx = useContext(ConfirmContext);
  if (!ctx) {
    return async (options) =>
      typeof window !== "undefined"
        ? window.confirm(
            [options.title, options.description].filter(Boolean).join("\n\n"),
          )
        : false;
  }
  return ctx;
}

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<Pending | null>(null);
  const [typed, setTyped] = useState("");
  const [mounted, setMounted] = useState(false);
  const pendingRef = useRef<Pending | null>(null);

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    pendingRef.current = pending;
  }, [pending]);

  const confirm = useCallback<ConfirmFn>((options) => {
    return new Promise<ConfirmResult>((resolve) => {
      // Resolve any previous open dialog as cancelled
      pendingRef.current?.resolve(false);
      setTyped("");
      setPending({ ...options, resolve });
    });
  }, []);

  const close = useCallback((value: ConfirmResult) => {
    pendingRef.current?.resolve(value);
    setPending(null);
    setTyped("");
  }, []);

  useEffect(() => {
    if (!pending) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        close(false);
      }
    };
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [pending, close]);

  const api = useMemo(() => confirm, [confirm]);

  const tone = pending?.tone ?? "default";
  const confirmLabel = pending?.confirmLabel ?? "Confirm";
  const cancelLabel = pending?.cancelLabel ?? "Cancel";
  const altLabel = pending?.altLabel;
  const requireText = pending?.requireText?.trim() || "";
  const requireOk = !requireText || typed.trim() === requireText;

  return (
    <ConfirmContext.Provider value={api}>
      {children}
      {mounted && pending
        ? createPortal(
            <div
              className="fixed inset-0 z-[320] flex items-center justify-center p-4"
              role="presentation"
            >
              <button
                type="button"
                className="absolute inset-0 bg-ink/35 backdrop-blur-md transition-opacity"
                aria-label="Dismiss"
                onClick={() => close(false)}
              />
              <div
                role="alertdialog"
                aria-modal="true"
                aria-labelledby="confirm-dialog-title"
                aria-describedby={
                  pending.description ? "confirm-dialog-desc" : undefined
                }
                className="confirm-dialog glass-panel relative z-10 w-full max-w-md overflow-hidden !rounded-[22px] !shadow-[0_24px_64px_rgba(15,23,42,0.18)]"
              >
                <div className="border-b border-line/70 px-5 py-4">
                  <p className="text-[10px] font-medium uppercase tracking-[0.16em] text-muted">
                    {tone === "danger" ? "Please confirm" : "Confirmation"}
                  </p>
                  <h2
                    id="confirm-dialog-title"
                    className="mt-1.5 text-lg font-semibold tracking-tight text-ink"
                  >
                    {pending.title}
                  </h2>
                </div>
                {pending.description ? (
                  <p
                    id="confirm-dialog-desc"
                    className="px-5 py-4 text-sm leading-relaxed text-ink-soft"
                  >
                    {pending.description}
                  </p>
                ) : (
                  <div className="h-2" />
                )}
                {requireText ? (
                  <div className="border-t border-line/50 px-5 py-3">
                    <label className="block text-xs text-muted">
                      {pending.requireTextLabel ||
                        `Type ${requireText} to confirm`}
                      <input
                        className="mt-1.5 w-full rounded-lg border border-line bg-white px-3 py-2 text-sm text-ink outline-none focus:border-terracotta"
                        value={typed}
                        onChange={(e) => setTyped(e.target.value)}
                        autoComplete="off"
                        spellCheck={false}
                      />
                    </label>
                  </div>
                ) : null}
                <div className="panel-toolbar flex flex-wrap justify-end gap-2 border-t border-line/70 px-5 py-3.5">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => close(false)}
                    autoFocus={!requireText}
                  >
                    {cancelLabel}
                  </Button>
                  {altLabel ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => close("alt")}
                    >
                      {altLabel}
                    </Button>
                  ) : null}
                  <Button
                    variant={tone === "danger" ? "danger" : "primary"}
                    size="sm"
                    disabled={!requireOk}
                    onClick={() => close(true)}
                  >
                    {confirmLabel}
                  </Button>
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </ConfirmContext.Provider>
  );
}
