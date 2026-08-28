/** Display INR with exact paise (always 2 fraction digits). `value` is rupees. */
export function formatINR(value: number) {
  const n = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(n);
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
