/** Visual styles for programmatic merch badges (not Originals/Selects). */

export const MAX_VISIBLE_PROMO_BADGES = 2;

const BASE =
  "inline-block max-w-full truncate px-1.5 py-0.5 text-[8px] font-medium uppercase tracking-[0.1em]";

const BASE_PDP =
  "inline-block max-w-full truncate px-2.5 py-1 text-[10px] uppercase tracking-widest";

function keyOf(label: string): string {
  return label.toUpperCase().replace(/[\s-]+/g, "_");
}

/** Distinct chip styles so badges don’t all look the same terracotta tint. */
export function promoBadgeClass(
  label: string,
  index = 0,
  size: "card" | "pdp" = "card",
): string {
  const base = size === "pdp" ? BASE_PDP : BASE;
  const k = keyOf(label);

  if (
    k === "BESTSELLER" ||
    k === "BEST_SELLER" ||
    k === "BEST_SELLERS" ||
    k.includes("BESTSELL")
  ) {
    return `${base} bg-ink text-cream`;
  }
  if (k === "NEW" || k === "JUST_IN" || k === "ARRIVAL" || k === "NEW_ARRIVAL") {
    return `${base} border border-gold/70 bg-gold/15 text-ink`;
  }
  if (k === "LIMITED" || k === "LIMITED_EDITION" || k === "FEW_LEFT") {
    return `${base} bg-terracotta text-cream`;
  }
  if (
    k === "SALE" ||
    k === "OFFER" ||
    k.includes("OFF") ||
    k === "CLEARANCE"
  ) {
    return `${base} bg-terracotta/15 text-terracotta`;
  }
  if (k === "EXCLUSIVE" || k === "ONLINE_ONLY" || k === "YYEKAH_EDIT") {
    return `${base} border border-ink/20 bg-ink/5 text-ink`;
  }
  if (k === "HANDPICKED" || k === "CURATED") {
    return `${base} bg-gold/90 text-ink`;
  }

  const fallback = [
    "border border-line bg-cream-muted text-ink/75",
    "border border-terracotta/30 bg-white text-terracotta",
    "bg-ink/8 text-ink",
  ];
  return `${base} ${fallback[index % fallback.length]}`;
}

export function overflowBadgeClass(size: "card" | "pdp" = "card"): string {
  const base = size === "pdp" ? BASE_PDP : BASE;
  return `${base} border border-line bg-white text-muted`;
}

export function isLineBadge(label: string): boolean {
  const u = keyOf(label);
  return (
    u === "ORIGINAL" ||
    u === "ORIGINALS" ||
    u === "SELECT" ||
    u === "SELECTS" ||
    u === "HANDPICKED"
  );
}

export function splitPromoBadges(
  labels: string[],
  max = MAX_VISIBLE_PROMO_BADGES,
) {
  const visible = labels.slice(0, max);
  const overflow = Math.max(0, labels.length - visible.length);
  return { visible, overflow };
}
