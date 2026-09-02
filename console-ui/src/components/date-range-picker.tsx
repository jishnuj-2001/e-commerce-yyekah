"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Button, SegmentedControl } from "@/components/ui-kit";
import {
  DATE_FIELD_QUICK,
  DATE_PRESETS,
  formatDateRangeLabel,
  formatDisplayDate,
  isDateInRange,
  rangeForPreset,
  toISODate,
  type DatePreset,
} from "@/lib/date-range";

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

function parseISO(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function sameDay(a: Date, b: Date) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function monthMatrix(view: Date) {
  const first = new Date(view.getFullYear(), view.getMonth(), 1);
  const start = new Date(first);
  start.setDate(first.getDate() - first.getDay());
  const cells: Date[] = [];
  for (let i = 0; i < 42; i++) {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    cells.push(d);
  }
  return cells;
}

function normalizeRange(from: string, to: string) {
  if (!from && !to) return { from: "", to: "" };
  if (!from) return { from: to, to };
  if (!to) return { from, to: from };
  if (from <= to) return { from, to };
  return { from: to, to: from };
}

function RangeCalendarPopover({
  from,
  to,
  onChange,
  onClose,
  anchor,
}: {
  from: string;
  to: string;
  onChange: (next: { from: string; to: string }) => void;
  onClose: () => void;
  anchor: DOMRect;
}) {
  const initial = from || to;
  const [view, setView] = useState(() =>
    initial ? parseISO(initial) : new Date(),
  );
  const [draftFrom, setDraftFrom] = useState(from);
  const [draftTo, setDraftTo] = useState(to);
  const [rangeStart, setRangeStart] = useState<string | null>(null);
  const cells = useMemo(() => monthMatrix(view), [view]);
  const today = new Date();

  const top = Math.min(anchor.bottom + 8, window.innerHeight - 400);
  const left = Math.min(Math.max(8, anchor.left), window.innerWidth - 300);

  function applyRange(nextFrom: string, nextTo: string, close = true) {
    const norm = normalizeRange(nextFrom, nextTo);
    onChange(norm);
    if (close) onClose();
  }

  function onDayClick(d: Date) {
    const iso = toISODate(d);
    if (!rangeStart) {
      setRangeStart(iso);
      setDraftFrom(iso);
      setDraftTo(iso);
      return;
    }
    let a = rangeStart;
    let b = iso;
    if (a > b) [a, b] = [b, a];
    setDraftFrom(a);
    setDraftTo(b);
    setRangeStart(null);
    applyRange(a, b, true);
  }

  return createPortal(
    <>
      <button
        type="button"
        className="fixed inset-0 z-[280] cursor-default bg-transparent"
        aria-label="Close calendar"
        onClick={onClose}
      />
      <div
        className="fixed z-[290] w-[280px] rounded-[10px] border border-line bg-surface-solid p-3 shadow-lg"
        style={{ top, left }}
        role="dialog"
        aria-label="Choose dates"
      >
        <div className="mb-2 flex items-center justify-between gap-2">
          <p className="text-sm font-semibold text-ink">
            {view.toLocaleDateString("en-IN", {
              month: "long",
              year: "numeric",
            })}
          </p>
          <div className="flex items-center gap-1">
            <button
              type="button"
              className="cal-nav-btn"
              aria-label="Previous month"
              onClick={() =>
                setView(new Date(view.getFullYear(), view.getMonth() - 1, 1))
              }
            >
              ‹
            </button>
            <button
              type="button"
              className="cal-nav-btn"
              aria-label="Next month"
              onClick={() =>
                setView(new Date(view.getFullYear(), view.getMonth() + 1, 1))
              }
            >
              ›
            </button>
          </div>
        </div>
        <p className="mb-2 text-[11px] text-muted">
          {rangeStart
            ? "Pick end date — or use a quick range below"
            : "Click a day, then end date for a range · same day twice for one day"}
        </p>
        <div className="mb-1 grid grid-cols-7 gap-0.5">
          {WEEKDAYS.map((d) => (
            <span
              key={d}
              className="py-1 text-center text-[10px] font-medium uppercase tracking-wide text-muted"
            >
              {d}
            </span>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-0.5">
          {cells.map((d) => {
            const inMonth = d.getMonth() === view.getMonth();
            const iso = toISODate(d);
            const isStart = draftFrom === iso;
            const isEnd = draftTo === iso;
            const inRange =
              draftFrom &&
              draftTo &&
              isDateInRange(iso, draftFrom, draftTo) &&
              !isStart &&
              !isEnd;
            const isSel = isStart || isEnd;
            const isToday = sameDay(d, today);
            return (
              <button
                key={d.toISOString()}
                type="button"
                className={`cal-day ${isSel ? "is-selected" : ""} ${
                  inRange ? "is-in-range" : ""
                } ${isToday && !isSel ? "is-today" : ""} ${
                  inMonth ? "" : "is-muted"
                }`}
                onClick={() => onDayClick(d)}
              >
                {d.getDate()}
              </button>
            );
          })}
        </div>
        <div className="mt-2 flex flex-wrap gap-1 border-t border-line/60 pt-2">
          {DATE_FIELD_QUICK.map((chip) => {
            const active =
              chip.value !== "clear" &&
              (() => {
                const r = rangeForPreset(chip.value);
                return draftFrom === r.from && draftTo === r.to;
              })();
            return (
              <Button
                key={chip.value}
                type="button"
                size="sm"
                variant={active ? "primary" : "secondary"}
                className="!h-7 !min-h-7 !px-2 !text-[11px]"
                onClick={() => {
                  if (chip.value === "clear") {
                    setDraftFrom("");
                    setDraftTo("");
                    setRangeStart(null);
                    applyRange("", "", true);
                    return;
                  }
                  const r = rangeForPreset(chip.value);
                  setDraftFrom(r.from);
                  setDraftTo(r.to);
                  setRangeStart(null);
                  applyRange(r.from, r.to, true);
                }}
              >
                {chip.label}
              </Button>
            );
          })}
        </div>
      </div>
    </>,
    document.body,
  );
}

/** Single date filter — one day or a range, with quick selectors in the popover. */
export function DateFilter({
  from,
  to,
  onChange,
  label = "Dates",
}: {
  from: string;
  to: string;
  onChange: (next: { from: string; to: string }) => void;
  label?: string;
}) {
  const btnRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const display = formatDateRangeLabel(from, to);

  useEffect(() => {
    if (!open || !btnRef.current) return;
    setRect(btnRef.current.getBoundingClientRect());
  }, [open]);

  return (
    <div className="inline-flex min-w-0 items-center gap-2">
      <span className="shrink-0 text-xs font-medium text-muted">{label}</span>
      <button
        ref={btnRef}
        type="button"
        className={`select-trigger h-8 min-h-8 max-w-[14rem] !px-2.5 !text-[13px] ${
          open ? "is-open" : ""
        } ${!from && !to ? "!text-muted" : ""}`}
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="dialog"
        aria-expanded={open}
      >
        <span className="min-w-0 flex-1 truncate text-left">{display}</span>
        <svg
          className="h-3.5 w-3.5 shrink-0 text-muted"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          aria-hidden
        >
          <rect x="3.5" y="5" width="17" height="15" rx="2.5" />
          <path d="M8 3.5v3M16 3.5v3M3.5 10h17" strokeLinecap="round" />
        </svg>
      </button>
      {open && rect ? (
        <RangeCalendarPopover
          from={from}
          to={to}
          anchor={rect}
          onChange={onChange}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </div>
  );
}

/** @deprecated Prefer DateFilter — kept for finance/dashboard segmented layouts. */
export function DateField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (iso: string) => void;
}) {
  return (
    <DateFilter
      label={label}
      from={value}
      to={value}
      onChange={({ from }) => onChange(from)}
    />
  );
}

export function DateRangePicker({
  from,
  to,
  preset,
  onPreset,
  onApply,
}: {
  from: string;
  to: string;
  preset: DatePreset;
  onPreset: (preset: DatePreset, next: { from: string; to: string }) => void;
  onApply: (next: { from: string; to: string }) => void;
}) {
  return (
    <div className="flex w-full flex-col gap-2">
      <div className="overflow-x-auto pb-0.5">
        <SegmentedControl
          value={preset === "custom" ? "30" : preset}
          onChange={(v) => {
            const next = rangeForPreset(v as DatePreset);
            onPreset(v as DatePreset, next);
          }}
          options={DATE_PRESETS.filter((p) => p.value !== "custom").map(
            (p) => ({
              value: p.value,
              label: p.label,
            }),
          )}
        />
      </div>
      <DateFilter
        from={from}
        to={to}
        label="Range"
        onChange={(next) => onApply(next)}
      />
    </div>
  );
}

export { formatDisplayDate as formatDisplay };
