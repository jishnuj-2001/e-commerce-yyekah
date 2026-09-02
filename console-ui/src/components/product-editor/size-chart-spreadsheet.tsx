"use client";

import { useMemo } from "react";
import { Button, FieldLabel } from "@/components/ui-kit";
import { Field } from "@/components/product-editor/shared";
import type { MeasureState } from "@/components/product-editor/form-state";
import {
  emptySpreadsheetChart,
  measurementsToSpreadsheet,
  slugPointKey,
  spreadsheetToMeasurements,
  type SpreadsheetChart,
} from "@/components/product-editor/form-state";

type Props = {
  measurements: MeasureState;
  variantSizes: string[];
  measureFields: { key: string; label: string }[];
  onChange: (next: MeasureState) => void;
};

function moveItem<T>(list: T[], from: number, to: number): T[] {
  if (to < 0 || to >= list.length || from === to) return list;
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

function renameSizeInValues(
  values: SpreadsheetChart["values"],
  from: string,
  to: string,
): SpreadsheetChart["values"] {
  if (from === to || !values[from]) return values;
  const next = { ...values };
  next[to] = next[from];
  delete next[from];
  return next;
}

export default function SizeChartSpreadsheet({
  measurements,
  variantSizes,
  measureFields,
  onChange,
}: Props) {
  const sheet = useMemo(
    () => measurementsToSpreadsheet(measurements, variantSizes, measureFields),
    [measurements, variantSizes, measureFields],
  );

  function commit(next: SpreadsheetChart) {
    onChange(spreadsheetToMeasurements(next, measurements));
  }

  function patch(partial: Partial<SpreadsheetChart>) {
    commit({ ...sheet, ...partial });
  }

  function setCell(size: string, pointId: string, value: string) {
    patch({
      values: {
        ...sheet.values,
        [size]: { ...(sheet.values[size] || {}), [pointId]: value },
      },
    });
  }

  function addColumn() {
    const base = "Size";
    let n = sheet.sizes.length + 1;
    let label = `${base} ${n}`;
    while (sheet.sizes.includes(label)) {
      n += 1;
      label = `${base} ${n}`;
    }
    const values: Record<string, Record<string, string>> = { ...sheet.values };
    const row: Record<string, string> = {};
    for (const p of sheet.points) row[p.id] = "";
    values[label] = row;
    patch({ sizes: [...sheet.sizes, label], values });
  }

  function removeColumn(index: number) {
    const size = sheet.sizes[index];
    if (!size) return;
    const sizes = sheet.sizes.filter((_, i) => i !== index);
    const values = { ...sheet.values };
    delete values[size];
    patch({ sizes, values });
  }

  function renameColumn(index: number, nextLabel: string) {
    const prev = sheet.sizes[index];
    if (!prev || prev === nextLabel) return;
    const sizes = [...sheet.sizes];
    sizes[index] = nextLabel;
    patch({
      sizes,
      values: renameSizeInValues(sheet.values, prev, nextLabel),
    });
  }

  function moveColumn(index: number, dir: -1 | 1) {
    patch({ sizes: moveItem(sheet.sizes, index, index + dir) });
  }

  function addRow() {
    const label = "New point";
    const id = slugPointKey(`${label}-${sheet.points.length + 1}`);
    const points = [...sheet.points, { id, label }];
    const values = { ...sheet.values };
    for (const size of sheet.sizes) {
      values[size] = { ...(values[size] || {}), [id]: "" };
    }
    patch({ points, values });
  }

  function removeRow(index: number) {
    const point = sheet.points[index];
    if (!point) return;
    const points = sheet.points.filter((_, i) => i !== index);
    const values: SpreadsheetChart["values"] = {};
    for (const size of sheet.sizes) {
      const row = { ...(sheet.values[size] || {}) };
      delete row[point.id];
      values[size] = row;
    }
    patch({ points, values });
  }

  function renameRow(index: number, label: string) {
    const points = [...sheet.points];
    points[index] = { ...points[index], label };
    patch({ points });
  }

  function moveRow(index: number, dir: -1 | 1) {
    patch({ points: moveItem(sheet.points, index, index + dir) });
  }

  function syncFromVariants() {
    const merged = [...sheet.sizes];
    for (const s of variantSizes) {
      if (s && !merged.includes(s)) merged.push(s);
    }
    const values = { ...sheet.values };
    for (const size of merged) {
      if (!values[size]) {
        values[size] = Object.fromEntries(
          sheet.points.map((p) => [p.id, ""]),
        );
      }
    }
    patch({ sizes: merged, values });
  }

  function startCustom() {
    onChange(
      spreadsheetToMeasurements(emptySpreadsheetChart(variantSizes), measurements),
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-2">
        <Field label="Chart name" className="min-w-[180px] flex-1">
          <input
            className="field"
            value={sheet.name}
            onChange={(e) => patch({ name: e.target.value })}
          />
        </Field>
        <Field label="Unit" className="w-28">
          <select
            className="field"
            value={sheet.unit}
            onChange={(e) =>
              patch({ unit: e.target.value === "in" ? "in" : "cm" })
            }
          >
            <option value="cm">cm</option>
            <option value="in">in</option>
          </select>
        </Field>
        <Button size="sm" variant="secondary" onClick={startCustom}>
          Custom chart
        </Button>
        {variantSizes.length ? (
          <Button size="sm" variant="ghost" onClick={syncFromVariants}>
            Sync size columns
          </Button>
        ) : null}
      </div>

      <Field
        label="Fit note"
        info="Optional note shown with the size guide on the product page."
      >
        <input
          className="field"
          placeholder="e.g. Relaxed fit — size up for layering"
          value={measurements.fitNote}
          onChange={(e) =>
            onChange({ ...measurements, fitNote: e.target.value })
          }
        />
      </Field>

      <div className="overflow-x-auto rounded-md border border-line">
        <table className="console-table min-w-full text-xs">
          <thead>
            <tr>
              <th className="sticky left-0 z-[2] min-w-[9rem] bg-[var(--surface-solid)]">
                Measurement
              </th>
              {sheet.sizes.map((size, colIdx) => (
                <th key={`${size}-${colIdx}`} className="min-w-[7rem]">
                  <div className="flex flex-col gap-1">
                    <input
                      className="field text-center font-medium"
                      value={size}
                      onChange={(e) => renameColumn(colIdx, e.target.value)}
                      aria-label={`Size column ${colIdx + 1}`}
                    />
                    <div className="flex justify-center gap-0.5">
                      <button
                        type="button"
                        className="px-1 text-[10px] text-muted hover:text-ink disabled:opacity-30"
                        disabled={colIdx === 0}
                        onClick={() => moveColumn(colIdx, -1)}
                        aria-label="Move column left"
                      >
                        ←
                      </button>
                      <button
                        type="button"
                        className="px-1 text-[10px] text-muted hover:text-ink disabled:opacity-30"
                        disabled={colIdx >= sheet.sizes.length - 1}
                        onClick={() => moveColumn(colIdx, 1)}
                        aria-label="Move column right"
                      >
                        →
                      </button>
                      <button
                        type="button"
                        className="px-1 text-[10px] text-muted hover:text-[var(--accent)]"
                        onClick={() => removeColumn(colIdx)}
                        aria-label="Remove column"
                      >
                        ×
                      </button>
                    </div>
                  </div>
                </th>
              ))}
              <th className="w-24">
                <Button size="sm" variant="ghost" onClick={addColumn}>
                  + Column
                </Button>
              </th>
            </tr>
          </thead>
          <tbody>
            {sheet.points.map((point, rowIdx) => (
              <tr key={point.id}>
                <td className="sticky left-0 z-[1] bg-[var(--surface-solid)]">
                  <div className="flex flex-col gap-1">
                    <input
                      className="field font-medium"
                      value={point.label}
                      onChange={(e) => renameRow(rowIdx, e.target.value)}
                      aria-label={`Measurement row ${rowIdx + 1}`}
                    />
                    <div className="flex gap-0.5">
                      <button
                        type="button"
                        className="px-1 text-[10px] text-muted hover:text-ink disabled:opacity-30"
                        disabled={rowIdx === 0}
                        onClick={() => moveRow(rowIdx, -1)}
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        className="px-1 text-[10px] text-muted hover:text-ink disabled:opacity-30"
                        disabled={rowIdx >= sheet.points.length - 1}
                        onClick={() => moveRow(rowIdx, 1)}
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        className="px-1 text-[10px] text-muted hover:text-[var(--accent)]"
                        onClick={() => removeRow(rowIdx)}
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                </td>
                {sheet.sizes.map((size, colIdx) => (
                  <td key={`${point.id}-${size}-${colIdx}`}>
                    <input
                      className="field text-center tabular-nums"
                      inputMode="decimal"
                      value={sheet.values[size]?.[point.id] ?? ""}
                      onChange={(e) => setCell(size, point.id, e.target.value)}
                    />
                  </td>
                ))}
                <td />
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Button size="sm" variant="secondary" onClick={addRow}>
        + Measurement row
      </Button>

      <p className="text-[11px] text-muted">
        Spreadsheet editor — add, rename, reorder, or remove rows (measurement
        points) and columns (sizes). Values save with the product; stock stays in
        Inventory.
      </p>
    </div>
  );
}
