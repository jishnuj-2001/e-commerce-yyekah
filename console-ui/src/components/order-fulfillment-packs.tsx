"use client";

import { SoftBadge } from "@/components/ui-kit";
import { Thumb } from "@/components/thumb";
import { formatINR, packStatusLabel } from "@/lib/mock-data";
import type { ApiOrder, ApiShipmentScan } from "@/lib/api";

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

function latestScan(pack: Pack): ApiShipmentScan | null {
  const scans = pack.shipment?.scans ?? [];
  if (!scans.length) return null;
  return [...scans].sort((a, b) => (a.at < b.at ? 1 : -1))[0] ?? null;
}

function packIssueSummary(pack: Pack) {
  const shortLines = pack.items.filter((l) => (l.failedQty ?? 0) > 0);
  const wholeFail =
    pack.status === "EXCEPTION" || pack.status === "CANCELLED";
  if (!wholeFail && shortLines.length === 0) return null;
  return { wholeFail, shortLines };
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
  const shortCount = packs.reduce(
    (n, p) => n + p.items.filter((l) => (l.failedQty ?? 0) > 0).length,
    0,
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold">
          {multi ? `Fulfillment packs (${packs.length})` : "Fulfillment pack"}
          {failedCount > 0 ? (
            <span className="ml-2 text-[11px] font-medium normal-case tracking-normal text-[var(--danger)]">
              · {failedCount} pack fail
            </span>
          ) : null}
          {shortCount > 0 ? (
            <span className="ml-2 text-[11px] font-medium normal-case tracking-normal text-[var(--danger)]">
              · {shortCount} short pick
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
          const issue = packIssueSummary(pack);
          const scan = latestScan(pack);
          return (
            <li
              key={pack.id}
              className={`rounded-[8px] border px-3 py-3 ${
                failed
                  ? "border-[var(--danger)]/40 bg-[var(--danger-soft)]"
                  : issue
                    ? "border-amber-500/35 bg-amber-500/[0.06]"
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
                {pack.items.map((line) => {
                  const short = (line.failedQty ?? 0) > 0;
                  return (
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
                        {line.productName} · {line.size} ×
                        {Math.max(0, line.quantity - (line.failedQty ?? 0))}
                        {short
                          ? ` · short ${line.failedQty} of ${line.quantity}`
                          : ""}
                      </span>
                      <span className="tabular-nums text-muted">
                        {formatINR((line.unitPaise * line.quantity) / 100)}
                      </span>
                    </li>
                  );
                })}
              </ul>
              {issue ? (
                <div className="mt-2 space-y-1 rounded-[6px] border border-[var(--danger)]/20 bg-[var(--paper)] px-2.5 py-2 text-[11px]">
                  {issue.wholeFail ? (
                    <p className="font-medium text-[var(--danger)]">
                      Pack fail
                      {pack.exceptionNote ? ` — ${pack.exceptionNote}` : ""}
                    </p>
                  ) : (
                    <p className="font-medium text-[var(--danger)]">
                      Short pick — remaining units stay on this AWB
                    </p>
                  )}
                  {issue.shortLines.map((line) => (
                    <p key={line.id} className="text-muted">
                      {line.productName} · {line.size}: {line.failedQty} of{" "}
                      {line.quantity} not picked
                      {line.failReason ? ` — ${line.failReason}` : ""}
                    </p>
                  ))}
                </div>
              ) : pack.exceptionNote ? (
                <p className="mt-2 text-[11px] font-medium text-[var(--danger)]">
                  {pack.exceptionNote}
                </p>
              ) : null}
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
                  <span className="font-mono">AWB {awb}</span>
                ) : (
                  <span>No AWB yet</span>
                )}
                {scan ? (
                  <span>
                    Courier {scan.status}
                    {scan.location ? ` · ${scan.location}` : ""}
                  </span>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function orderLatestCourierStatus(order: ApiOrder): string | null {
  const packScans = (order.packs ?? []).flatMap(
    (p) => p.shipment?.scans ?? [],
  );
  const scans = packScans.length ? packScans : order.scans ?? [];
  if (!scans.length) return null;
  const latest = [...scans].sort((a, b) => (a.at < b.at ? 1 : -1))[0];
  if (!latest) return null;
  return latest.location
    ? `${latest.status} · ${latest.location}`
    : latest.status;
}

export function orderPackSummary(order: ApiOrder) {
  const packs = order.packs ?? [];
  const courier = orderLatestCourierStatus(order);
  if (packs.length > 1) {
    const labelled = packs.filter((p) => p.awbCode || p.shipment?.awbCode)
      .length;
    return {
      whLabel: `${packs.length} WH`,
      awbLabel: courier
        ? courier
        : labelled > 0
          ? `${labelled}/${packs.length} AWB`
          : `${packs.length} packs`,
      packCount: packs.length,
    };
  }
  const awb = order.trackingNumber;
  return {
    whLabel: order.fulfillmentWarehouse?.code || "—",
    awbLabel: courier
      ? courier
      : awb
        ? `${order.courier || "Delhivery"} · ${awb}`
        : "—",
    packCount: packs.length || 1,
  };
}
