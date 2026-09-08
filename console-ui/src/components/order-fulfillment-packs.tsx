"use client";

import { SoftBadge } from "@/components/ui-kit";
import { Thumb } from "@/components/thumb";
import { formatINR, packStatusLabel } from "@/lib/mock-data";
import { delhiveryPublicTrackUrl } from "@/lib/delhivery-track";
import type { ApiOrder } from "@/lib/api";

type Pack = NonNullable<ApiOrder["packs"]>[number];

function packStatusTone(status: string) {
  switch (status) {
    case "SHIPPED":
    case "DELIVERED":
      return "olive" as const;
    case "EXCEPTION":
    case "CANCELLED":
      return "danger" as const;
    default:
      return undefined;
  }
}

/** Admin order detail — multi-pack fulfillment breakdown. */
export function OrderFulfillmentPacksPanel({
  packs,
  estimatedDeliveryDays,
}: {
  packs: Pack[];
  estimatedDeliveryDays?: number | null;
}) {
  if (!packs.length) return null;
  const multi = packs.length > 1;
  const failedCount = packs.filter(
    (p) => p.status === "EXCEPTION" || p.status === "CANCELLED",
  ).length;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold">
          {multi ? `Fulfillment packs (${packs.length})` : "Fulfillment pack"}
          {failedCount > 0 ? (
            <span className="ml-2 text-[11px] font-medium normal-case tracking-normal text-[var(--danger)]">
              · {failedCount} failed
            </span>
          ) : null}
        </h2>
        {multi ? (
          <p className="text-[11px] text-muted">
            One order confirm, then each pack picks and ships on its own
          </p>
        ) : null}
      </div>
      <ul className="space-y-3">
        {packs.map((pack) => {
          const days = pack.estimatedDays ?? estimatedDeliveryDays ?? null;
          const awb = pack.awbCode || pack.shipment?.awbCode;
          const failed =
            pack.status === "EXCEPTION" || pack.status === "CANCELLED";
          return (
            <li
              key={pack.id}
              className={`rounded-[8px] border px-3 py-3 ${
                failed
                  ? "border-[var(--danger)]/40 bg-[var(--danger-soft)]"
                  : "border-line bg-[var(--paper-deep)]"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-xs font-semibold uppercase tracking-wide">
                    {multi
                      ? pack.label || `Pack ${pack.sequence}`
                      : "Shipment"}
                  </p>
                  <SoftBadge tone={packStatusTone(pack.status) ?? "neutral"}>
                    {packStatusLabel(pack.status)}
                  </SoftBadge>
                  <SoftBadge>
                    {pack.warehouse.code} · {pack.warehouse.city}
                  </SoftBadge>
                </div>
                {days != null && !failed ? (
                  <p className="text-[11px] text-muted">ETA {days}d</p>
                ) : null}
              </div>
              <ul className="mt-2 space-y-1.5">
                {pack.items.map((line) => (
                  <li
                    key={line.id}
                    className="flex items-center gap-2 text-xs"
                  >
                    <Thumb
                      src={line.imageUrl}
                      alt=""
                      className="h-8 w-6 shrink-0"
                    />
                    <span className="min-w-0 flex-1 truncate">
                      {line.productName} · {line.size} ×{line.quantity}
                    </span>
                    <span className="tabular-nums text-muted">
                      {formatINR((line.unitPaise * line.quantity) / 100)}
                    </span>
                  </li>
                ))}
              </ul>
              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted">
                <span>
                  Delivery{" "}
                  {pack.shippingPaise === 0
                    ? "FREE"
                    : formatINR(pack.shippingPaise / 100)}
                </span>
                {pack.shipment?.status ? (
                  <span>Shipment {pack.shipment.status}</span>
                ) : null}
                {awb ? (
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-mono">AWB {awb}</span>
                    <a
                      href={delhiveryPublicTrackUrl(awb)}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[var(--accent)] underline-offset-2 hover:underline"
                    >
                      Track
                    </a>
                  </span>
                ) : (
                  <span>No AWB yet</span>
                )}
              </div>
              {pack.exceptionNote ? (
                <p className="mt-2 text-[11px] font-medium text-[var(--danger)]">
                  {pack.exceptionNote}
                </p>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function orderPackSummary(order: ApiOrder) {
  const packs = order.packs ?? [];
  if (packs.length > 1) {
    const labelled = packs.filter((p) => p.awbCode || p.shipment?.awbCode)
      .length;
    return {
      whLabel: `${packs.length} WH`,
      awbLabel:
        labelled > 0
          ? `${labelled}/${packs.length} AWB`
          : `${packs.length} packs`,
      packCount: packs.length,
    };
  }
  const awb = order.trackingNumber;
  return {
    whLabel: order.fulfillmentWarehouse?.code || "—",
    awbLabel: awb
      ? `${order.courier || "Delhivery"} · ${awb}`
      : "—",
    packCount: packs.length || 1,
  };
}
