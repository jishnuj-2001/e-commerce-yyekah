"use client";

import type { SectionPreset } from "@/lib/collection-presets";

export function SectionPresetPicker({
  presets,
  value,
  onChange,
}: {
  presets: SectionPreset[];
  value: string;
  onChange: (id: string) => void;
}) {
  return (
    <div>
      <p className="mb-1.5 text-[11px] font-medium uppercase tracking-wide text-muted">
        Layout preset
      </p>
      <div className="grid gap-2 sm:grid-cols-3">
        {presets.map((p) => {
          const on = value === p.id;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => onChange(p.id)}
              className={`border px-3 py-2.5 text-left transition ${
                on
                  ? "border-ink bg-ink text-white"
                  : "border-line bg-white text-ink hover:border-ink/40"
              }`}
            >
              <span className="block text-[12px] font-medium">{p.label}</span>
              <span
                className={`mt-0.5 block text-[10px] leading-snug ${
                  on ? "text-white/70" : "text-muted"
                }`}
              >
                {p.hint}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
