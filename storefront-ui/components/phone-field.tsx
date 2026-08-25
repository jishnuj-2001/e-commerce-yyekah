"use client";

import { digitsOnly } from "@/lib/validation";

export type PhoneCountry = {
  iso: string;
  dial: string;
  label: string;
  /** Max national significant digits (approx). */
  maxLen: number;
};

/** Known dial codes — used for length hints / E.164 split; dial itself is free-typed. */
export const PHONE_COUNTRIES: PhoneCountry[] = [
  { iso: "IN", dial: "91", label: "India", maxLen: 10 },
  { iso: "AE", dial: "971", label: "UAE", maxLen: 9 },
  { iso: "US", dial: "1", label: "USA", maxLen: 10 },
  { iso: "GB", dial: "44", label: "UK", maxLen: 10 },
  { iso: "SG", dial: "65", label: "Singapore", maxLen: 8 },
  { iso: "AU", dial: "61", label: "Australia", maxLen: 9 },
];

export const DEFAULT_PHONE_COUNTRY =
  PHONE_COUNTRIES.find((c) => c.iso === "IN") ?? PHONE_COUNTRIES[0];

export function countryByDial(dial: string): PhoneCountry {
  const d = dial.replace(/\D/g, "");
  return (
    PHONE_COUNTRIES.find((c) => c.dial === d) ?? {
      iso: "XX",
      dial: d || DEFAULT_PHONE_COUNTRY.dial,
      label: "Other",
      maxLen: 15,
    }
  );
}

/** Split stored E.164 (+91XXXXXXXXXX) into dial + national digits. */
export function splitPhoneE164(e164: string | null | undefined): {
  dial: string;
  national: string;
} {
  const digits = digitsOnly(e164 || "");
  if (!digits) {
    return { dial: DEFAULT_PHONE_COUNTRY.dial, national: "" };
  }
  const sorted = [...PHONE_COUNTRIES].sort(
    (a, b) => b.dial.length - a.dial.length,
  );
  for (const c of sorted) {
    if (digits.startsWith(c.dial) && digits.length > c.dial.length) {
      return {
        dial: c.dial,
        national: digits.slice(c.dial.length).slice(0, c.maxLen),
      };
    }
  }
  if (digits.length === 10) {
    return { dial: "91", national: digits };
  }
  // Unknown country: keep first 1–3 digits as dial, rest as national
  const dialLen = Math.min(3, Math.max(1, digits.length - 6));
  return {
    dial: digits.slice(0, dialLen),
    national: digits.slice(dialLen).slice(0, 15),
  };
}

export function composePhoneE164(dial: string, national: string): string {
  const d = dial.replace(/\D/g, "");
  const n = digitsOnly(national);
  return `+${d}${n}`;
}

type PhoneFieldProps = {
  dial: string;
  national: string;
  onDialChange: (dial: string) => void;
  onNationalChange: (national: string) => void;
  disabled?: boolean;
  id?: string;
  className?: string;
};

export default function PhoneField({
  dial,
  national,
  onDialChange,
  onNationalChange,
  disabled,
  id,
  className = "",
}: PhoneFieldProps) {
  const country = countryByDial(dial || DEFAULT_PHONE_COUNTRY.dial);
  const dialDigits = dial.replace(/\D/g, "");
  const maxNational = country.maxLen;

  return (
    <div
      className={`flex border border-line bg-white focus-within:border-terracotta focus-within:shadow-[0_0_0_3px_rgba(196,92,62,0.12)] ${className}`}
    >
      <label className="sr-only" htmlFor={id ? `${id}-cc` : undefined}>
        Country code
      </label>
      <div className="flex shrink-0 items-center border-r border-line bg-cream-muted px-2.5">
        <span className="select-none text-sm text-muted" aria-hidden>
          +
        </span>
        <input
          id={id ? `${id}-cc` : undefined}
          disabled={disabled}
          value={dial.replace(/\D/g, "")}
          onChange={(e) => {
            onDialChange(digitsOnly(e.target.value).slice(0, 4));
          }}
          onBlur={() => {
            if (!dial.replace(/\D/g, "")) {
              onDialChange(DEFAULT_PHONE_COUNTRY.dial);
            }
          }}
          className="w-[2.75rem] border-0 bg-transparent py-3 pl-0.5 text-sm tabular-nums text-ink outline-none disabled:opacity-60"
          inputMode="numeric"
          maxLength={4}
          aria-label="Country code"
          autoComplete="tel-country-code"
        />
      </div>
      <input
        id={id}
        className="input-field min-w-0 flex-1 !border-0 !shadow-none"
        placeholder={
          dialDigits === "91" ? "10-digit mobile" : "Mobile number"
        }
        value={national}
        disabled={disabled}
        onChange={(e) =>
          onNationalChange(digitsOnly(e.target.value).slice(0, maxNational))
        }
        inputMode="numeric"
        maxLength={maxNational}
        autoComplete="tel-national"
      />
    </div>
  );
}
