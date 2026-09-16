"use client";

import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { Thumb } from "@/components/thumb";
import { Button } from "@/components/ui-kit";

export function ListPagination({
  page,
  totalPages,
  total,
  pageSize,
  onPageChange,
  className = "",
}: {
  page: number;
  totalPages: number;
  total: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  className?: string;
}) {
  if (total === 0) return null;
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);

  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-2 border-t border-line px-3 py-2.5 ${className}`}
    >
      <p className="text-[11px] text-muted">
        {from}–{to} of {total}
      </p>
      <div className="flex items-center gap-1.5">
        <Button
          size="sm"
          variant="secondary"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          Prev
        </Button>
        <span className="inline-flex h-8 min-w-[4.5rem] items-center justify-center text-[11px] text-ink-soft">
          {page} / {totalPages}
        </span>
        <Button
          size="sm"
          variant="secondary"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
        >
          Next
        </Button>
      </div>
    </div>
  );
}

const SEARCH_THRESHOLD = 8;

type MenuPos = {
  top?: number;
  bottom?: number;
  left: number;
  width: number;
  maxHeight: number;
};

function useFloatingMenu(
  open: boolean,
  triggerRef: RefObject<HTMLElement | null>,
) {
  const [pos, setPos] = useState<MenuPos | null>(null);
  useLayoutEffect(() => {
    if (!open) {
      setPos(null);
      return;
    }
    const place = () => {
      const el = triggerRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const gap = 4;
      const width = Math.round(
        Math.min(Math.max(r.width, 160), window.innerWidth - 16),
      );
      const left = Math.min(
        Math.max(8, r.left),
        window.innerWidth - width - 8,
      );
      const below = window.innerHeight - r.bottom - 12;
      const above = r.top - 12;
      const openUp = below < 200 && above > below;
      const maxHeight = Math.max(140, Math.min(320, openUp ? above : below));
      setPos(
        openUp
          ? {
              bottom: window.innerHeight - r.top + gap,
              left,
              width,
              maxHeight,
            }
          : { top: r.bottom + gap, left, width, maxHeight },
      );
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, triggerRef]);
  return pos;
}

function FloatingSelectMenu({
  open,
  triggerRef,
  menuRef,
  children,
}: {
  open: boolean;
  triggerRef: RefObject<HTMLElement | null>;
  menuRef: RefObject<HTMLDivElement | null>;
  children: (maxHeight: number) => ReactNode;
}) {
  const pos = useFloatingMenu(open, triggerRef);
  if (!open || !pos || typeof document === "undefined") return null;
  return createPortal(
    <div
      ref={menuRef}
      className="select-menu select-menu--portal !flex flex-col overflow-hidden p-0"
      data-select-menu
      style={{
        position: "fixed",
        top: pos.top ?? "auto",
        bottom: pos.bottom ?? "auto",
        left: pos.left,
        width: pos.width,
        minWidth: 0,
        maxWidth: "calc(100vw - 16px)",
        zIndex: 400,
      }}
      role="presentation"
    >
      {children(pos.maxHeight)}
    </div>,
    document.body,
  );
}

export type ListSelectOption = {
  value: string;
  label: string;
  /** Optional secondary line (truncated) */
  detail?: string;
  /** Optional product / media thumbnail */
  imageUrl?: string | null;
};

export function ListSelect({
  value,
  onChange,
  options,
  label,
  className = "",
  searchable,
  placeholder = "Select",
}: {
  value: string;
  onChange: (value: string) => void;
  options: ListSelectOption[];
  label?: string;
  className?: string;
  /** Force search; auto-enabled when options exceed threshold */
  searchable?: boolean;
  placeholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listId = useId();
  const selected = options.find((o) => o.value === value);
  const showSearch =
    searchable ?? options.length >= SEARCH_THRESHOLD;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (o) =>
        o.label.toLowerCase().includes(q) ||
        o.value.toLowerCase().includes(q) ||
        (o.detail?.toLowerCase().includes(q) ?? false),
    );
  }, [options, query]);

  useEffect(() => {
    if (!open) {
      setQuery("");
      return;
    }
    function onDoc(e: MouseEvent) {
      const t = e.target as Node;
      if (rootRef.current?.contains(t) || menuRef.current?.contains(t)) return;
      setOpen(false);
    }
    function onKey(e: globalThis.KeyboardEvent) {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      setOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey, true);
    const t = window.setTimeout(() => searchRef.current?.focus(), 20);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey, true);
      window.clearTimeout(t);
    };
  }, [open]);

  function onTriggerKey(e: KeyboardEvent<HTMLButtonElement>) {
    if (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      setOpen(true);
    }
  }

  return (
    <div
      ref={rootRef}
      className={`inline-flex min-w-0 items-center gap-2 ${className}`}
    >
      {label ? (
        <span className="shrink-0 text-xs font-medium text-muted">{label}</span>
      ) : null}
      <div
        className={`relative min-w-0 flex-1 ${open ? "z-[100]" : "z-0"}`}
      >
        <button
          ref={triggerRef}
          type="button"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={listId}
          onClick={() => setOpen((v) => !v)}
          onKeyDown={onTriggerKey}
          className={`select-trigger w-full max-w-none ${open ? "is-open" : ""} ${
            selected && "imageUrl" in selected ? "!h-10" : ""
          }`}
          title={
            selected
              ? selected.detail
                ? `${selected.label} — ${selected.detail}`
                : selected.label
              : undefined
          }
        >
          {selected && "imageUrl" in selected ? (
            <Thumb
              src={selected.imageUrl}
              alt=""
              className="!h-8 !w-6"
            />
          ) : null}
          <span className="min-w-0 flex-1 truncate text-left">
            {selected?.label ?? placeholder}
          </span>
          <svg
            className={`h-3.5 w-3.5 shrink-0 text-muted transition-transform duration-200 ${
              open ? "rotate-180" : ""
            }`}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden
          >
            <path
              d="m6 9 6 6 6-6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
        <FloatingSelectMenu
          open={open}
          triggerRef={triggerRef}
          menuRef={menuRef}
        >
          {(maxHeight) => (
            <>
            {showSearch ? (
              <div className="select-menu-search shrink-0 p-2">
                <input
                  ref={searchRef}
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search…"
                  className="select-menu-search-input"
                  aria-label="Filter options"
                />
              </div>
            ) : null}
            <ul
              id={listId}
              role="listbox"
              className="select-menu-list"
              style={{ maxHeight: Math.max(120, maxHeight - (showSearch ? 52 : 8)) }}
              aria-label={label || "Options"}
            >
              {filtered.length === 0 ? (
                <li className="px-3 py-3 text-center text-xs text-muted">
                  No matches
                </li>
              ) : (
                filtered.map((o) => {
                  const active = o.value === value;
                  return (
                    <li key={o.value} role="presentation">
                      <button
                        type="button"
                        role="option"
                        aria-selected={active}
                        title={
                          o.detail ? `${o.label} — ${o.detail}` : o.label
                        }
                        className={`select-option ${active ? "is-active" : ""}`}
                        onClick={() => {
                          onChange(o.value);
                          setOpen(false);
                        }}
                      >
                        {"imageUrl" in o ? (
                          <Thumb
                            src={o.imageUrl}
                            alt=""
                            className="!h-10 !w-8"
                          />
                        ) : null}
                        <span className="min-w-0 flex-1 text-left">
                          <span className="block truncate">{o.label}</span>
                          {o.detail ? (
                            <span className="mt-0.5 block truncate text-[11px] text-muted">
                              {o.detail}
                            </span>
                          ) : null}
                        </span>
                        {active ? (
                          <svg
                            className="ml-2 h-3.5 w-3.5 shrink-0 text-[var(--accent)]"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2.2"
                            aria-hidden
                          >
                            <path
                              d="M5 12.5 10 17.5 19 7.5"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          </svg>
                        ) : null}
                      </button>
                    </li>
                  );
                })
              )}
            </ul>
            </>
          )}
        </FloatingSelectMenu>
      </div>
    </div>
  );
}

export function ListMultiSelect({
  value,
  onChange,
  options,
  label,
  className = "",
  searchable = true,
  emptyLabel = "Select…",
}: {
  value: string[];
  onChange: (value: string[]) => void;
  options: ListSelectOption[];
  label?: string;
  className?: string;
  searchable?: boolean;
  emptyLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listId = useId();
  const selectedSet = useMemo(() => new Set(value), [value]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (o) =>
        o.label.toLowerCase().includes(q) ||
        o.value.toLowerCase().includes(q) ||
        (o.detail?.toLowerCase().includes(q) ?? false),
    );
  }, [options, query]);

  const triggerLabel = useMemo(() => {
    if (value.length === 0) return emptyLabel;
    if (value.length === 1) {
      const hit = options.find((o) => o.value === value[0]);
      return hit?.label ?? value[0];
    }
    return `${value.length} selected`;
  }, [value, options, emptyLabel]);

  useEffect(() => {
    if (!open) {
      setQuery("");
      return;
    }
    function onDoc(e: MouseEvent) {
      const t = e.target as Node;
      if (rootRef.current?.contains(t) || menuRef.current?.contains(t)) return;
      setOpen(false);
    }
    function onKey(e: globalThis.KeyboardEvent) {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      setOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey, true);
    const t = window.setTimeout(() => searchRef.current?.focus(), 20);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey, true);
      window.clearTimeout(t);
    };
  }, [open]);

  function toggle(id: string) {
    if (selectedSet.has(id)) {
      onChange(value.filter((v) => v !== id));
    } else {
      onChange([...value, id]);
    }
  }

  return (
    <div
      ref={rootRef}
      className={`block min-w-0 ${className}`}
    >
      {label ? (
        <span className="mb-1 block text-xs font-medium text-muted">
          {label}
        </span>
      ) : null}
      <div className={`relative min-w-0 ${open ? "z-[100]" : "z-0"}`}>
        <button
          ref={triggerRef}
          type="button"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={listId}
          onClick={() => setOpen((v) => !v)}
          className={`select-trigger w-full max-w-none ${open ? "is-open" : ""}`}
        >
          <span className="min-w-0 flex-1 truncate text-left">
            {triggerLabel}
          </span>
          <svg
            className={`h-3.5 w-3.5 shrink-0 text-muted transition-transform duration-200 ${
              open ? "rotate-180" : ""
            }`}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden
          >
            <path
              d="m6 9 6 6 6-6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
        <FloatingSelectMenu
          open={open}
          triggerRef={triggerRef}
          menuRef={menuRef}
        >
          {(maxHeight) => {
            const chips = value.length > 0;
            const listMax = Math.max(
              120,
              maxHeight - (searchable ? 52 : 8) - (chips ? 44 : 0),
            );
            return (
              <>
            {searchable ? (
              <div className="select-menu-search shrink-0 p-2">
                <input
                  ref={searchRef}
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search…"
                  className="select-menu-search-input"
                  aria-label="Filter options"
                />
              </div>
            ) : null}
            {chips ? (
              <div className="flex max-h-16 shrink-0 flex-wrap gap-1 overflow-y-auto border-b border-line px-2 py-2">
                {value.map((id) => {
                  const hit = options.find((o) => o.value === id);
                  return (
                    <button
                      key={id}
                      type="button"
                      className="inline-flex max-w-full items-center gap-1 rounded-full border border-line bg-[var(--paper-deep)] px-2 py-0.5 text-[11px] text-ink"
                      onClick={() => toggle(id)}
                    >
                      <span className="truncate">{hit?.label ?? id}</span>
                      <span aria-hidden>×</span>
                    </button>
                  );
                })}
              </div>
            ) : null}
            <ul
              id={listId}
              role="listbox"
              aria-multiselectable="true"
              className="select-menu-list"
              style={{ maxHeight: listMax }}
              aria-label={label || "Options"}
            >
              {filtered.length === 0 ? (
                <li className="px-3 py-3 text-center text-xs text-muted">
                  No matches
                </li>
              ) : (
                filtered.map((o) => {
                  const active = selectedSet.has(o.value);
                  return (
                    <li key={o.value} role="presentation">
                      <button
                        type="button"
                        role="option"
                        aria-selected={active}
                        className={`select-option ${active ? "is-active" : ""}`}
                        onClick={() => toggle(o.value)}
                      >
                        {"imageUrl" in o ? (
                          <Thumb
                            src={o.imageUrl}
                            alt=""
                            className="!h-10 !w-8"
                          />
                        ) : null}
                        <span className="min-w-0 flex-1 text-left">
                          <span className="block truncate">{o.label}</span>
                          {o.detail ? (
                            <span className="mt-0.5 block truncate text-[11px] text-muted">
                              {o.detail}
                            </span>
                          ) : null}
                        </span>
                        {active ? (
                          <svg
                            className="ml-2 h-3.5 w-3.5 shrink-0 text-[var(--accent)]"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2.2"
                            aria-hidden
                          >
                            <path
                              d="M5 12.5 10 17.5 19 7.5"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          </svg>
                        ) : null}
                      </button>
                    </li>
                  );
                })
              )}
            </ul>
              </>
            );
          }}
        </FloatingSelectMenu>
      </div>
    </div>
  );
}

export function ListSearch({
  value,
  onChange,
  placeholder = "Search…",
  className = "",
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
}) {
  return (
    <label className={`search-field ${className}`}>
      <svg
        className="search-field-icon"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        aria-hidden
      >
        <circle cx="11" cy="11" r="6.5" />
        <path d="m16 16 3.5 3.5" strokeLinecap="round" />
      </svg>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="search-field-input"
      />
      {value ? (
        <button
          type="button"
          className="search-field-clear"
          aria-label="Clear search"
          onClick={() => onChange("")}
        >
          ×
        </button>
      ) : null}
    </label>
  );
}

export function CustomerSearchResults<T extends { email: string }>({
  items,
  onSelect,
  primaryLabel,
  metaLine,
  className = "",
}: {
  items: T[];
  onSelect: (item: T) => void;
  primaryLabel: (item: T) => string;
  metaLine: (item: T) => string;
  className?: string;
}) {
  if (items.length === 0) return null;
  return (
    <div
      className={`select-menu !static !mt-1 !flex !max-h-44 !w-full flex-col overflow-hidden p-0 shadow-md ${className}`}
      role="listbox"
      aria-label="Customer matches"
    >
      <ul className="select-menu-list !max-h-44">
        {items.map((item) => (
          <li key={primaryLabel(item)} role="presentation">
            <button
              type="button"
              role="option"
              className="select-option"
              onClick={() => onSelect(item)}
            >
              <span className="min-w-0 flex-1 text-left">
                <span className="block truncate text-sm font-medium">
                  {primaryLabel(item)}
                </span>
                {metaLine(item) ? (
                  <span className="mt-0.5 block truncate text-[11px] text-muted">
                    {metaLine(item)}
                  </span>
                ) : null}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
