"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import {
  lockStickyChromeScroll,
  PANEL_EXIT_MS,
  unlockStickyChromeScroll,
} from "@/lib/sticky-chrome-lock";

type ModalProps = {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  /** sheet: bottom on phone; drawer: bottom mobile / right desktop; center: dialog */
  variant?: "sheet" | "drawer" | "center";
  panelClassName?: string;
  backdropClassName?: string;
  rootClassName?: string;
  labelledBy?: string;
  panelStyle?: CSSProperties;
  rootStyle?: CSSProperties;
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
  panelStyle,
  rootStyle,
}: ModalProps) {
  const [mounted, setMounted] = useState(false);
  const [visible, setVisible] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const fallbackId = useId();
  const leaveTimer = useRef<number | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (leaveTimer.current) {
      window.clearTimeout(leaveTimer.current);
      leaveTimer.current = null;
    }
    if (open) {
      setVisible(true);
      setLeaving(false);
      return;
    }
    if (!visible) return;
    setLeaving(true);
    leaveTimer.current = window.setTimeout(() => {
      setVisible(false);
      setLeaving(false);
      leaveTimer.current = null;
    }, PANEL_EXIT_MS);
  }, [open, visible]);

  useEffect(() => {
    if (!visible) return;
    lockStickyChromeScroll();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      unlockStickyChromeScroll();
      window.removeEventListener("keydown", onKey);
    };
  }, [visible, onClose]);

  if (!mounted || !visible) return null;

  const rootCls =
    variant === "drawer"
      ? "modal-root modal-root-drawer"
      : "modal-root";
  const panelCls =
    variant === "center"
      ? "modal-panel-center"
      : variant === "drawer"
        ? "drawer-panel"
        : "modal-panel-sheet";
  const leaveCls = leaving ? "modal-is-leaving" : "";

  return createPortal(
    <div
      className={`${rootCls} ${rootClassName} ${leaveCls}`}
      style={rootStyle}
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
        style={panelStyle}
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </div>,
    document.body,
  );
}
