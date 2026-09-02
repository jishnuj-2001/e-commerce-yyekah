"use client";

import Image from "next/image";
import type { CSSProperties } from "react";
import {
  MARKET_SWITCH_MIN_MS,
  resolveSwitchTarget,
} from "@/lib/market-switch";
import { marketOverlayFulfillmentCopy } from "@/lib/market-copy";
import { useMarketStore } from "@/store/market";

/** Full-screen branded transition — market switch or first landing. */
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
      <div className="market-switch-curtain" aria-hidden />
      <div className="market-switch-scene-bg" aria-hidden />
      <div className="market-switch-orb market-switch-orb-a" aria-hidden />
      <div className="market-switch-orb market-switch-orb-b" aria-hidden />

      <div className="market-switch-scene-lines" aria-hidden>
        <span />
        <span />
        <span className="market-switch-thread" />
        <span className="market-switch-thread market-switch-thread-b" />
      </div>

      <div className="market-switch-frame">
        <div className="market-switch-logo-stage">
          <span className="market-switch-ring market-switch-ring-outer" />
          <span className="market-switch-ring market-switch-ring-inner" />
          <div className="market-switch-logo-wrap">
            <Image
              src="/brand/logo-ink.png"
              alt="YYEKAH"
              width={280}
              height={136}
              priority
              unoptimized
              className="market-switch-logo"
            />
          </div>
        </div>

        <p className="market-switch-eyebrow">Shopping in</p>

        <h1 className="market-switch-title">
          <span className="market-switch-region">{target.name}</span>
        </h1>

        {presentment ? (
          <p className="market-switch-meta">{presentment}</p>
        ) : null}

        <p className="market-switch-fulfillment">
          {marketOverlayFulfillmentCopy(target.name)}
        </p>
      </div>

      <div className="market-switch-progress" aria-hidden>
        <div className="market-switch-progress-track">
          <div className="market-switch-progress-fill" />
          <div className="market-switch-progress-glow" />
        </div>
      </div>
    </div>
  );
}
