/** Normalize legacy collection CTAs ("shop remaining…") to current copy. */
export function collectionCtaLabel(raw: string | null | undefined): string {
  const t = String(raw || "").trim();
  if (!t) return "Shop the collection";
  const lower = t.toLowerCase();
  if (
    lower.includes("remaining") ||
    lower.includes("remain") ||
    lower === "shop the drop" ||
    lower.includes("shop the edition")
  ) {
    return "Shop the collection";
  }
  return t;
}

/** @deprecated use collectionCtaLabel */
export const editionCtaLabel = collectionCtaLabel;

export const COLLECTION_SHOP_HINT =
  "In stock — add to bag. Sold through — show interest on the piece.";

/** @deprecated use COLLECTION_SHOP_HINT */
export const EDITION_SHOP_HINT = COLLECTION_SHOP_HINT;
