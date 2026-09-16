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
    <div className="w-full py-1" aria-busy="true" aria-label="Loading delivery">
      <Skeleton tone="surface" className="h-3 w-48 rounded-none" />
    </div>
  );
}

function UnavailableBlock({
  lines,
  onRemoveUnavailable,
}: {
  lines: FulfillmentPlanUnavailable[];
  onRemoveUnavailable?: (line: FulfillmentPlanUnavailable) => void;
}) {
  if (!lines.length) return null;
  const codes = lines.map((l) => l.code);
  const stockOnly = codes.every((c) => c === "OOS" || c === "QTY_EXCEEDS_ATP");
  const pinOnly = codes.every((c) => c === "UNSERVICEABLE");
  const title = stockOnly
    ? "Sold out or low stock"
    : pinOnly
      ? "Cannot deliver to this address"
      : "Cannot fulfill";
  const hint = stockOnly
    ? "Sold-out items are removed and low-stock quantities are updated automatically."
    : pinOnly
      ? "Remove these items or change delivery address to continue."
      : "Change address, or we will drop sold-out items so you can pay for the rest.";
  return (
    <div className="mt-4 w-full border border-ink/40 bg-ink/5 px-3 py-3">
      <p className="text-xs font-semibold text-ink">{title}</p>
      <p className="mt-1 text-[11px] text-ink/50">{hint}</p>
      <ul className="mt-2 space-y-2">
        {lines.map((line) => (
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
  );
}

export function FulfillmentPlanBlocks({
  plan,
  loading,
  error,
  onRetry,
  onRemoveUnavailable,
}: {
  plan: FulfillmentPlan | null;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  onRemoveUnavailable?: (line: FulfillmentPlanUnavailable) => void;
}) {
  if (loading) {
    return <FulfillmentPlanSkeleton />;
  }
  if (error) {
    return (
      <div className="w-full">
        <p className="text-[13px] text-ink">{error}</p>
        {onRetry ? (
          <button
            type="button"
            className="mt-2 text-[11px] font-medium uppercase tracking-[0.14em] text-ink/50 underline-offset-2 hover:text-ink hover:underline"
            onClick={onRetry}
          >
            Retry
          </button>
        ) : null}
      </div>
    );
  }
  if (!plan) return null;

  const packs = plan.packs ?? [];
  const multi = packs.length > 1;
  const etaDays = Math.max(
    0,
    ...packs.map((p) => p.estimatedDays ?? 0),
  );

  return (
    <div className="w-full min-w-0">
      {plan.message ? (
        <p className="mb-3 text-[11px] text-ink/50">{plan.message}</p>
      ) : null}

      {!multi ? (
        <div className="w-full text-[13px]">
          <p className="text-[10px] uppercase tracking-[0.16em] text-ink/40">
            Delivery
          </p>
          {etaDays > 0 ? (
            <p className="mt-1 text-ink">
              Arrives by{" "}
              <span className="font-medium">{eddLabel(etaDays)}</span>
            </p>
          ) : (
            <p className="mt-1 text-ink/55">Delivery date after address is set</p>
          )}
        </div>
      ) : (
        <div className="w-full space-y-4">
          <p className="text-[10px] uppercase tracking-[0.16em] text-ink/40">
            {packs.length} deliveries
          </p>
          {packs.map((pack) => (
            <div key={pack.sequence} className="w-full min-w-0">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-[13px] font-medium text-ink">{pack.label}</p>
                <p className="text-[12px] text-ink/50">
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
                    className="flex w-full items-center gap-2 text-[12px]"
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
              <p className="mt-2 text-[12px] tabular-nums text-ink/50">
                Delivery{" "}
                {pack.shippingPaise === 0
                  ? "FREE"
                  : formatINR(pack.shippingPaise / 100)}
              </p>
            </div>
          ))}
        </div>
      )}

      <UnavailableBlock
        lines={plan.unavailable}
        onRemoveUnavailable={onRemoveUnavailable}
      />
    </div>
  );
}
