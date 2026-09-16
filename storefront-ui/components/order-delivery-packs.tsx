"use client";

import Image from "next/image";
import { formatINR } from "@/lib/format";
import {
  customerPackExceptionMessage,
  friendlyCourierStatus,
  TRACK_COPY,
} from "@/lib/shipment-track";
import {
  PackProgressBar,
  type PackTimelineEvent,
} from "@/components/pack-tracking-ui";
import { OrderEyebrow, orderSurface } from "@/components/order-ui";

export type OrderDeliveryPack = {
  id: string;
  sequence: number;
  label: string;
  status?: string;
  estimatedDays?: number | null;
  shippingPaise?: number;
  awbCode?: string | null;
  exceptionNote?: string | null;
  warehouse?: {
    id: string;
    code: string;
    name: string;
    city: string;
    pincode: string;
  };
  shipment?: {
    awbCode?: string | null;
    courierName?: string | null;
    scans?: {
      status: string;
      location?: string | null;
      instructions?: string | null;
      at: string;
    }[];
  } | null;
  timeline?: PackTimelineEvent[];
  items: {
    id?: string;
    productId?: string | null;
    productName: string;
    imageUrl?: string | null;
    size: string;
    quantity: number;
    failedQty?: number;
    failReason?: string | null;
    unitPaise?: number;
  }[];
};

