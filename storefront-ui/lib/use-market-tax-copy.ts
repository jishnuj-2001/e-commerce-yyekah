"use client";

import { useMemo } from "react";
import { getMarketTaxLines } from "@/lib/market-tax-copy";
import { isMarketsEnabled } from "@/lib/markets";
import { useMarketStore } from "@/store/market";

export function useMarketTaxCopy() {
  const market = useMarketStore((s) => s.market);
  const enabled = isMarketsEnabled();
  return useMemo(
    () => getMarketTaxLines(market, { marketsEnabled: enabled }),
    [market, enabled],
  );
}
