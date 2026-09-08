"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { BusyContent } from "@/components/loader";
import { fetchOffers, type PublicOffer } from "@/lib/customer-api";
import { formatINR } from "@/lib/format";

type Props = {
  subtotalPaise: number;
  couponInput: string;
  onCouponInputChange: (value: string) => void;
  appliedCode: string | null;
  discountPaise: number;
  discountLabel: string | null;
  autoApplied: boolean;
  couponError?: string | null;
  pending?: boolean;
  onApply: (code: string) => void | Promise<void>;
  onRemove: () => void;
  compactWhenApplied?: boolean;
};

function offerSavingsLabel(o: PublicOffer): string {
  if (o.type === "PERCENT") return `${o.value}% off`;
  return `${formatINR(o.value / 100)} off`;
}

function CouponRow({
  code,
  title,
  hint,
  state,
  pending,
  onApply,
  onRemove,
}: {
  code: string;
  title: string;
  hint: string;
  state: "idle" | "applied" | "locked";
  pending?: boolean;
  onApply?: () => void;
  onRemove?: () => void;
}) {
  return (
    <li
      className={`flex items-center gap-3 border px-3 py-2.5 ${
        state === "applied"
          ? "border-[color:var(--sage)]/40 bg-[color:var(--sage)]/[0.08]"
          : state === "locked"
            ? "border-ink/10 bg-[#fafafa]"
            : "border-ink/15 bg-paper"
      }`}
    >
      <div className="min-w-0 flex-1">
        <p
          className={`truncate font-mono text-[11px] uppercase tracking-[0.14em] ${
            state === "locked" ? "text-ink/40" : "text-ink"
          }`}
          title={code}
        >
          {code}
        </p>
        <p className="mt-0.5 truncate text-[11px] leading-snug text-ink/50">
          {title}
          {hint ? ` · ${hint}` : ""}
        </p>
      </div>
      {state === "applied" ? (
        <div className="shrink-0 text-right">
          <p className="text-[10px] font-medium uppercase tracking-[0.12em] text-[color:var(--sage-deep)]">
            Applied
          </p>
          {onRemove ? (
            <button
              type="button"
              className="mt-0.5 text-[10px] uppercase tracking-[0.12em] text-ink/50 transition hover:text-ink"
              onClick={onRemove}
            >
              Remove
            </button>
          ) : null}
        </div>
      ) : state === "locked" ? (
        <span className="shrink-0 text-[10px] uppercase tracking-[0.12em] text-ink/35">
          Locked
        </span>
      ) : (
        <button
          type="button"
          disabled={pending}
          className="shrink-0 cta-link text-[10px] tracking-[0.14em] disabled:opacity-50"
          onClick={onApply}
        >
          Apply
        </button>
      )}
    </li>
  );
}

export default function CouponPanel({
  subtotalPaise,
  couponInput,
  onCouponInputChange,
  appliedCode,
  discountPaise,
  discountLabel,
  autoApplied,
  couponError,
  pending = false,
  onApply,
  onRemove,
  compactWhenApplied = false,
}: Props) {
  const [offers, setOffers] = useState<PublicOffer[]>([]);

  useEffect(() => {
    void fetchOffers().then(setOffers);
  }, []);

  const listed = useMemo(() => {
    const coded = offers.filter((o) => o.code && !o.autoApply);
    const eligible = coded.filter((o) => subtotalPaise >= o.minSubtotalPaise);
    const locked = coded.filter((o) => o.minSubtotalPaise > subtotalPaise);
    return { eligible, locked, auto: offers.filter((o) => o.autoApply) };
  }, [offers, subtotalPaise]);

  const showEntry =
    !compactWhenApplied ||
    !appliedCode ||
    autoApplied ||
    Boolean(couponError);

  const rows = [
    ...listed.eligible.slice(0, 4),
    ...listed.locked.slice(0, 2),
  ].slice(0, 5);

  return (
    <div className="space-y-3">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-[10px] uppercase tracking-[0.16em] text-ink/45">
          Offers
        </p>
        <Link
          href="/offers"
          className="text-[10px] uppercase tracking-[0.12em] text-ink/55 transition hover:text-ink"
        >
          All offers
        </Link>
      </div>

      {showEntry ? (
        <div className="flex">
          <input
            value={couponInput}
            onChange={(e) => onCouponInputChange(e.target.value.toUpperCase())}
            placeholder="Enter code"
            className="input-field !py-2.5 text-sm uppercase"
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                const code = couponInput.trim();
                if (code) void onApply(code);
              }
            }}
          />
          <button
            type="button"
            className="cta-link shrink-0 self-center px-2 disabled:opacity-70"
            disabled={pending || !couponInput.trim()}
            onClick={() => void onApply(couponInput.trim())}
          >
            <BusyContent
              busy={pending}
              tone="dark"
              spinnerClassName="h-3.5 w-3.5"
            >
              Apply
            </BusyContent>
          </button>
        </div>
      ) : null}

      {couponError ? (
        <p className="text-xs text-ink">{couponError}</p>
      ) : null}

      {rows.length > 0 ? (
        <ul className="space-y-2">
          {rows.map((o) => {
            const code = o.code!;
            const selected =
              appliedCode?.toUpperCase() === code.toUpperCase() &&
              discountPaise > 0;
            const locked = subtotalPaise < o.minSubtotalPaise;
            const shortfall = o.minSubtotalPaise - subtotalPaise;
            const title =
              selected && discountLabel && discountLabel !== code
                ? discountLabel
                : o.label || offerSavingsLabel(o);
            const hint = selected
              ? `Save ${formatINR(discountPaise / 100)}`
              : locked
                ? `Add ${formatINR(shortfall / 100)} more`
                : o.minSubtotalPaise > 0
                  ? `Min ${formatINR(o.minSubtotalPaise / 100)}`
                  : "";
            return (
              <CouponRow
                key={code}
                code={code}
                title={title}
                hint={hint}
                state={selected ? "applied" : locked ? "locked" : "idle"}
                pending={pending}
                onApply={() => {
                  onCouponInputChange(code);
                  void onApply(code);
                }}
                onRemove={autoApplied ? undefined : onRemove}
              />
            );
          })}
        </ul>
      ) : null}

      {listed.auto.length > 0 && !appliedCode ? (
        <p className="text-[11px] text-ink/45">
          {listed.auto.map((o) => o.label).join(" · ")} applies automatically
          when eligible.
        </p>
      ) : null}
    </div>
  );
}
