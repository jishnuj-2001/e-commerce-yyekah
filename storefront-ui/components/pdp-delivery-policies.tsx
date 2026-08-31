"use client";

import { useState } from "react";
import Link from "next/link";
import { fetchServiceability } from "@/lib/shipping-quote";
import { BusyContent } from "@/components/loader";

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

const POLICIES: PolicyRow[] = [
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
    summary: "7 days after delivery · tags on · unused",
    href: "/policies/returns",
    detail:
      "Raise a return from your order page within 7 days of delivery. Items should be unused with tags attached. After approval, ship back within 7 days. Defective or wrong items are always eligible.",
  },
  {
    id: "refund",
    title: "Refunds",
    summary: "5–7 banking days after QC",
    href: "/policies/refunds",
    detail:
      "Approved refunds go to the original payment method after we receive and inspect the return. Pre-ship cancels are refunded promptly. Failed automatic refunds are handled by support.",
  },
  {
    id: "exchange",
    title: "Exchanges",
    summary: "Size exchange when stock allows",
    href: "/policies/returns",
    detail:
      "When an alternate size is in stock for the same piece, we prefer exchange over return. If stock is gone for the season, we process a refund instead — editions are not remade.",
  },
];

/**
 * Snitch-style PDP trust stack: pin check + expandable policy rows.
 */
export default function PdpDeliveryPolicies() {
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [ok, setOk] = useState<boolean | null>(null);
  const [openId, setOpenId] = useState<string | null>("ship");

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
    <div className="mt-10 border-t border-ink/10 pt-8">
      <div className="rounded-none border border-ink/10 bg-[#fafafa] p-4 sm:p-5">
        <div className="flex items-center gap-2">
          <span
            className="inline-flex h-8 w-8 items-center justify-center border border-ink/15 bg-paper text-ink"
            aria-hidden
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none">
              <path
                d="M12 21s7-4.5 7-11a7 7 0 1 0-14 0c0 6.5 7 11 7 11Z"
                stroke="currentColor"
                strokeWidth="1.5"
              />
              <circle cx="12" cy="10" r="2.25" stroke="currentColor" strokeWidth="1.5" />
            </svg>
          </span>
          <div>
            <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-ink">
              Check delivery
            </p>
            <p className="text-[12px] text-ink/45">Enter PIN for ETA &amp; serviceability</p>
          </div>
        </div>

        <div className="mt-4 flex gap-2">
          <input
            type="text"
            inputMode="numeric"
            autoComplete="postal-code"
            placeholder="Enter PIN code"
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
            className="h-12 min-w-0 flex-1 border border-ink/15 bg-paper px-3 text-sm tabular-nums outline-none transition focus:border-ink"
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => void check()}
            className="h-12 shrink-0 bg-ink px-5 text-[10px] font-medium uppercase tracking-[0.18em] text-white transition hover:bg-ink/90 disabled:opacity-50"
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
                ? "text-ink/70"
                : "text-ink/50"
              : "text-transparent"
          }`}
          aria-live="polite"
        >
          {message || "\u00a0"}
        </p>
      </div>

      <ul className="mt-4 divide-y divide-ink/10 border border-ink/10">
        {POLICIES.map((row) => {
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
                  <span className="mt-0.5 block text-[12px] text-ink/45">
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
                  open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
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
