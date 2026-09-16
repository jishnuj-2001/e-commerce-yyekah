"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  findIndiaMarket,
  isIndiaMarket,
  isMarketsEnabled,
} from "@/lib/markets";
import { MARKET_ORIGIN_LINE } from "@/lib/market-copy";
import { useMarketStore } from "@/store/market";

const DISMISS_KEY = "yyekah_india_origin_hint";
const EXIT_MS = 340;

type Phase = "hidden" | "enter" | "visible" | "exit";

function readDismissed(): boolean {
  try {
    return sessionStorage.getItem(DISMISS_KEY) === "1";
  } catch {
    return false;
  }
}

/**
 * India-first reminder when Ship to is a non-India market.
 * YYEKAH is made and fulfilled from India — this nudges back to the primary market,
 * not auto-detecting US/UK from browser locale.
 */
export default function MarketGeoHint() {
  const enabled = useMarketStore((s) => s.enabled);
  const ready = useMarketStore((s) => s.ready);
  const switching = useMarketStore((s) => s.switching);
  const markets = useMarketStore((s) => s.markets);
  const market = useMarketStore((s) => s.market);
  const setMarket = useMarketStore((s) => s.setMarket);
  const [dismissed, setDismissed] = useState(true);
  const [phase, setPhase] = useState<Phase>("hidden");

  const indiaMarket = useMemo(() => findIndiaMarket(markets), [markets]);

  const eligible = Boolean(
    isMarketsEnabled() &&
      enabled &&
      ready &&
      !switching &&
      !dismissed &&
      markets.length > 1 &&
      market &&
      indiaMarket &&
      !isIndiaMarket(market),
  );

  useEffect(() => {
    setDismissed(readDismissed());
  }, []);

  useEffect(() => {
    if (!eligible) return;
    setPhase("enter");
    const raf = window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => setPhase("visible"));
    });
    return () => window.cancelAnimationFrame(raf);
  }, [eligible, market?.handle, indiaMarket?.handle]);

  const dismiss = useCallback(() => {
    try {
      sessionStorage.setItem(DISMISS_KEY, "1");
    } catch {
      /* ignore */
    }
    setDismissed(true);
    setPhase("exit");
    window.setTimeout(() => setPhase("hidden"), EXIT_MS);
  }, []);

  if (phase === "hidden" || !market || !indiaMarket) return null;

  return (
    <div
      className={`market-geo-hint ${
        phase === "exit"
          ? "market-geo-hint-closed"
          : phase === "enter"
            ? "market-geo-hint-enter"
            : "market-geo-hint-open"
      }`}
      role="status"
    >
      <div className="market-geo-hint-shell">
        <div className="market-geo-hint-inner">
          <p className="market-geo-hint-copy">
            {MARKET_ORIGIN_LINE}. Switch to India for home-market prices.
          </p>
          <div className="market-geo-hint-actions">
            <button
              type="button"
              className="market-geo-hint-primary"
              onClick={() => setMarket(indiaMarket.handle)}
            >
              Ship to India
            </button>
            <span className="market-geo-hint-sep" aria-hidden>
              ·
            </span>
            <button
              type="button"
              className="market-geo-hint-dismiss"
              onClick={dismiss}
            >
              Not now
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
