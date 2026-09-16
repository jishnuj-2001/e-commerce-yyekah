"use client";

import { useEffect, useMemo, useState } from "react";
import Modal from "@/components/modal";
import type { Product } from "@/types";

type Unit = "cm" | "in";

function parseMeasureNumber(raw: string): number | null {
  const m = String(raw).trim().match(/^(-?\d+(?:\.\d+)?)/);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) ? n : null;
}

function convertValue(
  raw: string,
  from: Unit,
  to: Unit,
  displayMode: "rounded" | "auto" = "auto",
): string {
  if (from === to && displayMode === "auto") return raw;
  const n = parseMeasureNumber(raw);
  if (n == null) return raw;
  let converted = from === to ? n : from === "cm" ? n / 2.54 : n * 2.54;
  if (displayMode === "rounded") {
    if (to === "cm") return String(Math.round(converted));
    return String(Math.round(converted * 10) / 10);
  }
  const rounded =
    to === "in"
      ? Math.round(converted * 10) / 10
      : Math.round(converted * 10) / 10;
  return String(rounded);
}

function buildMatrix(bySize: Record<string, Record<string, string>>) {
  const sizes = Object.keys(bySize);
  const measureKeys = new Set<string>();
  for (const size of sizes) {
    for (const key of Object.keys(bySize[size] || {})) {
      measureKeys.add(key);
    }
  }
  return {
    sizes,
    measures: [...measureKeys],
  };
}

export function hasSizeGuideMeasurements(
  measurements: Product["measurements"] | undefined,
): boolean {
  const bySize = measurements?.bySize;
  if (!bySize || typeof bySize !== "object") return false;
  return Object.values(bySize).some(
    (row) => row && Object.keys(row).length > 0,
  );
}

export function SizeGuideMatrix({
  measurements,
  highlightSize,
  unitOverride,
}: {
  measurements: NonNullable<Product["measurements"]>;
  highlightSize?: string;
  unitOverride?: Unit;
}) {
  const sourceUnit: Unit =
    measurements.unit === "in" || measurements.unit === "cm"
      ? measurements.unit
      : "cm";
  const displayMode =
    measurements.displayMode === "rounded" ? "rounded" : "auto";
  const displayUnit = unitOverride ?? sourceUnit;
  const bySize = measurements.bySize || {};
  const { sizes, measures } = buildMatrix(bySize);

  if (!sizes.length || !measures.length) {
    return (
      <p className="text-sm text-ink/50">No measurements available.</p>
    );
  }

  return (
    <div className="overflow-x-auto overscroll-x-contain">
      <table className="min-w-full border-collapse text-left text-sm">
        <thead>
          <tr className="border-b border-ink/15">
            <th className="py-2 pr-4 text-[10px] font-medium uppercase tracking-[0.16em] text-ink/40">
              Measure
            </th>
            {sizes.map((s) => (
              <th
                key={s}
                className={`px-2 py-2 text-[11px] font-medium tabular-nums ${
                  highlightSize && highlightSize === s
                    ? "text-ink"
                    : "text-ink/55"
                }`}
              >
                {s}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {measures.map((measure) => (
            <tr key={measure} className="border-b border-ink/8">
              <td className="py-2.5 pr-4 text-ink/55">{measure}</td>
              {sizes.map((s) => {
                const raw = bySize[s]?.[measure];
                const shown =
                  raw != null && raw !== ""
                    ? convertValue(raw, sourceUnit, displayUnit, displayMode)
                    : "—";
                return (
                  <td
                    key={`${s}-${measure}`}
                    className={`px-2 py-2.5 tabular-nums ${
                      highlightSize && highlightSize === s
                        ? "text-ink"
                        : "text-ink/70"
                    }`}
                  >
                    {shown}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function PdpSizeGuideDrawer({
  open,
  onClose,
  measurements,
  selectedSize,
}: {
  open: boolean;
  onClose: () => void;
  measurements: NonNullable<Product["measurements"]>;
  selectedSize?: string;
}) {
  const sourceUnit: Unit =
    measurements.unit === "in" || measurements.unit === "cm"
      ? measurements.unit
      : "cm";
  const [unit, setUnit] = useState<Unit>(sourceUnit);

  useEffect(() => {
    if (open) setUnit(sourceUnit);
  }, [open, sourceUnit]);

  const canToggle = useMemo(() => {
    const bySize = measurements.bySize || {};
    return Object.values(bySize).some((row) =>
      Object.values(row || {}).some((v) => parseMeasureNumber(v) != null),
    );
  }, [measurements.bySize]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      variant="drawer"
      labelledBy="size-guide-title"
      panelClassName="bg-paper max-sm:h-[min(88dvh,100%)] sm:max-w-md"
    >
      <div className="flex h-full min-h-0 flex-col">
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-ink/10 px-5 py-5">
          <div className="min-w-0">
            <h2
              id="size-guide-title"
              className="font-serif text-2xl tracking-tight text-ink"
            >
              Size guide
            </h2>
            {measurements.presetName || measurements.fitNote ? (
              <p className="mt-1.5 text-sm text-ink/50">
                {measurements.presetName
                  ? String(measurements.presetName)
                  : null}
                {measurements.presetName && measurements.fitNote ? " · " : null}
                {measurements.fitNote ? String(measurements.fitNote) : null}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 text-2xl leading-none text-ink/40 transition hover:text-ink"
            aria-label="Close size guide"
          >
            ×
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5">
          {canToggle ? (
            <div className="mb-5 flex items-center gap-1">
              {(["cm", "in"] as const).map((u) => (
                <button
                  key={u}
                  type="button"
                  onClick={() => setUnit(u)}
                  className={`px-3 py-1.5 text-[11px] uppercase tracking-[0.14em] transition ${
                    unit === u
                      ? "bg-ink text-paper"
                      : "text-ink/45 hover:text-ink"
                  }`}
                >
                  {u}
                </button>
              ))}
            </div>
          ) : measurements.unit ? (
            <p className="mb-4 text-[11px] uppercase tracking-[0.14em] text-ink/40">
              Unit · {measurements.unit}
            </p>
          ) : null}

          <SizeGuideMatrix
            measurements={measurements}
            highlightSize={selectedSize}
            unitOverride={canToggle ? unit : undefined}
          />
        </div>
      </div>
    </Modal>
  );
}
