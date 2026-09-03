"use client";

import { useEffect, useMemo } from "react";
import { digitsOnly } from "@/lib/validation";
import {
  DEFAULT_PHONE_COUNTRY,
  PHONE_COUNTRIES,
  countryByDial,
  dialOptionsForMarket,
  marketHasUnsupportedPhoneCountries,
  type PhoneCountry,
} from "@/lib/phone-countries";
import { useMarketStore } from "@/store/market";
import { isMarketsEnabled } from "@/lib/markets";

export type { PhoneCountry };
export {
  PHONE_COUNTRIES,
  DEFAULT_PHONE_COUNTRY,
  countryByDial,
} from "@/lib/phone-countries";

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
  /** ISO country codes for the active market (defaults to store market). */
  preferredCountryCodes?: string[];
};

export default function PhoneField({
  dial,
  national,
  onDialChange,
  onNationalChange,
  disabled,
  id,
  className = "",
  preferredCountryCodes,
}: PhoneFieldProps) {
  const marketCodes = useMarketStore((s) => s.market?.countryCodes);
  const codes =
    preferredCountryCodes ??
    (isMarketsEnabled() ? marketCodes : undefined) ??
    ["IN"];

  const options = useMemo(() => dialOptionsForMarket(codes), [codes]);
  const phoneFallbackWarning = useMemo(
    () => marketHasUnsupportedPhoneCountries(codes),
    [codes],
  );

  const dialDigits = dial.replace(/\D/g, "") || DEFAULT_PHONE_COUNTRY.dial;
  const knownOption = options.find((o) => o.value === dialDigits);
  const selectValue = knownOption?.value ?? options[0]?.value ?? dialDigits;
  const maxNational =
    options.find((o) => o.value === selectValue)?.maxLen ??
    countryByDial(selectValue).maxLen;

  // Snap dial into market options when outside (e.g. saved +44 on US market).
  useEffect(() => {
    if (!options.length) return;
    const current = dial.replace(/\D/g, "");
    if (!options.some((o) => o.value === current)) {
      onDialChange(options[0].value);
    }
  }, [options, dial, onDialChange]);

  return (
    <>
    <div
      className={`phone-field-glass flex border border-line focus-within:border-ink focus-within:shadow-[0_0_0_3px_rgba(10,10,10,0.08)] ${className}`}
    >
      <label className="sr-only" htmlFor={id ? `${id}-cc` : undefined}>
        Country code
      </label>
      <div className="flex shrink-0 items-center border-r border-white/40 bg-white/20">
        {options.length <= 1 ? (
          <span
            id={id ? `${id}-cc` : undefined}
            className="px-2.5 py-3 text-sm tabular-nums text-ink"
            aria-label="Country code"
          >
            +{selectValue}
          </span>
        ) : (
          <select
            id={id ? `${id}-cc` : undefined}
            disabled={disabled}
            value={selectValue}
            onChange={(e) => onDialChange(e.target.value)}
            className="max-w-[9.5rem] cursor-pointer appearance-none border-0 bg-transparent py-3 pl-2.5 pr-6 text-sm text-ink outline-none disabled:opacity-60"
            aria-label="Country code"
            autoComplete="tel-country-code"
            style={{
              backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12'%3E%3Cpath fill='%23666' d='M3 4.5L6 8l3-3.5'/%3E%3C/svg%3E")`,
              backgroundRepeat: "no-repeat",
              backgroundPosition: "right 0.4rem center",
            }}
          >
            {options.map((o) => (
              <option key={`${o.iso}-${o.value}`} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        )}
      </div>
      <input
        id={id}
        className="input-field min-w-0 flex-1 !border-0 !shadow-none"
        placeholder={
          selectValue === "91" ? "10-digit mobile" : "Mobile number"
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
    {phoneFallbackWarning ? (
      <p className="mt-1 text-[11px] text-amber-800/90">
        Some market countries use the default +91 dial — contact support if
        your country is not listed.
      </p>
    ) : null}
    </>
  );
}
