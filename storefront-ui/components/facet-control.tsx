"use client";

import { useMemo, useState, type ReactNode } from "react";

const LIST_PREVIEW = 6;
const SWATCH_PREVIEW = 12;

/**
 * Accordion filter section — only one open at a time.
 * When closed but has an active selection, the header stays highlighted.
 */
export function FilterAccordionSection({
  id,
  title,
  openId,
  onOpenChange,
  activeCount = 0,
  summary,
  children,
}: {
  id: string;
  title: string;
  openId: string | null;
  onOpenChange: (id: string | null) => void;
  /** How many values are selected in this facet (for closed-state highlight). */
  activeCount?: number;
  /** Short label shown when closed + selected, e.g. "Kurtas" or "2 selected". */
  summary?: string | null;
  children: ReactNode;
}) {
  const open = openId === id;
  const hasActive = activeCount > 0;

  return (
    <div
      className={`border-b border-line last:border-b-0 transition-colors duration-150 ${
        hasActive && !open ? "bg-[color:var(--madder)]/[0.06]" : ""
      }`}
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={() => onOpenChange(open ? null : id)}
        className={`flex w-full items-center justify-between gap-2 py-3 text-left transition duration-300 ${
          hasActive ? "text-ink" : "text-ink/80"
        }`}
      >
        <span className="min-w-0 flex-1">
          <span
            className={`block text-[11px] font-medium uppercase tracking-[0.14em] ${
              hasActive ? "text-ink" : "text-muted"
            }`}
          >
            {title}
            {hasActive ? (
              <span className="ml-1.5 font-sans normal-case tracking-normal text-ink">
                · {activeCount}
              </span>
            ) : null}
          </span>
          {!open && summary ? (
            <span className="mt-0.5 block truncate text-[11px] font-normal normal-case tracking-normal text-ink/70">
              {summary}
            </span>
          ) : null}
        </span>
        <span
          className="flex h-8 w-8 shrink-0 items-center justify-center text-[22px] leading-none text-ink/55 transition-transform duration-300"
          aria-hidden
        >
          {open ? "×" : "+"}
        </span>
      </button>
      <div className={`facet-accordion-body ${open ? "is-open" : ""}`}>
        <div>
          <div className="pb-3.5 pt-0.5">{children}</div>
        </div>
      </div>
    </div>
  );
}

type FacetOption = {
  value: string;
  label: string;
  hex?: string | null;
  count?: number;
};