export function workingDayEddLabel(days: number) {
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

export function shippableQty(line: { quantity: number; failedQty?: number }) {
  return Math.max(0, line.quantity - (line.failedQty ?? 0));
}

export function lineQtyLabel(line: { quantity: number; failedQty?: number }) {
  const failed = line.failedQty ?? 0;
  const shippable = shippableQty(line);
  if (failed < 1) return `×${line.quantity}`;
  if (shippable < 1) return `×${line.quantity} unavailable`;
  return `×${shippable} shipping · ×${failed} unavailable`;
}

function packStatusLabel(status?: string) {
  switch (status) {
    case "PLANNED":
    case "PICKING":
    case "PACKING":
      return "Preparing";
    case "PACKED":
    case "LABELLED":
      return "Ready";
    case "SHIPPED":
      return "Shipped";
    case "DELIVERED":
      return "Delivered";
    case "EXCEPTION":
      return "Couldn't ship";
    case "CANCELLED":
      return "Cancelled";
    default:
      return null;
  }
}

export function OrderDeliveryPacks({
  packs,
  estimatedDeliveryDays,
  compact = false,
  showTrackLinks: _showTrackLinks = false,
  showPackTimelines = false,
}: {
  packs: OrderDeliveryPack[];
  estimatedDeliveryDays?: number | null;
  compact?: boolean;
  showTrackLinks?: boolean;
  showPackTimelines?: boolean;
}) {
  if (!packs.length) return null;

  const multi = packs.length > 1;
  const maxDays = Math.max(
    ...packs.map((p) => p.estimatedDays ?? 0),
    estimatedDeliveryDays ?? 0,
    0,
  );

  return (
    <section className={orderSurface}>
      <div
        className={`border-b border-ink/10 px-4 py-4 sm:px-5 ${compact ? "" : "sm:py-4"}`}
      >
        <OrderEyebrow>{multi ? "Shipments" : "Delivery"}</OrderEyebrow>
        <h2 className="mt-1 font-serif text-xl tracking-tight text-ink">
          {multi ? `${packs.length} shipments` : "Your delivery"}
        </h2>
        {multi ? (
          <p className="mt-1.5 text-[13px] leading-relaxed text-ink/50">
            Items ship from more than one location and may arrive on different
            days.
          </p>
        ) : maxDays > 0 ? (
          <p className="mt-1.5 text-[13px] text-ink/50">
            Expected by{" "}
            <span className="font-medium text-ink">
              {workingDayEddLabel(maxDays)}
            </span>
          </p>
        ) : null}
      </div>

      <ul className="space-y-0 divide-y divide-ink/10 px-4 sm:px-5">
        {packs.map((pack) => {
          const days = pack.estimatedDays ?? estimatedDeliveryDays ?? null;
          const status = packStatusLabel(pack.status);
          const trackingNo = pack.awbCode || pack.shipment?.awbCode || null;
          return (
            <li
              key={pack.id || String(pack.sequence)}
              className={`py-4 first:pt-4 last:pb-5 ${
                pack.status === "EXCEPTION" ? "bg-ink/[0.02]" : ""
              }`}
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-[11px] font-medium uppercase tracking-[0.1em] text-ink">
                  {multi
                    ? pack.label || `Shipment ${pack.sequence}`
                    : "Shipment"}
                  {status ? (
                    <span
                      className={`ml-2 font-normal normal-case tracking-normal ${
                        pack.status === "EXCEPTION"
                          ? "text-ink"
                          : "text-ink/45"
                      }`}
                    >
                      · {status}
                    </span>
                  ) : null}
                </p>
                {days != null && days > 0 ? (
                  <p className="text-[11px] text-ink/45">
                    {multi && pack.warehouse?.city
                      ? `${pack.warehouse.city} · `
                      : ""}
                    By{" "}
                    <span className="font-medium text-ink/70">
                      {workingDayEddLabel(days)}
                    </span>
                  </p>
                ) : multi && pack.warehouse?.city ? (
                  <p className="text-[11px] text-ink/45">
                    From {pack.warehouse.city}
                  </p>
                ) : null}
              </div>
              <ul className="mt-3 space-y-2">
                {pack.items.map((line, i) => (
                  <li
                    key={line.id || `${line.productName}-${line.size}-${i}`}
                    className="flex items-center gap-2.5 text-[12px]"
                  >
                    <span className="relative h-9 w-7 shrink-0 overflow-hidden bg-[#f0f0f0]">
                      {line.imageUrl ? (
                        <Image
                          src={line.imageUrl}
                          alt=""
                          fill
                          className="object-cover"
                          sizes="28px"
                        />
                      ) : null}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-ink/70">
                      {line.productName} · {line.size}{" "}
                      {lineQtyLabel(line)}
                    </span>
                  </li>
                ))}
              </ul>
              {typeof pack.shippingPaise === "number" ? (
                <p className="mt-2 text-[11px] tabular-nums text-ink/45">
                  Delivery{" "}
                  {pack.shippingPaise === 0
                    ? "FREE"
                    : formatINR(pack.shippingPaise / 100)}
                </p>
              ) : null}
              {trackingNo ? (
                <div className="mt-2 space-y-1">
                  <p className="text-[10px] uppercase tracking-[0.1em] text-ink/40">
                    {TRACK_COPY.trackingNumber}{" "}
                    <span className="font-mono normal-case tracking-normal text-ink/55">
                      {trackingNo}
                    </span>
                  </p>
                  {pack.shipment?.scans?.[pack.shipment.scans.length - 1] ? (
                    <p className="text-[11px] text-ink/55">
                      {TRACK_COPY.latestCourierUpdate}:{" "}
                      {friendlyCourierStatus(
                        pack.shipment.scans[pack.shipment.scans.length - 1]
                          .status,
                      )}
                      {pack.shipment.scans[pack.shipment.scans.length - 1]
                        .location
                        ? ` · ${pack.shipment.scans[pack.shipment.scans.length - 1].location}`
                        : ""}
                    </p>
                  ) : null}
                </div>
              ) : multi && pack.status !== "EXCEPTION" ? (
                <p className="mt-2 text-[11px] text-ink/45">
                  {TRACK_COPY.trackingPending}
                </p>
              ) : null}
              {pack.exceptionNote ||
              pack.items.some((l) => (l.failedQty ?? 0) > 0) ? (
                <p className="mt-2 text-[12px] text-ink/70">
                  {customerPackExceptionMessage(pack.exceptionNote, {
                    shortPick:
                      pack.status !== "EXCEPTION" &&
                      pack.items.some((l) => (l.failedQty ?? 0) > 0),
                  })}
                </p>
              ) : null}
              {showPackTimelines && multi ? (
                <div className="mt-3">
                  <PackProgressBar status={pack.status} />
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
