/** Shared storefront copy — YYEKAH fulfills from India for every market. */
export const FULFILLS_FROM = "India";

export const MARKET_ORIGIN_LINE = "Made in India · Ships from India";

export function marketOverlayFulfillmentCopy(targetName: string): string {
  return `Ships from ${FULFILLS_FROM} · delivers to ${targetName}`;
}

export function marketDrawerIntroCopy(): string {
  return `All orders are made and shipped from ${FULFILLS_FROM}. Ship to sets the currency you see and where we deliver — not where we make your clothes.`;
}

export function marketDrawerRegionLine(marketName: string): string {
  return `Delivers to ${marketName} · ships from ${FULFILLS_FROM}`;
}
