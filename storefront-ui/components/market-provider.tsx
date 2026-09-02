"use client";

import { useEffect } from "react";
import { useMarketStore } from "@/store/market";
import { useCartStore } from "@/store/cart";
import { getCatalogProducts, isApiCatalogEnabled } from "@/lib/catalog";
import { getMarketCookie, isMarketsEnabled, setClientMarketHandle } from "@/lib/markets";

/** Hydrate active market; keep catalog cookie handle warm; resync bag prices. */
export default function MarketProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const hydrate = useMarketStore((s) => s.hydrate);
  const marketReady = useMarketStore((s) => !s.enabled || s.ready);
  const marketHandle = useMarketStore((s) => s.market?.handle ?? "");
  const marketCurrency = useMarketStore(
    (s) => s.market?.currencyCode?.toUpperCase() ?? "",
  );
  const syncStockFromProducts = useCartStore((s) => s.syncStockFromProducts);
  const cartHydrated = useCartStore((s) => s._hasHydrated);

  useEffect(() => {
    // Seed catalog ?market= from cookie before /markets returns (avoids INR fetch).
    if (isMarketsEnabled()) {
      const cookie = getMarketCookie();
      if (cookie) setClientMarketHandle(cookie);
    }
    void hydrate();
  }, [hydrate]);

  // After market + bag are ready, refresh line prices for presentment currency.
  useEffect(() => {
    if (!isMarketsEnabled() || !marketReady || !cartHydrated) return;
    if (!isApiCatalogEnabled()) return;
    const items = useCartStore.getState().items;
    if (!items.length) return;

    const stale = items.some((i) => {
      const lineCur = i.product.currencyCode?.toUpperCase();
      return !lineCur || (marketCurrency && lineCur !== marketCurrency);
    });
    if (!stale) return;

    let cancelled = false;
    void getCatalogProducts(marketHandle || undefined).then((products) => {
      if (cancelled || !products.length) return;
      syncStockFromProducts(products);
    });
    return () => {
      cancelled = true;
    };
  }, [
    marketReady,
    marketHandle,
    marketCurrency,
    cartHydrated,
    syncStockFromProducts,
  ]);

  return <>{children}</>;
}
