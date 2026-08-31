/** Normalize legacy edition CTAs ("shop remaining…") to current copy. */
export function editionCtaLabel(raw: string | null | undefined): string {
  const t = String(raw || "").trim();
  if (!t) return "Shop the edition";
  const lower = t.toLowerCase();
  if (
    lower.includes("remaining") ||
    lower.includes("remain") ||
    lower === "shop the drop"
  ) {
    return "Shop the edition";
  }
  return t;
}

export const EDITION_SHOP_HINT =
  "In stock — add to bag. Sold through — show interest on the piece.";
