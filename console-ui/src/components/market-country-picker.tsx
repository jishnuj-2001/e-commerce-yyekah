"use client";

import { useMemo } from "react";
import { FieldLabel, SoftBadge } from "@/components/ui-kit";
import {
  PHONE_COUNTRIES,
  countryByIso,
  countryName,
  dialOptionsForMarket,
} from "@/lib/phone-countries";

/** Suggested presentment currency for seeded / common markets */
export const CURRENCY_BY_ISO: Record<string, string> = {
  IN: "INR",
  US: "USD",
  CA: "CAD",
  GB: "GBP",
  AE: "AED",
  AU: "AUD",
  SG: "SGD",
  DE: "EUR",
  FR: "EUR",
  IT: "EUR",
  ES: "EUR",
  NL: "EUR",
  BE: "EUR",
  AT: "EUR",
  PT: "EUR",
  IE: "EUR",
};

export function suggestCurrency(countryCodes: string[]): string {
  for (const iso of countryCodes) {
    const c = CURRENCY_BY_ISO[iso.toUpperCase()];
    if (c) return c;
  }
  return "USD";
}

export function slugifyHandle(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

type Props = {
  selected: string[];
  onChange: (codes: string[]) => void;
  showPreview?: boolean;
};

export function MarketCountryPicker({
  selected,
  onChange,
  showPreview = true,
}: Props) {
  const selectedSet = useMemo(
    () => new Set(selected.map((c) => c.toUpperCase())),
    [selected],
  );

  const unsupported = selected.filter((iso) => !countryByIso(iso));
  const dialPreview = dialOptionsForMarket(selected);

  function toggle(iso: string) {
    const up = iso.toUpperCase();
    if (selectedSet.has(up)) {
      onChange(selected.filter((c) => c.toUpperCase() !== up));
    } else {
      onChange([...selected, up]);
    }
  }

  return (
    <div className="space-y-3">
      <FieldLabel>Delivery countries</FieldLabel>
      <div className="flex flex-wrap gap-1.5">
        {PHONE_COUNTRIES.map((c) => {
          const on = selectedSet.has(c.iso);
          return (
            <button
              key={c.iso}
              type="button"
              onClick={() => toggle(c.iso)}
              className={`rounded-full border px-2.5 py-1 text-[12px] transition ${
                on
                  ? "border-ink bg-ink text-white"
                  : "border-line text-muted hover:border-ink/40 hover:text-ink"
              }`}
            >
              {c.label} ({c.iso})
            </button>
          );
        })}
      </div>
      {selected.length > 0 ? (
        <p className="text-xs text-muted">
          Selected: {selected.map((c) => countryName(c)).join(", ")}
        </p>
      ) : (
        <p className="text-xs text-muted">Select at least one country.</p>
      )}
      {unsupported.length > 0 ? (
        <p className="text-xs text-[var(--terracotta,#b45309)]">
          {unsupported.join(", ")} not in phone list — checkout may default to
          +91 until added to phone-countries.
        </p>
      ) : null}
      {showPreview && selected.length > 0 ? (
        <div className="rounded border border-line bg-paper-muted/50 px-3 py-2 text-xs">
          <p className="font-medium text-ink">Checkout phone codes</p>
          <ul className="mt-1 space-y-0.5 text-muted">
            {dialPreview.map((o) => (
              <li key={o.value}>{o.label}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

export function MarketDialPreview({ countryCodes }: { countryCodes: string[] }) {
  const options = dialOptionsForMarket(countryCodes);
  if (!countryCodes.length) return null;
  return (
    <span className="font-mono text-[11px] text-muted">
      {options.map((o) => `+${o.value}`).join(", ")}
    </span>
  );
}
