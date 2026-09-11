const HEX = /^#([0-9a-fA-F]{6})$/;

export function sanitizeBrandHex(
  raw: string | null | undefined,
): string | null {
  const v = String(raw || "").trim();
  return HEX.test(v) ? v.toLowerCase() : null;
}