export function FacetOptionList({
  options,
  selected,
  multi,
  name,
  uiType,
  onToggle,
  showCounts = false,
}: {
  options: FacetOption[];
  selected: string[];
  multi: boolean;
  name: string;
  uiType: string;
  onToggle: (value: string) => void;
  /** Attribute chips hide counts by default. */
  showCounts?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const [query, setQuery] = useState("");
  const preview = uiType === "SWATCH" ? SWATCH_PREVIEW : LIST_PREVIEW;
  const searchable = options.length > preview + 6;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (o) =>
        o.label.toLowerCase().includes(q) ||
        o.value.toLowerCase().includes(q),
    );
  }, [options, query]);

  const visible = expanded || query ? filtered : filtered.slice(0, preview);
  const hiddenCount = Math.max(0, filtered.length - preview);

  if (!options.length) return null;

  return (
    <div className="mt-1">
      {searchable ? (
        <input
          type="search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setExpanded(true);
          }}
          placeholder={`Search ${name}…`}
          className="mb-2.5 w-full border border-line bg-white px-2.5 py-1.5 text-xs text-ink outline-none placeholder:text-muted focus:border-ink"
        />
      ) : null}

      {uiType === "SWATCH" ? (
        <div className="flex flex-wrap gap-2">
          {visible.map((o, i) => {
            const on = selected.includes(o.value);
            return (
              <button
                key={o.value}
                type="button"
                title={o.label}
                onClick={() => onToggle(o.value)}
                style={{
                  background: o.hex || "#C4A484",
                  animationDelay: `${Math.min(i, 12) * 28}ms`,
                }}
                className={`facet-option-chip h-7 w-7 shrink-0 rounded-full border transition duration-150 ${
                  on
                    ? "border-[color:var(--madder)] ring-2 ring-[color:var(--madder)]/35 scale-105"
                    : "border-line"
                }`}
                aria-pressed={on}
              />
            );
          })}
        </div>
      ) : (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={name}>
          {visible.map((o, i) => {
            const on = selected.includes(o.value);
            return (
              <button
                key={o.value}
                type="button"
                onClick={() => onToggle(o.value)}
                aria-pressed={on}
                style={{ animationDelay: `${Math.min(i, 12) * 28}ms` }}
                className={`facet-option-chip max-w-full border px-2.5 py-1.5 text-left text-[11px] leading-snug transition duration-150 ${
                  on
                    ? "border-[color:var(--madder)] bg-[color:var(--madder)]/12 text-ink"
                    : "border-line text-ink/75 hover:border-ink/35"
                }`}
              >
                <span className="break-words">{o.label}</span>
                {showCounts && o.count != null && o.count > 0 ? (
                  <span className={on ? "text-[color:var(--madder)]" : "text-muted"}>
                    {" "}
                    · {o.count}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      )}

      {!query && hiddenCount > 0 ? (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="mt-2.5 text-[11px] uppercase tracking-wider text-ink transition hover:underline"
        >
          {expanded ? "Show less" : `+${hiddenCount} more`}
        </button>
      ) : null}
      {query && filtered.length === 0 ? (
        <p className="mt-2 text-xs text-muted">No matches</p>
      ) : null}
    </div>
  );
}

/** Active filters as a wrapping chip cloud — no horizontal scroll. */
export function FilterChipRow({
  chips,
  onRemove,
  onClearAll,
}: {
  chips: { key: string; value: string; label: string }[];
  onRemove: (key: string, value: string) => void;
  onClearAll: () => void;
}) {
  if (!chips.length) return null;
  return (
    <div className="mb-6 flex flex-wrap items-start gap-x-3 gap-y-2">
      <div className="flex min-w-0 flex-1 flex-wrap gap-1.5">
        {chips.map((chip) => (
          <button
            key={`${chip.key}-${chip.value}`}
            type="button"
            onClick={() => onRemove(chip.key, chip.value)}
            className="inline-flex max-w-full items-center gap-2 border border-line bg-white px-2.5 py-1.5 text-[11px] text-ink transition hover:border-ink/50"
          >
            <span className="min-w-0 break-words text-left">{chip.label}</span>
            <span
              className="flex h-5 w-5 shrink-0 items-center justify-center text-lg leading-none text-ink/45"
              aria-hidden
            >
              ×
            </span>
          </button>
        ))}
      </div>
      <button
        type="button"
        onClick={onClearAll}
        className="shrink-0 pt-0.5 text-[11px] uppercase tracking-wider text-muted underline-offset-2 hover:text-ink hover:underline"
      >
        Clear all
      </button>
    </div>
  );
}

/** Horizontal category nav — mobile/tablet; wrap on large screens. */
export function CategoryScrollRow({
  options,
  value,
  onChange,
  allLabel = "All",
}: {
  options: string[];
  value: string;
  onChange: (value: string) => void;
  allLabel?: string;
}) {
  const items = options.length ? options : [allLabel];
  return (
    <nav
      className="flex snap-x snap-mandatory gap-2 overflow-x-auto overscroll-x-contain pb-1 [-ms-overflow-style:none] [scrollbar-width:none] md:gap-2.5 lg:flex-wrap lg:gap-x-4 lg:gap-y-2 lg:overflow-visible lg:border-b lg:border-line lg:pb-3 lg:[&::-webkit-scrollbar]:auto [&::-webkit-scrollbar]:hidden"
      aria-label="Shop categories"
    >
      {items.map((c) => {
        const active = value === c;
        return (
          <button
            key={c}
            type="button"
            onClick={() => onChange(c)}
            className={`relative shrink-0 snap-start whitespace-nowrap border px-3.5 py-2 text-[10px] font-medium uppercase tracking-[0.14em] transition duration-200 sm:text-[11px] lg:border-0 lg:bg-transparent lg:px-0 lg:py-0 lg:pb-1 lg:font-normal ${
              active
                ? "border-ink bg-ink/[0.04] text-ink lg:bg-transparent"
                : "border-line bg-white text-muted hover:border-ink/25 hover:text-ink lg:border-0 lg:bg-transparent lg:hover:text-ink/70"
            }`}
          >
            {c}
            <span
              className={`absolute inset-x-0 bottom-0 hidden h-px origin-left bg-ink transition duration-300 lg:block ${
                active ? "scale-x-100 opacity-100" : "scale-x-0 opacity-0"
              }`}
              aria-hidden
            />
          </button>
        );
      })}
    </nav>
  );
}

/** Single-choice chips that wrap for long labels. */
export function SingleSelectChips({
  options,
  value,
  onChange,
  allLabel = "All",
}: {
  options: (string | { value: string; label: string })[];
  value: string | null;
  onChange: (value: string | null) => void;
  allLabel?: string;
}) {
  const items = options
    .map((o) =>
      typeof o === "string"
        ? { value: o, label: o }
        : { value: o.value, label: o.label || o.value },
    )
    .filter((o) => o.value && o.value !== "All");
  if (!items.length) return null;
  const active = !value || value === "All" ? null : value;

  return (
    <div className="mt-1 flex flex-wrap gap-1.5">
      <button
        type="button"
        onClick={() => onChange(null)}
        style={{ animationDelay: "0ms" }}
        className={`facet-option-chip border px-2.5 py-1.5 text-[11px] transition duration-300 ${
          active === null
            ? "border-[color:var(--madder)] bg-[color:var(--madder)]/12 text-ink"
            : "border-ink/15 text-ink/70 hover:border-ink/40"
        }`}
      >
        {allLabel}
      </button>
      {items.map((opt, i) => {
        const on = active === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            onClick={() => onChange(on ? null : opt.value)}
            style={{ animationDelay: `${Math.min(i + 1, 12) * 28}ms` }}
            className={`facet-option-chip max-w-full border px-2.5 py-1.5 text-left text-[11px] leading-snug transition duration-300 ${
              on
                ? "border-[color:var(--madder)] bg-[color:var(--madder)]/12 text-ink"
                : "border-ink/15 text-ink/70 hover:border-ink/40"
            }`}
          >
            <span className="break-words">{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}

const SIZE_PREVIEW = 8;

export function SizeOptionGrid({
  sizes,
  selected,
  onToggle,
}: {
  sizes: string[];
  selected: string | null;
  onToggle: (size: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  if (!sizes.length) {
    return <p className="mt-3 text-xs text-muted">No sizes yet</p>;
  }
  const visible = expanded ? sizes : sizes.slice(0, SIZE_PREVIEW);
  const hidden = Math.max(0, sizes.length - SIZE_PREVIEW);
  return (
    <div className="mt-1">
      <div className="grid grid-cols-4 gap-1.5">
        {visible.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => onToggle(s)}
            className={`border px-1 py-1.5 text-[11px] transition ${
              selected === s
                ? "border-[color:var(--madder)] bg-[color:var(--madder)]/12 text-ink"
                : "border-line hover:border-ink/40"
            }`}
          >
            <span className="block truncate">{s}</span>
          </button>
        ))}
      </div>
      {hidden > 0 ? (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="mt-2 text-[11px] uppercase tracking-wider text-ink/60 transition hover:text-ink hover:underline"
        >
          {expanded ? "Show less" : `+${hidden} more`}
        </button>
      ) : null}
    </div>
  );
}
