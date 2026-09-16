"use client";

import Image from "next/image";
import type { CSSProperties } from "react";
import {
  MARKET_SWITCH_MIN_MS,
  resolveSwitchTarget,
} from "@/lib/market-switch";
import { marketOverlayFulfillmentCopy } from "@/lib/market-copy";
import { useMarketStore } from "@/store/market";

/** Full-screen market switch — paper, ink text, no chrome. */
export default function MarketSwitchOverlay() {
  const switching = useMarketStore((s) => s.switching);
  const switchExiting = useMarketStore((s) => s.switchExiting);
  const switchingTo = useMarketStore((s) => s.switchingTo);
  const target = resolveSwitchTarget(switchingTo);

  if (!switching || !target) return null;

  const currency = target.currencyCode?.toUpperCase();
  const presentment = [currency, `Deliver to ${target.name}`]
    .filter(Boolean)
    .join(" · ");

  return (
    <div
      className={`market-switch-scene ${
        switchExiting ? "market-switch-scene-exit" : ""
      }`}
      role="status"
      aria-live="polite"
      aria-busy={!switchExiting}
      aria-label={`Shopping in ${target.name}`}
      style={
        {
          "--market-switch-duration": `${MARKET_SWITCH_MIN_MS}ms`,
          "--market-switch-exit-ms": "520ms",
        } as CSSProperties
      }
    >
      <div className="market-switch-plain">
        <Image
          src="/brand/logo-ink.png"
          alt=""
          width={1400}
          height={678}
          priority
          unoptimized
          aria-hidden
          className="market-switch-logo nav-logo-ink-loop"
        />
        <p className="market-switch-eyebrow">Shopping in</p>
        <p className="market-switch-region font-serif">{target.name}</p>
        {presentment ? (
          <p className="market-switch-meta">{presentment}</p>
        ) : null}
        <p className="market-switch-fulfillment">
          {marketOverlayFulfillmentCopy(target.name)}
        </p>
      </div>
    </div>
  );
}
