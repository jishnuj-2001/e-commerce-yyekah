import type { ApiMarket, ApiMarketPublic } from "@/lib/api";

/** Union of ISO country codes from ACTIVE markets (Ship-to regions). */
export function unionActiveMarketCountryCodes(
  markets: Array<Pick<ApiMarket | ApiMarketPublic, "countryCodes"> & { status?: string }>,
): string[] {
  const set = new Set<string>();
  for (const m of markets) {
    if ("status" in m && m.status && m.status !== "ACTIVE") continue;
    for (const c of m.countryCodes ?? []) {
      const cc = c.trim().toUpperCase();
      if (cc) set.add(cc);
    }
  }
  return [...set].sort();
}
