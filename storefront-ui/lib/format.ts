const ZERO_DECIMAL_CURRENCIES = new Set(["JPY", "KRW", "VND"]);

/** Format minor units (paise/cents) for a currency code. */
export function formatMoney(currencyCode: string, amountMinor: number) {
  const code = (currencyCode || "INR").toUpperCase();
  const minor = Number.isFinite(amountMinor) ? amountMinor : 0;
  const major = ZERO_DECIMAL_CURRENCIES.has(code) ? minor : minor / 100;
  const locale = code === "INR" ? "en-IN" : "en-US";
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: code,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(major);
}

/** Display INR with exact paise (always 2 fraction digits). `value` is rupees. */
export function formatINR(value: number) {
  return formatMoney("INR", Math.round(value * 100));
}

export const SIZES: { value: string; label: string }[] = [
  { value: "XS", label: "XS" },
  { value: "S", label: "S" },
  { value: "M", label: "M" },
  { value: "L", label: "L" },
  { value: "XL", label: "XL" },
  { value: "XXL", label: "XXL" },
  { value: "3XL", label: "3XL" },
];

export const defaultStock = {
  XS: 6,
  S: 12,
  M: 18,
  L: 10,
  XL: 7,
  XXL: 4,
  "3XL": 3,
};
