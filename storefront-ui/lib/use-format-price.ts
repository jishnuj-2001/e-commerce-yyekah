"use client";

import { useCallback } from "react";
import { formatINR, formatMoney } from "@/lib/format";
import { isMarketsEnabled } from "@/lib/markets";
import { useMarketStore } from "@/store/market";

export const PRICE_PENDING = "—";

export type FormatPriceOptions = {
  /** Withhold display while market-bound API content is refetching. */
  pending?: boolean;
};

function normalizeAmountCurrency(code?: string | null): string | null {
  const tagged = code?.trim().toUpperCase() || null;
  if (!tagged || tagged === "PENDING") return null;
  return tagged;
}

/**
 * Format amounts in presentment currency.
 * Pass `amountCurrency` from the product (or market) so we never pair a USD
 * symbol with INR majors while catalog/bag catch up after market hydrate.
 */
export function useFormatPrice() {
  const marketReady = useMarketStore((s) => !s.enabled || s.ready);
  const marketCurrency = useMarketStore(
    (s) => s.market?.currencyCode?.toUpperCase() ?? "INR",
  );

  return useCallback(
    (
      amountMajor: number,
      amountCurrency?: string | null,
      opts?: FormatPriceOptions,
    ) => {
      if (opts?.pending) return PRICE_PENDING;
      if (!isMarketsEnabled()) return formatINR(amountMajor);
      if (!marketReady) return PRICE_PENDING;

      const tagged = normalizeAmountCurrency(amountCurrency);
      // Line priced in a different currency than active market → wait for sync.
      if (tagged && tagged !== marketCurrency) return PRICE_PENDING;

      return formatMoney(tagged ?? marketCurrency, Math.round(amountMajor * 100));
    },
    [marketReady, marketCurrency],
  );
}

/** Format checkout/API totals already in minor units (market presentment). */
export function useFormatMoneyMinor() {
  const marketReady = useMarketStore((s) => !s.enabled || s.ready);
  const currency = useMarketStore(
    (s) => s.market?.currencyCode?.toUpperCase() ?? "INR",
  );

  return useCallback(
    (amountMinor: number) => {
      if (!isMarketsEnabled()) return formatMoney("INR", amountMinor);
      if (!marketReady) return PRICE_PENDING;
      return formatMoney(currency, amountMinor);
    },
    [marketReady, currency],
  );
}
