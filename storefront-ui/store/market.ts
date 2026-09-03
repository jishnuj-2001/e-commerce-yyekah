"use client";

import { create } from "zustand";
import {
  applyMarketQueryFromLocation,
  fetchActiveMarkets,
  findMarket,
  getMarketCookie,
  setClientMarketHandle,
  setMarketCookie,
  setMultiMarketActive,
  resolveMarketHandle,
  type MarketPublic,
} from "@/lib/markets";
import {
  beginMarketSwitch,
  maybePlayMarketIntroFromStorage,
  type MarketSwitchMode,
  type MarketSwitchTarget,
} from "@/lib/market-switch";

interface MarketStore {
  enabled: boolean;
  ready: boolean;
  switching: boolean;
  switchExiting: boolean;
  switchMode: MarketSwitchMode | null;
  switchingTo: MarketSwitchTarget | null;
  markets: MarketPublic[];
  market: MarketPublic | null;
  hydrate: () => Promise<void>;
  setMarket: (handle: string) => void;
}

export const useMarketStore = create<MarketStore>((set, get) => ({
  enabled: false,
  ready: false,
  switching: false,
  switchExiting: false,
  switchMode: null,
  switchingTo: null,
  markets: [],
  market: null,

  hydrate: async () => {
    applyMarketQueryFromLocation();
    const cookie = getMarketCookie();
    if (cookie) setClientMarketHandle(cookie);
    const markets = await fetchActiveMarkets();
    const multi = markets.length >= 2;
    setMultiMarketActive(multi);

    if (!multi) {
      const primary =
        markets.find((m) => m.isPrimary) ?? markets[0] ?? null;
      if (primary) {
        setMarketCookie(primary.handle);
        setClientMarketHandle(primary.handle);
      } else {
        setClientMarketHandle(null);
      }
      set({
        enabled: false,
        markets,
        market: primary,
        ready: true,
        switching: false,
        switchExiting: false,
        switchMode: null,
        switchingTo: null,
      });
      return;
    }

    const handle = resolveMarketHandle(markets, cookie);
    const market = findMarket(markets, handle);
    if (handle && market) {
      setMarketCookie(market.handle);
      setClientMarketHandle(market.handle);
    }
    set({
      enabled: true,
      markets,
      market,
      ready: true,
      switching: false,
      switchExiting: false,
      switchMode: null,
      switchingTo: null,
    });
    window.requestAnimationFrame(() => {
      maybePlayMarketIntroFromStorage(market);
    });
  },

  setMarket: (handle) => {
    const market = findMarket(get().markets, handle);
    const current = get().market;
    if (!market || market.handle === current?.handle) return;
    beginMarketSwitch({
      handle: market.handle,
      name: market.name,
      currencyCode: market.currencyCode,
    });
  },
}));
