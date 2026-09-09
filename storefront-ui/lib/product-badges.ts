/** Quiet text chips for PDP; shop tiles use filled merch pills. */

export const MAX_VISIBLE_PROMO_BADGES = 1;

const QUIET_CARD =
  "inline-block max-w-full truncate text-[9px] font-medium uppercase tracking-[0.14em] text-ink/55";

const QUIET_PDP =
  "inline-block max-w-full truncate text-[10px] uppercase tracking-[0.16em] text-ink/60";

const TILE_CHIP =
  "inline-flex items-center px-1.5 py-0.5 text-[9px] font-medium uppercase tracking-[0.14em]";

export const TILE_CHIP_NEW = `${TILE_CHIP} bg-ink text-white`;
export const TILE_CHIP_OFFER = `${TILE_CHIP} bg-[color:var(--madder)] text-white`;

function keyOf(label: string): string {
  return label.toUpperCase().replace(/[\s-]+/g, "_");
}

/** Normalize API / legacy badge labels to display copy. */
export function formatMerchBadge(label: string): string {
  const k = keyOf(label);
  if (k === "NEW" || k === "JUST_IN" || k === "NEW_ARRIVAL") return "New";
  return label.replace(/_/g, " ").trim();
}

export function isMerchBadge(label: string): boolean {
  const k = keyOf(label);
  return k === "NEW" || k === "JUST_IN" || k === "NEW_ARRIVAL";
}

/** Quiet B/W text chip — New only. */
export function promoBadgeClass(
  _label: string,
  _index = 0,
  size: "card" | "pdp" = "card",
): string {
  return size === "pdp" ? QUIET_PDP : QUIET_CARD;
}

export function overflowBadgeClass(size: "card" | "pdp" = "card"): string {
  return size === "pdp" ? QUIET_PDP : QUIET_CARD;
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

/** Keep only New for primary merch chips. */
export function merchBadgesFromProduct(badges?: string[] | null, legacy?: string | null): string[] {
  const raw = (badges?.length ? badges : legacy ? [legacy] : [])
    .map((b) => formatMerchBadge(b))
    .filter(Boolean)
    .filter((b) => isMerchBadge(b) && !isLineBadge(b));
  const out: string[] = [];
  for (const b of raw) {
    if (!out.some((x) => x.toLowerCase() === b.toLowerCase())) out.push(b);
  }
  return out.slice(0, MAX_VISIBLE_PROMO_BADGES);
}

export function splitPromoBadges(
  labels: string[],
  max = MAX_VISIBLE_PROMO_BADGES,
) {
  const merch = labels
    .map(formatMerchBadge)
    .filter((b) => isMerchBadge(b));
  const unique: string[] = [];
  for (const b of merch) {
    if (!unique.some((x) => x.toLowerCase() === b.toLowerCase())) unique.push(b);
  }
  const visible = unique.slice(0, max);
  const overflow = Math.max(0, unique.length - visible.length);
  return { visible, overflow };
}
