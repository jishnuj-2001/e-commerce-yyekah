"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";

type DialOption = {
  value: string;
  label: string;
  iso?: string;
};

/** Compact country dial dropdown — closed value shows +dial only. */
export function DialSelect({
  value,
  onChange,
  options,
  "aria-label": ariaLabel = "Country code",
}: {
  value: string;
  onChange: (dial: string) => void;
  options: DialOption[];
  "aria-label"?: string;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  const selected = options.find((o) => o.value === value);

  useEffect(() => {
    if (!open) return;
    function onDoc(e: MouseEvent) {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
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

  return (
    <div
      ref={rootRef}
      className={`relative min-w-[4.75rem] max-w-[5.75rem] shrink-0 ${
        open ? "z-[100]" : "z-0"
      }`}
    >
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-label={ariaLabel}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={onTriggerKey}
        className={`select-trigger dial-select-trigger h-9 min-h-9 w-full !px-2.5 !text-[0.8125rem] tabular-nums ${
          open ? "is-open" : ""
        }`}
      >
        <span className="min-w-0 flex-1 truncate text-left font-medium">
          +{value}
        </span>
        <svg
          className={`h-3 w-3 shrink-0 text-muted transition-transform duration-200 ${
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
      {open ? (
        <div
          className="select-menu !left-0 !right-auto !flex !w-[min(18rem,calc(100vw-2rem))] !min-w-[14rem] flex-col overflow-hidden p-0"
          role="presentation"
        >
          <ul
            id={listId}
            role="listbox"
            className="select-menu-list max-h-52"
            aria-label={ariaLabel}
          >
            {options.map((o) => {
              const active = o.value === value;
              return (
                <li key={`${o.iso ?? o.value}-${o.value}`} role="presentation">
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
                    <span className="min-w-0 flex-1 text-left">
                      <span className="block truncate">{o.label}</span>
                      <span className="mt-0.5 block text-[11px] text-muted tabular-nums">
                        +{o.value}
                      </span>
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
            })}
          </ul>
        </div>
      ) : null}
      {selected ? (
        <span className="sr-only">{selected.label}</span>
      ) : null}
    </div>
  );
}
