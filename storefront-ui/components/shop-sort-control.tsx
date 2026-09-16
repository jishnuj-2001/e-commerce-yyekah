"use client";

import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { createPortal } from "react-dom";

type SortOption = { value: string; label: string };

const CLOSE_MS = 200;

/** Compact ink-theme sort control for shop toolbar. */
export function ShopSortControl({
  value,
  onChange,
  options,
}: {
  value: string;
  onChange: (value: string) => void;
  options: SortOption[];
}) {
  const [open, setOpen] = useState(false);
  const [rendered, setRendered] = useState(false);
  const [closing, setClosing] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [pos, setPos] = useState<{
    top: number;
    left: number;
    width: number;
    openUp: boolean;
  } | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLUListElement>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const listId = useId();
  const selected = options.find((o) => o.value === value) ?? options[0];

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    return () => {
      if (closeTimer.current) clearTimeout(closeTimer.current);
    };
  }, []);

  useEffect(() => {
    if (open) {
      if (closeTimer.current) {
        clearTimeout(closeTimer.current);
        closeTimer.current = null;
      }
      setClosing(false);
      setRendered(true);
      return;
    }
    if (!rendered) return;
    setClosing(true);
    closeTimer.current = setTimeout(() => {
      setRendered(false);
      setClosing(false);
      setPos(null);
      closeTimer.current = null;
    }, CLOSE_MS);
  }, [open, rendered]);

  useLayoutEffect(() => {
    if (!rendered || closing) return;
    const el = triggerRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const menuH = Math.min(220, options.length * 40 + 8);
    const spaceBelow = window.innerHeight - r.bottom;
    const openUp = spaceBelow < menuH + 12 && r.top > spaceBelow;
    setPos({
      top: openUp ? r.top - 4 : r.bottom + 4,
      left: Math.max(
        8,
        Math.min(r.right - Math.max(r.width, 168), window.innerWidth - 176),
      ),
      width: Math.max(r.width, 168),
      openUp,
    });
    const close = () => setOpen(false);
    window.addEventListener("resize", close);
    window.addEventListener("scroll", close, true);
    return () => {
      window.removeEventListener("resize", close);
      window.removeEventListener("scroll", close, true);
    };
  }, [rendered, closing, options.length]);

  useEffect(() => {
    if (!open) return;
    function onDoc(e: MouseEvent) {
      const t = e.target as Node;
      if (rootRef.current?.contains(t) || menuRef.current?.contains(t)) return;
      setOpen(false);
    }
    function onKey(e: globalThis.KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function onTriggerKey(e: KeyboardEvent<HTMLButtonElement>) {
    if (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      setOpen(true);
    }
  }

  const menu =
    mounted && rendered && pos
      ? createPortal(
          <ul
            ref={menuRef}
            id={listId}
            role="listbox"
            className={`shop-sort-menu ${closing ? "is-closing" : ""}`}
            style={{
              position: "fixed",
              left: pos.left,
              width: pos.width,
              zIndex: 120,
              ...(pos.openUp
                ? { bottom: window.innerHeight - pos.top, top: "auto" }
                : { top: pos.top }),
            }}
          >
            {options.map((o, i) => {
              const active = o.value === value;
              return (
                <li
                  key={o.value}
                  role="presentation"
                  style={{ animationDelay: closing ? "0ms" : `${i * 35}ms` }}
                  className={`shop-sort-option-wrap ${
                    closing ? "is-closing" : ""
                  }`}
                >
                  <button
                    type="button"
                    role="option"
                    aria-selected={active}
                    className={`shop-sort-option ${active ? "is-active" : ""}`}
                    onClick={() => {
                      onChange(o.value);
                      setOpen(false);
                    }}
                  >
                    {o.label}
                  </button>
                </li>
              );
            })}
          </ul>,
          document.body,
        )
      : null;

  return (
    <div ref={rootRef} className="relative min-w-0 max-w-full">
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={onTriggerKey}
        className={`shop-sort-trigger ${open ? "is-open" : ""}`}
      >
        <span className="truncate">{selected?.label ?? "Sort"}</span>
        <svg
          className={`h-3.5 w-3.5 shrink-0 transition-transform duration-300 ${
            open ? "rotate-180" : ""
          }`}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          aria-hidden
        >
          <path d="m6 9 6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {menu}
    </div>
  );
}
