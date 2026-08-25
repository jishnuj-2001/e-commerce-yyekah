"use client";

import { useEffect, useId, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

type ModalProps = {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  /** Visual variant: sheet slides up on phone; dialog scales in on sm+ */
  variant?: "sheet" | "center";
  panelClassName?: string;
  backdropClassName?: string;
  rootClassName?: string;
  labelledBy?: string;
};

export default function Modal({
  open,
  onClose,
  children,
  variant = "sheet",
  panelClassName = "",
  backdropClassName = "",
  rootClassName = "",
  labelledBy,
}: ModalProps) {
  const [mounted, setMounted] = useState(false);
  const fallbackId = useId();

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  if (!mounted || !open) return null;

  const panelCls =
    variant === "center" ? "modal-panel-center" : "modal-panel-sheet";

  return createPortal(
    <div
      className={`modal-root ${rootClassName}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby={labelledBy || fallbackId}
    >
      <button
        type="button"
        className={backdropClassName || "modal-backdrop"}
        aria-label="Close dialog"
        onClick={onClose}
      />
      <div
        className={`${panelCls} ${panelClassName}`}
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </div>,
    document.body,
  );
}
