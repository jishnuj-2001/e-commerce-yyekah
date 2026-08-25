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
          ? "border-sage/35 bg-sage/5"
          : state === "locked"
            ? "border-line/80 bg-cream-muted/30"
            : "border-line bg-white"
      }`}
    >
      <div className="min-w-0 flex-1">
        <p
          className={`truncate font-mono text-[11px] uppercase tracking-[0.14em] ${
            state === "locked" ? "text-muted" : "text-terracotta"
          }`}
          title={code}
        >
          {code}
        </p>
        <p className="mt-0.5 truncate text-[11px] leading-snug text-muted">
          {title}
          {hint ? ` · ${hint}` : ""}
        </p>
      </div>
      {state === "applied" ? (
        <div className="shrink-0 text-right">
          <p className="text-[10px] font-medium uppercase tracking-[0.12em] text-sage">
            Applied
          </p>
          {onRemove ? (
            <button
              type="button"
              className="mt-0.5 text-[10px] uppercase tracking-[0.12em] text-terracotta hover:underline"
              onClick={onRemove}
            >
              Remove
            </button>
          ) : null}
        </div>
      ) : state === "locked" ? (
        <span className="shrink-0 text-[10px] uppercase tracking-[0.12em] text-muted">
          Locked
        </span>
      ) : (
        <button
          type="button"
          disabled={pending}
          className="shrink-0 border border-ink px-2.5 py-1 text-[10px] uppercase tracking-[0.14em] text-ink transition hover:bg-ink hover:text-white disabled:opacity-50"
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
        <p className="text-[10px] uppercase tracking-widest text-muted">
          Offers
        </p>
        <Link
          href="/offers"
          className="text-[10px] uppercase tracking-[0.12em] text-terracotta hover:underline"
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
            className="shrink-0 bg-ink px-4 text-[10px] uppercase tracking-widest text-white transition hover:bg-terracotta disabled:opacity-70"
            disabled={pending || !couponInput.trim()}
            onClick={() => void onApply(couponInput.trim())}
          >
            <BusyContent
              busy={pending}
              tone="light"
              spinnerClassName="h-3.5 w-3.5"
            >
              Apply
            </BusyContent>
          </button>
        </div>
      ) : null}

      {couponError ? (
        <p className="text-xs text-terracotta">{couponError}</p>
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
        <p className="text-[11px] text-muted">
          {listed.auto.map((o) => o.label).join(" · ")} applies automatically
          when eligible.
        </p>
      ) : null}
    </div>
  );
}
