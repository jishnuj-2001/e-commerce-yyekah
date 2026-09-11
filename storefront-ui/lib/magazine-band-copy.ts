/** Template / inspector labels that must not print as magazine headings. */
export function magazineBandHeading(raw?: string | null): string {
  const t = String(raw || "").trim();
  if (!t) return "";
  if (
    /^(looks?|frames?|lookbook|overview|stories|on camera|the season|hero|craft|close)$/i.test(
      t,
    )
  ) {
    return "";
  }
  return t;
}

/** Placeholder card titles like "Look 01" are editor chrome, not captions. */
export function magazineStillCaption(raw?: string | null): string {
  const t = String(raw || "").trim();
  if (!t || /^looks?\s*\d*$/i.test(t)) return "";
  return t;
}
