"use client";

import { useEffect, useId, useRef, useState } from "react";
import { formatINR } from "@/lib/format";

type PriceRangeSliderProps = {
  minBound: number;
  maxBound: number;
  minValue: number;
  maxValue: number;
  step?: number;
  onCommit: (min: number, max: number) => void;
};

/**
 * Dual-thumb range with local draft state so dragging stays smooth.
 * Catalog / URL updates only commit on pointer-up (or blur).
 */
export default function PriceRangeSlider({
  minBound,
  maxBound,
  minValue,
  maxValue,
  step = 100,
  onCommit,
}: PriceRangeSliderProps) {
  const id = useId();
  const lo = Math.min(minBound, maxBound);
  const hi = Math.max(minBound, maxBound);
  const span = Math.max(hi - lo, step);

  const [draftMin, setDraftMin] = useState(minValue);
  const [draftMax, setDraftMax] = useState(maxValue);
  const [active, setActive] = useState<"min" | "max" | null>(null);
  const dragging = useRef(false);
  const draftRef = useRef({ min: minValue, max: maxValue });

  useEffect(() => {
    draftRef.current = { min: draftMin, max: draftMax };
  }, [draftMin, draftMax]);

  useEffect(() => {
    if (dragging.current) return;
    setDraftMin(minValue);
    setDraftMax(maxValue);
  }, [minValue, maxValue]);

  function clampPair(nextMin: number, nextMax: number) {
    let a = Math.round(nextMin / step) * step;
    let b = Math.round(nextMax / step) * step;
    a = Math.max(lo, Math.min(a, hi));
    b = Math.max(lo, Math.min(b, hi));
    if (a > b) [a, b] = [b, a];
    if (b - a < step && hi - lo >= step) {
      if (active === "min") b = Math.min(hi, a + step);
      else if (active === "max") a = Math.max(lo, b - step);
      else if (a === draftRef.current.min) b = Math.min(hi, a + step);
      else a = Math.max(lo, b - step);
    }
    return { a, b };
  }

  function commit(a: number, b: number) {
    const { a: min, b: max } = clampPair(a, b);
    setDraftMin(min);
    setDraftMax(max);
    draftRef.current = { min, max };
    onCommit(min, max);
  }

  function endDrag() {
    if (!dragging.current) return;
    dragging.current = false;
    setActive(null);
    const { min, max } = draftRef.current;
    commit(min, max);
  }

  const leftPct = ((draftMin - lo) / span) * 100;
  const rightPct = ((draftMax - lo) / span) * 100;

  return (
    <div className="pt-1">
      <div className="relative h-9 touch-none select-none">
        <div className="absolute left-0 right-0 top-1/2 h-1.5 -translate-y-1/2 bg-cream-dark" />
        <div
          className="absolute top-1/2 h-1.5 -translate-y-1/2 bg-terracotta"
          style={{
            left: `${leftPct}%`,
            width: `${Math.max(0, rightPct - leftPct)}%`,
          }}
        />
        <input
          aria-label="Minimum price"
          type="range"
          min={lo}
          max={hi}
          step={step}
          value={draftMin}
          onPointerDown={() => {
            dragging.current = true;
            setActive("min");
          }}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onChange={(e) => {
            const next = Number(e.target.value);
            const { a, b } = clampPair(next, Math.max(next, draftMax));
            setDraftMin(a);
            setDraftMax(b);
          }}
          className="price-range-thumb absolute inset-0 w-full appearance-none bg-transparent"
          style={{ zIndex: active === "min" || draftMin > hi - span * 0.15 ? 4 : 2 }}
        />
        <input
          aria-label="Maximum price"
          type="range"
          min={lo}
          max={hi}
          step={step}
          value={draftMax}
          onPointerDown={() => {
            dragging.current = true;
            setActive("max");
          }}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onChange={(e) => {
            const next = Number(e.target.value);
            const { a, b } = clampPair(Math.min(next, draftMin), next);
            setDraftMin(a);
            setDraftMax(b);
          }}
          className="price-range-thumb absolute inset-0 w-full appearance-none bg-transparent"
          style={{ zIndex: active === "max" || draftMax < lo + span * 0.15 ? 4 : 3 }}
        />
      </div>
      <div className="mt-2 flex items-center justify-between gap-3 text-xs text-muted">
        <label className="flex flex-col gap-1">
          <span className="text-[10px] uppercase tracking-[0.12em]">Min</span>
          <input
            id={`${id}-min`}
            type="number"
            min={lo}
            max={hi}
            step={step}
            value={draftMin}
            onChange={(e) => {
              const n = Number(e.target.value);
              if (!Number.isFinite(n)) return;
              const { a, b } = clampPair(n, draftMax);
              setDraftMin(a);
              setDraftMax(b);
            }}
            onBlur={() => commit(draftMin, draftMax)}
            className="w-[5.5rem] border border-line bg-white px-2 py-1.5 text-ink tabular-nums outline-none focus:border-terracotta"
          />
        </label>
        <span className="pt-4 text-ink/40">—</span>
        <label className="flex flex-col gap-1 text-right">
          <span className="text-[10px] uppercase tracking-[0.12em]">Max</span>
          <input
            id={`${id}-max`}
            type="number"
            min={lo}
            max={hi}
            step={step}
            value={draftMax}
            onChange={(e) => {
              const n = Number(e.target.value);
              if (!Number.isFinite(n)) return;
              const { a, b } = clampPair(draftMin, n);
              setDraftMin(a);
              setDraftMax(b);
            }}
            onBlur={() => commit(draftMin, draftMax)}
            className="w-[5.5rem] border border-line bg-white px-2 py-1.5 text-right text-ink tabular-nums outline-none focus:border-terracotta"
          />
        </label>
      </div>
      <p className="mt-2 text-[11px] text-ink/70">
        {formatINR(draftMin)} – {formatINR(draftMax)}
      </p>
    </div>
  );
}
