import type { MarketPublic } from "@/lib/markets";

export type MarketTaxLines = {
  /** Short footnote under amount payable (bag / order summary). */
  payableFootnote: string | null;
  /** Trust-strip middle clause (before “Secure payments”). */
  trustTaxClause: string | null;
  /** PDP trust line when content CMS is empty / legacy. */
  pdpTrustFallback: string;
};

/**
 * Storefront copy from market tax settings.
 * Prefer duties disclosure over “all taxes included” when both flags are set.
 */
export function getMarketTaxLines(
  market: MarketPublic | null | undefined,
  opts?: { marketsEnabled?: boolean },
): MarketTaxLines {
  const marketsOn = opts?.marketsEnabled ?? true;
  if (!marketsOn || !market) {
    return {
      payableFootnote: "Inclusive of all taxes",
      trustTaxClause: "Inclusive of taxes",
      pdpTrustFallback: "Secure checkout · Taxes included where shown",
    };
  }

  const tax = market.tax;
  const duties = Boolean(tax?.dutiesAtDelivery);
  const inclusive = Boolean(tax?.taxInclusive);

  if (duties) {
    return {
      payableFootnote: "Import duties and taxes may apply on delivery",
      trustTaxClause: "Import charges may apply on delivery",
      pdpTrustFallback:
        "Secure checkout · Duties and import taxes may apply on delivery",
    };
  }

  if (inclusive) {
    return {
      payableFootnote: "Inclusive of all taxes",
      trustTaxClause: "Inclusive of taxes",
      pdpTrustFallback: "Secure checkout · Taxes included where shown",
    };
  }

  return {
    payableFootnote: null,
    trustTaxClause: null,
    pdpTrustFallback: "Secure checkout",
  };
}
