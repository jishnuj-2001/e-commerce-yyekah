/** Season tag (period) vs collection name — never treat them as the same field. */

export function collectionSeasonTag(period?: string | null): string {
  return String(period || "").trim();
}

export function collectionDisplayName(
  title?: string | null,
  period?: string | null,
  override?: string | null,
): string {
  const season = collectionSeasonTag(period).toUpperCase();
  const over = String(override || "").trim();
  if (over && over.toUpperCase() !== season) return over;
  const name = String(title || "").trim();
  if (name && name.toUpperCase() !== season) return name;
  return over || name;
}
