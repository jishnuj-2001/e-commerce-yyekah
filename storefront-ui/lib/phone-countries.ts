/** ISO → dial / display name for phone + market country labels. */

export type PhoneCountry = {
  iso: string;
  dial: string;
  label: string;
  /** Max national significant digits (approx). */
  maxLen: number;
};

export const PHONE_COUNTRIES: PhoneCountry[] = [
  { iso: "IN", dial: "91", label: "India", maxLen: 10 },
  { iso: "US", dial: "1", label: "United States", maxLen: 10 },
  { iso: "CA", dial: "1", label: "Canada", maxLen: 10 },
  { iso: "GB", dial: "44", label: "United Kingdom", maxLen: 10 },
  { iso: "AE", dial: "971", label: "United Arab Emirates", maxLen: 9 },
  { iso: "AU", dial: "61", label: "Australia", maxLen: 9 },
  { iso: "SG", dial: "65", label: "Singapore", maxLen: 8 },
  { iso: "DE", dial: "49", label: "Germany", maxLen: 11 },
  { iso: "FR", dial: "33", label: "France", maxLen: 9 },
  { iso: "IT", dial: "39", label: "Italy", maxLen: 10 },
  { iso: "ES", dial: "34", label: "Spain", maxLen: 9 },
  { iso: "NL", dial: "31", label: "Netherlands", maxLen: 9 },
  { iso: "BE", dial: "32", label: "Belgium", maxLen: 9 },
  { iso: "AT", dial: "43", label: "Austria", maxLen: 10 },
  { iso: "PT", dial: "351", label: "Portugal", maxLen: 9 },
  { iso: "IE", dial: "353", label: "Ireland", maxLen: 9 },
];

export const DEFAULT_PHONE_COUNTRY =
  PHONE_COUNTRIES.find((c) => c.iso === "IN") ?? PHONE_COUNTRIES[0];

const byIso = new Map(
  PHONE_COUNTRIES.map((c) => [c.iso.toUpperCase(), c] as const),
);

export function countryByIso(iso: string | null | undefined): PhoneCountry | null {
  if (!iso?.trim()) return null;
  return byIso.get(iso.trim().toUpperCase()) ?? null;
}

export function countryName(iso: string): string {
  return countryByIso(iso)?.label ?? iso.toUpperCase();
}

/** Format market countryCodes for display: "United States, Canada". */
export function formatCountryCodes(isos: string[] | null | undefined): string {
  if (!isos?.length) return "";
  return isos.map((c) => countryName(c)).join(", ");
}

/** True when market includes ISO codes with no phone dial mapping. */
export function marketHasUnsupportedPhoneCountries(
  countryCodes: string[] | null | undefined,
): boolean {
  const codes = countryCodes ?? [];
  if (!codes.length) return false;
  return codes.some((iso) => !countryByIso(iso));
}

export function countryByDial(dial: string): PhoneCountry {
  const d = dial.replace(/\D/g, "");
  // Prefer US over CA when both share +1 and no ISO hint
  const matches = PHONE_COUNTRIES.filter((c) => c.dial === d);
  if (matches.length === 1) return matches[0];
  if (matches.length > 1) {
    return matches.find((c) => c.iso === "US") ?? matches[0];
  }
  return {
    iso: "XX",
    dial: d || DEFAULT_PHONE_COUNTRY.dial,
    label: "Other",
    maxLen: 15,
  };
}

/**
 * Dial options for PhoneField: selected market countries only.
 * Dedupes by dial code (US+CA both +1 → one option labeled United States / Canada).
 */
export function dialOptionsForMarket(
  countryCodes: string[] | null | undefined,
): { value: string; label: string; maxLen: number; iso: string }[] {
  const preferred: PhoneCountry[] = [];
  const seenDial = new Set<string>();

  for (const iso of countryCodes ?? []) {
    const c = countryByIso(iso);
    if (!c) continue;
    if (seenDial.has(c.dial)) {
      const existing = preferred.find((p) => p.dial === c.dial);
      if (existing && !existing.label.includes(c.label)) {
        existing.label = `${existing.label} / ${c.label}`;
      }
      continue;
    }
    seenDial.add(c.dial);
    preferred.push({ ...c });
  }

  if (!preferred.length) {
    preferred.push(DEFAULT_PHONE_COUNTRY);
  }

  return preferred.map((c) => ({
    value: c.dial,
    label: `${c.label} (+${c.dial})`,
    maxLen: c.maxLen,
    iso: c.iso,
  }));
}
