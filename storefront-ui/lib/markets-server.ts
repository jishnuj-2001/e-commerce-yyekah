import { cookies } from "next/headers";
import { isMarketsEnabled, MARKET_COOKIE } from "@/lib/markets";

/** Market handle from cookie for RSC / server fetches. */
export async function getServerMarketHandle(): Promise<string | undefined> {
  if (!isMarketsEnabled()) return undefined;
  const raw = (await cookies()).get(MARKET_COOKIE)?.value;
  const handle = raw?.trim().toLowerCase();
  return handle || undefined;
}
