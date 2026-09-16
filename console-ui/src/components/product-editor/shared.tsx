"use client";

import { useMemo, useState } from "react";
import { FieldLabel } from "@/components/ui-kit";
import { ListSelect } from "@/components/list-controls";

export function Field({
  label,
  required,
  hint,
  info,
  className = "",
  children,
}: {
  label: string;
  required?: boolean;
  hint?: string;
  info?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={`block ${className}`}>
      <FieldLabel required={required} hint={hint} info={info}>
        {label}
      </FieldLabel>
      <div>{children}</div>
    </div>
  );
}

export function ScalableOptionPicker({
  options,
  selected,
  swatch,
  single,
  onChange,
}: {
  options: { id: string; value: string; label: string; hex?: string | null }[];
  selected: string[];
  swatch?: boolean;
  single?: boolean;
  onChange: (values: string[]) => void;
}) {
  const [query, setQuery] = useState("");
  const searchable = options.length > 12;
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (o) =>
        o.label.toLowerCase().includes(q) ||
        o.value.toLowerCase().includes(q),
    );
  }, [options, query]);

  if (!options.length) {
    return (
      <input
        className="field"
        placeholder="No options yet — add values below"
        value={selected.join(", ")}
        onChange={(e) => {
          const values = e.target.value
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean);
          onChange(values);
        }}
      />
    );
  }

  return (
    <div>
      {searchable && (
        <input
          className="field mb-1.5"
          type="search"
          placeholder="Search options…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      )}
      <div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto overscroll-contain">
        {filtered.map((o) => {
          const on = selected.includes(o.value) || selected.includes(o.label);
          return (
            <button
              key={o.id}
              type="button"
              className={`inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11px] transition ${
                on
                  ? "bg-ink text-white"
                  : "bg-[rgba(148,163,184,0.14)] text-ink hover:bg-[rgba(148,163,184,0.22)]"
              }`}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (single) {
                  onChange(on ? [] : [o.value]);
                  return;
                }
                onChange(
                  on
                    ? selected.filter((v) => v !== o.value && v !== o.label)
                    : [...selected, o.value],
                );
              }}
            >
              {swatch && o.hex && (
                <span
                  className="inline-block h-3 w-3 rounded-full"
                  style={{ background: o.hex }}
                />
              )}
              {o.label}
            </button>
          );
        })}
        {filtered.length === 0 && (
          <p className="text-[11px] text-muted">No matches</p>
        )}
      </div>
      {selected.length > 0 && (
        <p className="mt-1 text-[10px] text-muted">
          {selected.length} selected
        </p>
      )}
    </div>
  );
}

export function TaxonomySelect({
  value,
  options,
  onChange,
  allowEmpty,
}: {
  value: string;
  options: string[];
  onChange: (value: string) => void;
  allowEmpty?: boolean;
}) {
  return (
    <ListSelect
      className="w-full"
      value={value}
      onChange={onChange}
      options={[
        ...(allowEmpty ? [{ value: "", label: "—" }] : []),
        ...options.map((o) => ({ value: o, label: o })),
      ]}
    />
  );
}
