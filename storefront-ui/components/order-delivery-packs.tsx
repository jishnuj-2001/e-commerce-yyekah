"use client";

import Image from "next/image";
import { formatINR } from "@/lib/format";
import {
  courierTrackUrl,
  customerPackExceptionMessage,
  TRACK_COPY,
} from "@/lib/shipment-track";
import {
  PackProgressBar,
  type PackTimelineEvent,
} from "@/components/pack-tracking-ui";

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

/** Customer-facing delivery packs (confirmation + order detail). */
export function OrderDeliveryPacks({
  packs,
  estimatedDeliveryDays,
  compact = false,
  showTrackLinks = false,
  showPackTimelines = false,
}: {
  packs: OrderDeliveryPack[];
  /** Order-level max ETA when packs lack days. */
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
    <section
      className={`border border-line bg-white ${
        compact ? "px-4 py-4 sm:px-5" : "px-4 py-4 sm:px-5 sm:py-5"
      }`}
    >
      <h2 className="font-serif text-xl">
        {multi ? "Delivery in separate packs" : "Delivery"}
      </h2>
      {multi ? (
        <p className="mt-2 text-sm text-muted">
          Items ship from more than one location and may arrive on different
          days. Each pack has its own ETA below.
        </p>
      ) : maxDays > 0 ? (
        <p className="mt-2 text-sm text-muted">
          Expected by{" "}
          <span className="font-medium text-ink">
            {workingDayEddLabel(maxDays)}
          </span>
        </p>
      ) : null}

      <ul className="mt-4 space-y-3">
        {packs.map((pack) => {
          const days = pack.estimatedDays ?? estimatedDeliveryDays ?? null;
          const status = packStatusLabel(pack.status);
          const trackingNo = pack.awbCode || pack.shipment?.awbCode || null;
          return (
            <li
              key={pack.id || String(pack.sequence)}
              className={`border px-3 py-3 ${
                pack.status === "EXCEPTION"
                  ? "border-terracotta/35 bg-terracotta/[0.04]"
                  : "border-cream-dark bg-cream/30"
              }`}
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-xs font-semibold uppercase tracking-[0.08em]">
                  {pack.label || `Pack ${pack.sequence}`}
                  {status ? (
                    <span
                      className={`ml-2 font-normal normal-case tracking-normal ${
                        pack.status === "EXCEPTION"
                          ? "text-terracotta"
                          : "text-muted"
                      }`}
                    >
                      · {status}
                    </span>
                  ) : null}
                </p>
                {days != null && days > 0 ? (
                  <p className="text-[11px] text-muted">
                    {pack.warehouse?.city
                      ? `From ${pack.warehouse.city} · `
                      : ""}
                    Arrives by{" "}
                    <span className="font-medium text-ink">
                      {workingDayEddLabel(days)}
                    </span>
                  </p>
                ) : pack.warehouse?.city ? (
                  <p className="text-[11px] text-muted">
                    From {pack.warehouse.city}
                  </p>
                ) : null}
              </div>
              <ul className="mt-2 space-y-1.5">
                {pack.items.map((line, i) => (
                  <li
                    key={line.id || `${line.productName}-${line.size}-${i}`}
                    className="flex items-center gap-2 text-[11px]"
                  >
                    <span className="relative h-8 w-6 shrink-0 overflow-hidden bg-cream-muted">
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
              {typeof pack.shippingPaise === "number" ? (
                <p className="mt-2 text-[11px] tabular-nums text-muted">
                  Delivery{" "}
                  {pack.shippingPaise === 0
                    ? "FREE"
                    : formatINR(pack.shippingPaise / 100)}
                </p>
              ) : null}
              {trackingNo ? (
                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                  <p className="font-mono text-[10px] text-muted">
                    {TRACK_COPY.trackingNumber} {trackingNo}
                  </p>
                  {showTrackLinks ? (
                    <a
                      href={courierTrackUrl(trackingNo)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] text-terracotta underline-offset-2 hover:underline"
                      title={TRACK_COPY.trackOpensNewTab}
                    >
                      {TRACK_COPY.trackShipment}
                    </a>
                  ) : null}
                </div>
              ) : showTrackLinks && multi ? (
                <p className="mt-2 text-[11px] text-muted">
                  {TRACK_COPY.trackingPending}
                </p>
              ) : null}
              {pack.exceptionNote ? (
                <p className="mt-1 text-[11px] text-terracotta">
                  {customerPackExceptionMessage(pack.exceptionNote)}
                </p>
              ) : null}
              {showPackTimelines ? (
                <PackProgressBar status={pack.status} />
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
