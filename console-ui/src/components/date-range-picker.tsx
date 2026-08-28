"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Button, SegmentedControl } from "@/components/ui-kit";
import {
  DATE_PRESETS,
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

function formatDisplay(iso: string) {
  if (!iso) return "Select";
  const d = parseISO(iso);
  return d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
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

function GlassCalendar({
  value,
  onChange,
  onClose,
  anchor,
}: {
  value: string;
  onChange: (iso: string) => void;
  onClose: () => void;
  anchor: DOMRect;
}) {
  const selected = value ? parseISO(value) : null;
  const [view, setView] = useState(() => selected || new Date());
  const cells = useMemo(() => monthMatrix(view), [view]);
  const today = new Date();

  const top = Math.min(anchor.bottom + 8, window.innerHeight - 360);
  const left = Math.min(Math.max(8, anchor.left), window.innerWidth - 300);

  return createPortal(
    <>
      <button
        type="button"
        className="fixed inset-0 z-[280] cursor-default bg-transparent"
        aria-label="Close calendar"
        onClick={onClose}
      />
      <div
        className="glass-calendar fixed z-[290] w-[280px] p-3"
        style={{ top, left }}
        role="dialog"
        aria-label="Choose date"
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
            const isSel = selected ? sameDay(d, selected) : false;
            const isToday = sameDay(d, today);
            return (
              <button
                key={d.toISOString()}
                type="button"
                className={`cal-day ${isSel ? "is-selected" : ""} ${
                  isToday && !isSel ? "is-today" : ""
                } ${inMonth ? "" : "is-muted"}`}
                onClick={() => {
                  onChange(toISODate(d));
                  onClose();
                }}
              >
                {d.getDate()}
              </button>
            );
          })}
        </div>
        <div className="mt-2 flex items-center justify-between border-t border-line/60 pt-2">
          <button
            type="button"
            className="text-xs font-medium text-terracotta hover:opacity-80"
            onClick={() => {
              onChange("");
              onClose();
            }}
          >
            Clear
          </button>
          <button
            type="button"
            className="text-xs font-medium text-ink hover:opacity-80"
            onClick={() => {
              onChange(toISODate(today));
              onClose();
            }}
          >
            Today
          </button>
        </div>
      </div>
    </>,
    document.body,
  );
}

function DateField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (iso: string) => void;
}) {
  const btnRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [rect, setRect] = useState<DOMRect | null>(null);

  useEffect(() => {
    if (!open || !btnRef.current) return;
    setRect(btnRef.current.getBoundingClientRect());
  }, [open]);

  return (
    <div className="flex items-center gap-1.5 text-xs text-muted">
      <span className="shrink-0">{label}</span>
      <button
        ref={btnRef}
        type="button"
        className="glass-date-trigger"
        onClick={() => setOpen((v) => !v)}
      >
        <span className={value ? "text-ink" : "text-muted"}>
          {formatDisplay(value)}
        </span>
        <svg
          className="h-3.5 w-3.5 text-muted"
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
        <GlassCalendar
          value={value}
          anchor={rect}
          onChange={onChange}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </div>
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
  const [draftFrom, setDraftFrom] = useState(from);
  const [draftTo, setDraftTo] = useState(to);

  useEffect(() => {
    setDraftFrom(from);
    setDraftTo(to);
  }, [from, to]);

  return (
    <div className="flex w-full flex-col gap-2">
      <div className="overflow-x-auto pb-0.5">
        <SegmentedControl
          value={preset === "custom" ? "30" : preset}
          onChange={(v) => {
            const next = rangeForPreset(v as DatePreset);
            setDraftFrom(next.from);
            setDraftTo(next.to);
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
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <DateField label="From" value={draftFrom} onChange={setDraftFrom} />
        <DateField label="To" value={draftTo} onChange={setDraftTo} />
        <Button
          size="sm"
          variant="secondary"
          onClick={() => onApply({ from: draftFrom, to: draftTo })}
        >
          Apply
        </Button>
      </div>
    </div>
  );
}
