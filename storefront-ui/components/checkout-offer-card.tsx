"use client";

import { useFormatPrice } from "@/lib/use-format-price";

export type OfferAppliesTo = "ALL" | "COLLECTION" | "PRODUCTS" | "CUSTOMERS";

export function offerCoversFullBag(
  appliesTo: OfferAppliesTo | null,
  qualifyingCount: number,
  itemCount: number,
) {
  if (itemCount <= 0) return true;
  if (appliesTo === "ALL" || appliesTo === "CUSTOMERS") return true;
  return qualifyingCount >= itemCount;
}

export function offerScopeLabel(
  appliesTo: OfferAppliesTo | null,
  qualifyingCount: number,
  itemCount: number,
) {
  if (offerCoversFullBag(appliesTo, qualifyingCount, itemCount)) {
    return "this order";
  }
  const n = Math.max(0, qualifyingCount);
  const m = Math.max(n, itemCount);
  return `${n} of ${m} ${m === 1 ? "item" : "items"}`;
}

export default function CheckoutOfferCard({
  discountPaise,
  label,
  percent,
  appliesTo,
  qualifyingCount,
  itemCount,
  nearMiss,
}: {
  discountPaise: number;
  label: string | null;
  percent: number | null;
  appliesTo: OfferAppliesTo | null;
  qualifyingCount: number;
  itemCount: number;
  nearMiss?: {
    needPaise: number;
    value: number;
    appliesTo: OfferAppliesTo;
    label?: string | null;
  } | null;
}) {
  const formatPrice = useFormatPrice();

  if (discountPaise > 0) {
    const pct = percent && percent > 0 ? `${percent}% off` : "Offer";
    const scope = offerScopeLabel(appliesTo, qualifyingCount, itemCount);
    return (
      <section className="border border-ink/10 bg-[#fafafa] px-4 py-4 sm:px-5">
        <p className="text-[10px] font-medium uppercase tracking-[0.16em] text-ink/40">
          Auto offer
        </p>
        <p className="mt-2 font-serif text-xl tracking-tight text-ink sm:text-2xl">
          {pct} · {scope}
        </p>
        <p className="mt-1 text-[15px] tabular-nums text-ink">
          −{formatPrice(discountPaise / 100)}
        </p>
        {label?.trim() ? (
          <p className="mt-1.5 text-[13px] leading-relaxed text-ink/50">
            {label.trim()}
          </p>
        ) : null}
      </section>
    );
  }

  if (!nearMiss || nearMiss.needPaise <= 0 || nearMiss.value <= 0) {
    return null;
  }

  const scoped =
    nearMiss.appliesTo === "PRODUCTS" || nearMiss.appliesTo === "COLLECTION";
  const hint = scoped
    ? `Add ${formatPrice(nearMiss.needPaise / 100)} more of eligible items for ${nearMiss.value}% off`
    : `Add ${formatPrice(nearMiss.needPaise / 100)} more to this order for ${nearMiss.value}% off`;

  return (
    <section className="border border-ink/10 bg-[#fafafa] px-4 py-4 sm:px-5">
      <p className="text-[10px] font-medium uppercase tracking-[0.16em] text-ink/40">
        Almost there
      </p>
      <p className="mt-2 font-serif text-xl tracking-tight text-ink sm:text-2xl">
        {hint}
      </p>
      {nearMiss.label?.trim() ? (
        <p className="mt-1.5 text-[13px] leading-relaxed text-ink/50">
          {nearMiss.label.trim()}
        </p>
      ) : null}
    </section>
  );
}
