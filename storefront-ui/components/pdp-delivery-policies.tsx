"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { BusyContent } from "@/components/loader";
import { fetchBootstrap } from "@/lib/customer-api";
import { fetchServiceability } from "@/lib/shipping-quote";
import { isIndiaMarket } from "@/lib/markets";
import { useMarketStore } from "@/store/market";

type PolicyRow = {
  id: string;
  title: string;
  summary: string;
  href: string;
  detail: string;
};

/** Strip API codes like `Not serviceable (not_serviceable)`. */
function formatServiceabilityMessage(raw?: string | null): string {
  if (!raw?.trim()) {
    return "We cannot deliver to this PIN yet — try another address";
  }
  let text = raw
    .replace(/\(\s*[a-z0-9]+(?:_[a-z0-9]+)+\s*\)/gi, "")
    .replace(/\b[a-z]+(?:_[a-z]+)+\b/gi, (m) =>
      m
        .split("_")
        .map((w) => w.toLowerCase())
        .join(" "),
    )
    .replace(/\s+/g, " ")
    .replace(/\s+([.,!?])/g, "$1")
    .trim();

  if (/^not serviceable\.?$/i.test(text)) {
    return "We cannot deliver to this PIN yet — try another address";
  }
  if (!text) {
    return "We cannot deliver to this PIN yet — try another address";
  }
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function buildPolicies(
  returnWindowDays?: number | null,
  reverseMode?: string | null,
): PolicyRow[] {
  const windowLabel =
    returnWindowDays != null && returnWindowDays > 0
      ? `${returnWindowDays} day${returnWindowDays === 1 ? "" : "s"} after delivery`
      : "see order for return window";
  const reverseCopy =
    reverseMode === "SELF_SHIP"
      ? "After approval you ship to the warehouse and submit tracking (at least 5 characters)."
      : reverseMode === "DISABLED"
        ? "Returns are not offered in this market."
        : "After approval, we arrange reverse pickup. Please keep the parcel ready at the delivery address by the ship-by date. The courier may check that it is unused and tagged.";
  const windowDetail =
    returnWindowDays != null && returnWindowDays > 0
      ? `Returns are for unused pieces with tags on (not washed, worn, or altered), defect, or wrong item. Pack as delivered. We refund — we do not exchange. Raise a request from your order page within ${returnWindowDays} day${returnWindowDays === 1 ? "" : "s"} of delivery. ${reverseCopy}`
      : `Returns are for unused pieces with tags on (not washed, worn, or altered), defect, or wrong item. Pack as delivered. We refund — we do not exchange. Raise a request from your order page within the return window shown on that order. ${reverseCopy}`;

  return [
    {
      id: "ship",
      title: "Shipping",
      summary: "2–4 working days to dispatch · ETA by PIN",
      href: "/policies/shipping",
      detail:
        "Orders leave the atelier in measured batches once confirmed. Check your PIN above for serviceability and an estimated delivery window. Free shipping applies when the store threshold is met.",
    },
    {
      id: "return",
      title: "Easy returns",
      summary: `${windowLabel} · defect, wrong item, or size/fit`,
      href: "/policies/returns",
      detail: windowDetail,
    },
    {
      id: "refund",
      title: "Refunds",
      summary: "5–7 banking days after QC",
      href: "/policies/refunds",
      detail:
        "Approved refunds go to the original payment method after we receive and inspect the return. Pre-ship cancel requests go through Support, then we refund. Failed automatic refunds are handled by support. We do not exchange — return for a refund and buy a different piece if you want another size or style.",
    },
  ];
}

/**
 * Snitch-style PDP trust stack: pin check + expandable policy rows.
 * PIN serviceability is India-only — international markets use flat rates at checkout.
 */
export default function PdpDeliveryPolicies({
  returnWindowDays: returnWindowDaysProp,
}: {
  returnWindowDays?: number | null;
} = {}) {
  const market = useMarketStore((s) => s.market);
  const india = useMemo(() => isIndiaMarket(market), [market]);

  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [ok, setOk] = useState<boolean | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [returnWindowDays, setReturnWindowDays] = useState<number | null>(
    returnWindowDaysProp ?? null,
  );
  const [reverseMode, setReverseMode] = useState<string | null>(null);

  useEffect(() => {
    if (returnWindowDaysProp != null) {
      setReturnWindowDays(returnWindowDaysProp);
    }
    let cancelled = false;
    void fetchBootstrap()
      .then((b) => {
        if (cancelled || !b) return;
        if (
          returnWindowDaysProp == null &&
          typeof b.returnWindowDays === "number" &&
          b.returnWindowDays > 0
        ) {
          setReturnWindowDays(b.returnWindowDays);
        }
        if (typeof b.reverseMode === "string") setReverseMode(b.reverseMode);
      })
      .catch(() => {
        /* keep generic copy */
      });
    return () => {
      cancelled = true;
    };
  }, [returnWindowDaysProp]);

  const policies = useMemo(
    () => buildPolicies(returnWindowDays, reverseMode),
    [returnWindowDays, reverseMode],
  );

  async function check() {
    const cleaned = pin.replace(/\D/g, "").slice(0, 6);
    if (cleaned.length !== 6) {
      setOk(false);
      setMessage("Enter a 6-digit PIN code");
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetchServiceability(cleaned);
      if (!res) {
        setOk(false);
        setMessage("Could not check this PIN right now");
        return;
      }
      setOk(res.serviceable);
      if (res.serviceable) {
        const eta =
          res.estimatedDays != null
            ? ` · usually ${res.estimatedDays} day${res.estimatedDays === 1 ? "" : "s"}`
            : "";
        setMessage(`Delivers to ${cleaned}${eta}`);
      } else {
        setMessage(formatServiceabilityMessage(res.message));
      }
    } catch {
      setOk(false);
      setMessage("Could not check this PIN right now");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-10 space-y-4">
      {india ? (
        <div className="sf-card bg-[#fafafa] p-4 sm:p-5">
          <div className="flex items-center gap-3">
            <span
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center border border-ink/15 bg-paper text-ink"
              aria-hidden
            >
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none">
                <path
                  d="M12 21s7-4.5 7-11a7 7 0 1 0-14 0c0 6.5 7 11 7 11Z"
                  stroke="currentColor"
                  strokeWidth="1.5"
                />
                <circle
                  cx="12"
                  cy="10"
                  r="2.25"
                  stroke="currentColor"
                  strokeWidth="1.5"
                />
              </svg>
            </span>
            <div>
              <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-ink">
                Check delivery
              </p>
              <p className="text-[12px] text-ink/50">
                Enter your PIN for ETA and serviceability
              </p>
            </div>
          </div>

          <div className="mt-4 flex gap-2">
            <input
              type="text"
              inputMode="numeric"
              autoComplete="postal-code"
              name="yyekah-pin-check"
              placeholder="PIN code"
              aria-label="PIN code"
              value={pin}
              onChange={(e) =>
                setPin(e.target.value.replace(/\D/g, "").slice(0, 6))
              }
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void check();
                }
              }}
              className="h-11 min-w-0 flex-1 border border-ink/15 bg-paper px-3 text-sm tabular-nums outline-none transition focus:border-ink sm:h-12"
            />
            <button
              type="button"
              disabled={busy}
              onClick={() => void check()}
              className="h-11 shrink-0 bg-ink px-5 text-[10px] font-medium uppercase tracking-[0.18em] text-white transition hover:bg-ink/90 disabled:opacity-50 sm:h-12"
            >
              <BusyContent busy={busy} tone="light">
                Check
              </BusyContent>
            </button>
          </div>
          <p
            className={`mt-3 min-h-[1.25rem] text-[13px] ${
              message
                ? ok
                  ? "text-[color:var(--sage)]"
                  : "text-[color:var(--madder)]"
                : "text-transparent"
            }`}
            aria-live="polite"
          >
            {message || "\u00a0"}
          </p>
        </div>
      ) : (
        <div className="sf-card bg-[#fafafa] p-4 sm:p-5">
          <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-ink">
            International shipping
          </p>
          <p className="mt-2 text-[13px] leading-relaxed text-ink/55">
            Shipping for {market?.name ?? "your region"} is calculated at
            checkout from your delivery address. Duties may apply on delivery
            where applicable.
          </p>
        </div>
      )}

      <ul className="sf-card divide-y divide-ink/10">
        {policies.map((row) => {
          const open = openId === row.id;
          return (
            <li key={row.id}>
              <button
                type="button"
                className="flex w-full items-center justify-between gap-3 px-4 py-4 text-left transition hover:bg-[#fafafa] sm:px-5"
                aria-expanded={open}
                onClick={() => setOpenId(open ? null : row.id)}
              >
                <span>
                  <span className="block text-[13px] font-medium text-ink">
                    {row.title}
                  </span>
                  <span className="mt-0.5 block text-[12px] text-ink/50">
                    {row.summary}
                  </span>
                </span>
                <span
                  className={`text-ink/40 transition duration-300 ease-[cubic-bezier(0.2,0,0,1)] ${
                    open ? "rotate-45" : ""
                  }`}
                  aria-hidden
                >
                  +
                </span>
              </button>
              <div
                className={`grid transition-all duration-300 ease-[cubic-bezier(0.2,0,0,1)] ${
                  open
                    ? "grid-rows-[1fr] opacity-100"
                    : "grid-rows-[0fr] opacity-0"
                }`}
              >
                <div className="overflow-hidden">
                  <div className="space-y-3 px-4 pb-4 sm:px-5">
                    <p className="text-[13px] leading-relaxed text-ink/60">
                      {row.detail}
                    </p>
                    <Link
                      href={row.href}
                      className="inline-block text-[11px] font-medium uppercase tracking-[0.16em] text-ink underline-offset-4 hover:underline"
                    >
                      Full policy
                    </Link>
                  </div>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
