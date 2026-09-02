/** Per-line ATP hint for bag / checkout (pure — safe on server and client). */
export function lineStockHint(
  available: number,
  quantity: number,
): string | null {
  if (!Number.isFinite(available)) return null;
  if (available <= 0) return "Sold out — remove to continue";
  if (quantity > available) {
    return available === 1
      ? "Only 1 left — lower quantity to continue"
      : `Only ${available} left — lower quantity to continue`;
  }
  if (available <= 3) {
    return available === 1 ? "Only 1 left" : `Only ${available} left`;
  }
  return null;
}
