"use client";

import { useId, useState } from "react";
import Modal from "@/components/modal";
import { useMarketStore } from "@/store/market";
import { formatCountryCodes } from "@/lib/phone-countries";
import {
  MARKET_ORIGIN_LINE,
  marketDrawerIntroCopy,
  marketDrawerRegionLine,
} from "@/lib/market-copy";

function marketLabel(market: { name: string; currencyCode: string }) {
  return `${market.name} (${market.currencyCode})`;
}

type Props = {
  /** header = compact icon row; footer = stacked in dark footer */
  variant?: "header" | "footer";
  className?: string;
};

export default function MarketSelector({
  variant = "header",
  className = "",
}: Props) {
  const { enabled, ready, markets, market, setMarket } = useMarketStore();
  const [open, setOpen] = useState(false);
  const titleId = useId();

  if (!enabled || !ready || markets.length <= 1 || !market) return null;

  function pick(handle: string) {
    if (handle !== market?.handle) {
      setMarket(handle);
      return;
    }
    setOpen(false);
  }

  const drawer = (
    <Modal
      open={open}
      onClose={() => setOpen(false)}
      variant="drawer"
      panelClassName="bg-white max-sm:h-[min(88dvh,100%)]"
      labelledBy={titleId}
    >
      <div className="flex h-full min-h-0 flex-col">
        <div className="flex shrink-0 items-center justify-between border-b border-ink/10 px-5 py-5">
          <div>
            <h2
              id={titleId}
              className="font-serif text-2xl tracking-tight text-ink"
            >
              Ship to
            </h2>
            <p className="mt-1 text-[11px] uppercase tracking-[0.16em] text-ink/40">
              Delivery region &amp; currency
            </p>
            <p className="mt-2 max-w-sm text-[12px] leading-relaxed text-ink/55 normal-case tracking-normal">
              {marketDrawerIntroCopy()}
            </p>
            <p className="mt-2 text-[11px] font-medium uppercase tracking-[0.14em] text-ink/70">
              {MARKET_ORIGIN_LINE}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="text-ink/40 transition hover:text-ink"
            aria-label="Close"
          >
            ✕
          </button>
        </div>

        <ul className="min-h-0 flex-1 overflow-y-auto overscroll-contain py-2">
          {markets.map((m) => {
            const selected = m.handle === market.handle;
            return (
              <li key={m.id}>
                <button
                  type="button"
                  onClick={() => pick(m.handle)}
                  className="flex w-full items-center justify-between gap-3 border-b border-ink/10 px-5 py-4 text-left transition hover:bg-paper"
                  aria-current={selected ? "true" : undefined}
                >
                  <span>
                    <span className="block font-medium text-ink">{m.name}</span>
                    <span className="mt-0.5 block text-[11px] uppercase tracking-[0.14em] text-ink/40">
                      {m.currencyCode}
                      {m.countryCodes?.length
                        ? ` · ${formatCountryCodes(m.countryCodes)}`
                        : ""}
                    </span>
                    <span className="mt-1 block text-[11px] normal-case tracking-normal text-ink/45">
                      {marketDrawerRegionLine(m.name)}
                    </span>
                  </span>
                  {selected ? (
                    <span className="text-[11px] uppercase tracking-[0.14em] text-ink">
                      Selected
                    </span>
                  ) : null}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </Modal>
  );

  if (variant === "footer") {
    return (
      <div className={className}>
        <p className="text-[10px] uppercase tracking-[0.2em] text-white/40">
          Ship to
        </p>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="mt-4 w-full border border-white/15 px-3 py-2 text-left text-sm text-white/80 outline-none transition hover:border-white/35 hover:text-white"
          aria-haspopup="dialog"
          aria-expanded={open}
        >
          {marketLabel(market)}
        </button>
        {drawer}
      </div>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`inline-flex h-9 w-9 shrink-0 items-center justify-center text-ink/65 transition hover:text-ink sm:h-auto sm:w-auto sm:gap-1.5 sm:px-2 sm:py-2 sm:text-[11px] sm:uppercase sm:tracking-[0.12em] ${className}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`Ship to ${market.name} — delivers to ${market.name}, ships from India`}
      >
        <svg
          className="h-[1.05rem] w-[1.05rem] sm:hidden"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.5}
          aria-hidden
        >
          <circle cx="12" cy="12" r="9" />
          <path d="M3 12h18M12 3c2.5 2.8 4 6 4 9s-1.5 6.2-4 9M12 3c-2.5 2.8-4 6-4 9s1.5 6.2 4 9" />
        </svg>
        <span className="hidden sm:inline">Ship to</span>
        <span className="hidden max-w-[5.5rem] truncate text-ink/80 md:inline md:max-w-[7.5rem]">
          {market.name}
        </span>
      </button>
      {drawer}
    </>
  );
}
