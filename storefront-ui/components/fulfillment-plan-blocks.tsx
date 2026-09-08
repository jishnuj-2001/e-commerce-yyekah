"use client";

import Image from "next/image";
import { formatINR } from "@/lib/format";
import { Skeleton } from "@/components/skeletons";
import type {
  FulfillmentPlan,
  FulfillmentPlanUnavailable,
} from "@/lib/checkout-api";

function eddLabel(days: number) {
  const d = new Date();
  let added = 0;
  while (added < days) {
    d.setDate(d.getDate() + 1);
    const day = d.getDay();
    if (day !== 0 && day !== 6) added += 1;
  }
  return new Intl.DateTimeFormat("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(d);
}

function FulfillmentPlanSkeleton() {
  return (
    <div
      className="space-y-3 border-b border-ink/10 px-5 py-4"
      aria-busy="true"
      aria-label="Loading delivery plan"
    >
      <Skeleton tone="surface" className="h-3 w-40 rounded-none" />
      <div className="border border-ink/10 bg-[#fafafa] px-3 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Skeleton tone="surface" className="h-3 w-16 rounded-none" />
            <Skeleton tone="surface" className="h-3 w-36 rounded-none" />
          </div>
          <div className="mt-2 space-y-2">
            <div className="flex items-center gap-2">
              <Skeleton
                tone="surface"
                className="h-8 w-6 shrink-0 rounded-none"
              />
              <Skeleton tone="surface" className="h-3 w-[70%] rounded-none" />
            </div>
            <div className="flex items-center gap-2">
              <Skeleton
                tone="surface"
                className="h-8 w-6 shrink-0 rounded-none"
              />
              <Skeleton tone="surface" className="h-3 w-[55%] rounded-none" />
            </div>
          </div>
          <Skeleton tone="surface" className="mt-2 h-3 w-24 rounded-none" />
      </div>
    </div>
  );
}

export function FulfillmentPlanBlocks({
  plan,
  loading,
  error,
  onRemoveUnavailable,
}: {
  plan: FulfillmentPlan | null;
  loading?: boolean;
  error?: string | null;
  onRemoveUnavailable?: (line: FulfillmentPlanUnavailable) => void;
}) {
  if (loading) {
    return <FulfillmentPlanSkeleton />;
  }
  if (error) {
    return (
      <div className="border-b border-ink/10 px-5 py-4 text-xs text-ink">
        {error}
      </div>
    );
  }
  if (!plan) return null;

  return (
    <div className="space-y-3 border-b border-ink/10 px-5 py-4">
      {plan.message ? (
        <p className="text-[11px] text-ink/50">{plan.message}</p>
      ) : null}

      {plan.packs.map((pack) => {
        const single = plan.packs.length === 1;
        return (
        <div
          key={pack.sequence}
          className="sf-card bg-[#fafafa] px-3 py-3"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-[0.08em]">
              {single ? "Your delivery" : pack.label}
            </p>
            <p className="text-[11px] text-ink/50">
              {single ? "" : `From ${pack.warehouseCity} · `}
              Arrives by{" "}
              <span className="font-medium text-ink">
                {eddLabel(pack.estimatedDays)}
              </span>
            </p>
          </div>
          <ul className="mt-2 space-y-1.5">
            {pack.lines.map((line) => (
              <li
                key={line.key}
                className="flex items-center gap-2 text-[11px]"
              >
                <span className="relative h-8 w-6 shrink-0 overflow-hidden bg-[#f0f0f0]">
                  {line.imageUrl ? (
                    <Image
                      src={line.imageUrl}
                      alt=""
                      fill
                      className="object-cover"
                      sizes="24px"
                    />
                  ) : null}
                </span>
                <span className="min-w-0 flex-1 truncate">
                  {line.productName} · {line.size} ×{line.quantity}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[11px] tabular-nums text-ink/50">
            Delivery{" "}
            {pack.shippingPaise === 0
              ? "FREE"
              : formatINR(pack.shippingPaise / 100)}
          </p>
        </div>
        );
      })}

      {plan.unavailable.length > 0 ? (
        <div className="border border-ink/40 bg-ink/5 px-3 py-3">
          {(() => {
            const codes = plan.unavailable.map((l) => l.code);
            const stockOnly = codes.every(
              (c) => c === "OOS" || c === "QTY_EXCEEDS_ATP",
            );
            const pinOnly = codes.every((c) => c === "UNSERVICEABLE");
            const title = stockOnly
              ? "Sold out or low stock"
              : pinOnly
                ? "Cannot deliver to this address"
                : "Cannot fulfill";
            const hint = stockOnly
              ? "Remove sold-out items or lower quantity to continue."
              : pinOnly
                ? "Remove these items or change delivery address to continue."
                : "Remove these items, change address, or adjust quantities.";
            return (
              <>
                <p className="text-xs font-semibold text-ink">{title}</p>
                <p className="mt-1 text-[11px] text-ink/50">{hint}</p>
              </>
            );
          })()}
          <ul className="mt-2 space-y-2">
            {plan.unavailable.map((line) => (
              <li
                key={line.key}
                className="flex items-start justify-between gap-2 text-[11px]"
              >
                <span>
                  <span className="font-medium text-ink">
                    {line.productName} · {line.size}
                    {line.quantity > 1 ? ` ×${line.quantity}` : ""}
                  </span>
                  <span className="mt-0.5 block text-ink/50">{line.message}</span>
                </span>
                {onRemoveUnavailable ? (
                  <button
                    type="button"
                    className="shrink-0 text-ink underline"
                    onClick={() => onRemoveUnavailable(line)}
                  >
                    Remove
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
