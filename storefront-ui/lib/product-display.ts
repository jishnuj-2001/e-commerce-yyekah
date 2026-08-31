import type { Product } from "@/types";

const FREE_ONE_SIZE_RE =
  /^(free\s*size|one\s*size|onesize|free|os|fs)$/i;

/** Fallback order when CatalogOption SIZE sortOrder is unavailable. */
const DEFAULT_SIZE_RANK: Record<string, number> = {
  "free size": 0,
  "one size": 1,
  onesize: 1,
  free: 0,
  os: 1,
  fs: 0,
  xxs: 2,
  xs: 3,
  s: 4,
  sm: 4,
  small: 4,
  m: 5,
  md: 5,
  medium: 5,
  l: 6,
  lg: 6,
  large: 6,
  xl: 7,
  xxl: 8,
  "2xl": 8,
  xxxl: 9,
  "3xl": 9,
  "4xl": 10,
};

export function isFreeOrOneSizeLabel(value: string): boolean {
  return FREE_ONE_SIZE_RE.test(value.trim());
}

export function isFreeOrOneSize(product: Product): boolean {
  return (
    product.sizes.length === 1 &&
    isFreeOrOneSizeLabel(product.sizes[0].value)
  );
}

/** Sort sizes small → large using catalog order when provided. */
export function sortProductSizes<T extends { value: string; label?: string }>(
  sizes: T[],
  catalogOrder?: string[],
): T[] {
  if (!sizes?.length) return [];
  const rank = new Map<string, number>();
  if (catalogOrder?.length) {
    catalogOrder.forEach((label, i) => {
      rank.set(label.trim().toLowerCase(), i);
    });
  }
  return [...sizes].sort((a, b) => {
    const ka = (a.label || a.value).trim().toLowerCase();
    const kb = (b.label || b.value).trim().toLowerCase();
    const ra =
      rank.get(ka) ??
      rank.get(a.value.trim().toLowerCase()) ??
      DEFAULT_SIZE_RANK[ka] ??
      DEFAULT_SIZE_RANK[a.value.trim().toLowerCase()] ??
      500;
    const rb =
      rank.get(kb) ??
      rank.get(b.value.trim().toLowerCase()) ??
      DEFAULT_SIZE_RANK[kb] ??
      DEFAULT_SIZE_RANK[b.value.trim().toLowerCase()] ??
      500;
    if (ra !== rb) return ra - rb;
    return ka.localeCompare(kb, undefined, { numeric: true });
  });
}

/** Gender / audience from product attributes when present. */
export function genderNote(product: Product): string | null {
  const attr = (product.attributes || []).find(
    (a) =>
      /^(gender|fit_audience|audience)$/i.test(a.key) ||
      /gender|unisex|audience/i.test(a.label),
  );
  const raw = attr?.values?.[0]?.trim();
  if (!raw) return null;
  if (/unisex/i.test(raw)) return "Unisex";
  return raw;
}

function sizeRangeLabel(product: Product): string | null {
  const labels = sortProductSizes(product.sizes)
    .map((s) => (s.label || s.value).trim())
    .filter(Boolean);
  if (!labels.length) return null;
  if (labels.length === 1) return labels[0];
  return `${labels[0]}–${labels[labels.length - 1]}`;
}

/**
 * Short size line for cards / editorial PLP:
 * "One size" | "Unisex · XS–L" | "Limited sizes"
 */
export function sizeStory(product: Product): string {
  if (!product.sizes?.length) return "Limited sizes";
  if (isFreeOrOneSize(product)) return "One size";

  const gender = genderNote(product);
  const range = sizeRangeLabel(product);
  const few = product.sizes.length <= 4;

  if (gender && range) return `${gender} · ${range}`;
  if (range && few) return range;
  if (gender) return gender;
  if (product.sizes.length <= 3) return "Limited sizes";
  return range || "Limited sizes";
}

/** Model wearing note for cards when models are attached. */
export function modelNote(product: Product): string | null {
  const m = product.models?.[0];
  if (!m) return null;
  const bits: string[] = [];
  if (m.name?.trim()) bits.push(m.name.trim());
  if (m.heightCm) bits.push(`${m.heightCm} cm`);
  if (m.wearingSize?.trim()) bits.push(`wears ${m.wearingSize.trim()}`);
  else if (m.badgeLabel?.trim()) bits.push(m.badgeLabel.trim());
  if (bits.length) return bits.join(" · ");
  if (m.description?.trim()) {
    const d = m.description.trim();
    return d.length > 72 ? `${d.slice(0, 69)}…` : d;
  }
  return null;
}

export function modelProfileLines(product: Product): string[] {
  const lines: string[] = [];
  for (const m of product.models || []) {
    const parts: string[] = [m.name];
    if (m.presentation) parts.push(m.presentation);
    if (m.heightCm) parts.push(`${m.heightCm} cm`);
    if (m.wearingSize) parts.push(`wears ${m.wearingSize}`);
    const p = m.profileJson;
    if (p?.chest) parts.push(`chest ${p.chest}`);
    if (p?.waist) parts.push(`waist ${p.waist}`);
    if (p?.hips) parts.push(`hips ${p.hips}`);
    lines.push(parts.filter(Boolean).join(" · "));
  }
  return lines;
}

/** First in-stock size, preferring free/one-size when that is the only option. */
export function pickFirstInStockSize(product: Product): string | null {
  if (!product.sizes?.length) return null;
  if (isFreeOrOneSize(product)) {
    const s = product.sizes[0].value;
    return (product.stock[s] || 0) > 0 ? s : null;
  }
  const hit = product.sizes.find((s) => (product.stock[s.value] || 0) > 0);
  return hit?.value ?? null;
}
