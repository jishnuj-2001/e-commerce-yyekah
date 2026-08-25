/** Computed on read — not picked in the product form */
export const COMPUTED_RIBBONS = [
  { value: "NEW", label: "New arrival" },
  { value: "BESTSELLER", label: "Bestseller" },
  { value: "SALE", label: "Sale" },
] as const;

/**
 * Fallback size labels when master-data SIZE options are not loaded yet.
 * Prefer CatalogOption type=SIZE from the API.
 */
export const DEFAULT_SIZE_LABELS = [
  "Free Size",
  "One Size",
  "XXS",
  "XS",
  "S",
  "M",
  "L",
  "XL",
  "XXL",
  "XXXL",
] as const;

/** @deprecated use DEFAULT_SIZE_LABELS / API SIZE options */
export const PRODUCT_SIZES = DEFAULT_SIZE_LABELS;

/** @deprecated promo chips removed from form */
export const PROMO_BADGES = COMPUTED_RIBBONS;

export type PromoBadgeValue = (typeof COMPUTED_RIBBONS)[number]["value"];

export function isFreeOrOneSize(label: string) {
  const n = label.trim().toLowerCase();
  return (
    n === "free size" ||
    n === "one size" ||
    n === "onesize" ||
    n === "free" ||
    n === "os" ||
    n === "freesize"
  );
}

export type SizeMeasurement = {
  bust?: string;
  waist?: string;
  hip?: string;
  length?: string;
};
