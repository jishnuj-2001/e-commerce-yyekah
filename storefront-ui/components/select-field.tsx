"use client";

import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from "react";
import { createPortal } from "react-dom";

type SelectOption = { value: string; label: string };

type SelectFieldProps = {
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  label?: string;
  /** inline = label beside trigger (toolbar). stack = label above, full width (filters/forms). */
  layout?: "inline" | "stack";
  className?: string;
  /** Extra classes on the trigger button. */
  triggerClassName?: string;
  disabled?: boolean;
  id?: string;
};

type MenuPos = { top: number; left: number; width: number; openUp: boolean };

export function SelectField({
  value,
  onChange,
  options,
  label,
  layout = "inline",
  className = "",
  triggerClassName = "",
  disabled = false,
  id,
}: SelectFieldProps) {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [menuPos, setMenuPos] = useState<MenuPos | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLUListElement>(null);
  const listId = useId();
  const labelId = useId();
  const selected = options.find((o) => o.value === value) ?? options[0];
  const stacked = layout === "stack";

  useEffect(() => {
    setMounted(true);
  }, []);

  const updatePos = () => {
    const el = triggerRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const menuH = Math.min(280, options.length * 36 + 8);
    const spaceBelow = window.innerHeight - r.bottom;
    const openUp = spaceBelow < menuH + 12 && r.top > spaceBelow;
    setMenuPos({
      top: openUp ? r.top - 4 : r.bottom + 4,
      left: r.left,
      width: Math.max(r.width, 160),
      openUp,
    });
  };

  useLayoutEffect(() => {
    if (!open) {
      setMenuPos(null);
      return;
    }
    updatePos();
    const onResize = () => updatePos();
    /** Close on scroll so the portal does not float over the sticky header. */
    const onScroll = () => setOpen(false);
    window.addEventListener("resize", onResize);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onScroll, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, options.length]);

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
    if (disabled) return;
    if (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      setOpen(true);
    }
  }

  const menuStyle: CSSProperties | undefined = menuPos
    ? {
        position: "fixed",
        left: menuPos.left,
        width: menuPos.width,
        zIndex: 120,
        ...(menuPos.openUp
          ? { bottom: window.innerHeight - menuPos.top, top: "auto" }
          : { top: menuPos.top }),
      }
    : undefined;

  const menu =
    mounted && open && menuPos
      ? createPortal(
          <ul
            ref={menuRef}
            id={listId}
            role="listbox"
            className="select-menu select-menu-portal"
            style={menuStyle}
            aria-labelledby={label ? labelId : undefined}
          >
            {options.map((o) => {
              const active = o.value === value;
              return (
                <li key={o.value} role="presentation">
                  <button
                    type="button"
                    role="option"
                    aria-selected={active}
                    className={`select-option ${active ? "is-active" : ""}`}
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
    <div
      ref={rootRef}
      className={
        stacked
          ? `block w-full ${className}`
          : `inline-flex items-center gap-2 ${className}`
      }
    >
      {label ? (
        <span
          id={labelId}
          className={
            stacked
              ? "mb-2 block text-[11px] font-medium uppercase tracking-[0.14em] text-muted"
              : "text-xs text-muted"
          }
        >
          {label}
        </span>
      ) : null}
      <div className={stacked ? "relative w-full" : "relative"}>
        <button
          ref={triggerRef}
          id={id}
          type="button"
          disabled={disabled}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={listId}
          aria-labelledby={label ? labelId : undefined}
          onClick={() => {
            if (!disabled) setOpen((v) => !v);
          }}
          onKeyDown={onTriggerKey}
          className={`select-trigger ${stacked ? "is-block" : ""} ${
            open ? "is-open" : ""
          } ${triggerClassName}`}
        >
          <span className="truncate">{selected?.label ?? "Select"}</span>
          <svg
            className={`h-3.5 w-3.5 shrink-0 text-muted transition-transform ${
              open ? "rotate-180" : ""
            }`}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden
          >
            <path d="m6 9 6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </div>
      {menu}
    </div>
  );
}

export function Field({
  label,
  hint,
  children,
  className = "",
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <label className={`block ${className}`}>
      <span className="field-label">{label}</span>
      {children}
      {hint ? <p className="mt-1 text-[11px] text-muted">{hint}</p> : null}
    </label>
  );
}
