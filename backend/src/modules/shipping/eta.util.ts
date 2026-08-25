/** Deterministic delivery-day heuristic until live Shiprocket serviceability. */
export function estimateDeliveryDays(
  fromPincode: string,
  toPincode: string,
): number {
  const from = (fromPincode || '').replace(/\D/g, '');
  const to = (toPincode || '').replace(/\D/g, '');
  if (from.length < 3 || to.length < 3) return 6;
  if (from.slice(0, 3) === to.slice(0, 3)) return 2;
  if (from[0] === to[0]) return 4;
  return 6;
}
