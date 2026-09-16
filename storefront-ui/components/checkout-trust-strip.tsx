"use client";

import Link from "next/link";
import { useMarketTaxCopy } from "@/lib/use-market-tax-copy";

type Props = {
  returnWindowDays?: number;
  className?: string;
  /** From storefront bootstrap — configurable in console Settings. */
  paymentMethods?: string[];
};

const DEFAULT_METHODS = ["UPI", "Cards", "Netbanking", "Wallets"];

export default function CheckoutTrustStrip({
  returnWindowDays = 1,
  className = "",
  paymentMethods,
}: Props) {
  const { trustTaxClause } = useMarketTaxCopy();
  const methods =
    paymentMethods?.length && paymentMethods.some((m) => m.trim())
      ? paymentMethods.map((m) => m.trim()).filter(Boolean)
      : DEFAULT_METHODS;

  const paymentLine = trustTaxClause
    ? `${trustTaxClause} · Secure payments via Razorpay`
    : "Secure payments via Razorpay";

  return (
    <div
      className={`space-y-2.5 text-[11px] leading-relaxed text-muted ${className}`}
    >
      <ul className="space-y-1">
        <li>Handcrafted to order · Dispatches in 2–4 working days</li>
        <li>
          Returns within {returnWindowDays} days of delivery ·{" "}
          <Link
            href="/policies/returns"
            className="text-ink underline-offset-2 hover:underline"
          >
            Return policy
          </Link>
        </li>
        <li>{paymentLine}</li>
      </ul>
      {methods.length > 0 ? (
        <div
          className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5 text-[10px] uppercase tracking-[0.14em] text-ink/45"
          aria-label="Supported payment methods"
        >
          {methods.map((m, i) => (
            <span key={`${m}-${i}`} className="inline-flex items-center gap-3">
              {i > 0 ? <span aria-hidden>·</span> : null}
              <span>{m}</span>
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}
