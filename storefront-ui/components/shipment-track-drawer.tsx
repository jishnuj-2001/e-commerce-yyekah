"use client";

import { useEffect, useState } from "react";
import Modal from "@/components/modal";
import {
  PackProgressBar,
  PackTimelineList,
  type PackTimelineEvent,
} from "@/components/pack-tracking-ui";
import { TrackingTimelineSkeleton } from "@/components/skeletons";
import { workingDayEddLabel } from "@/components/order-delivery-packs";
import { fetchMyOrder, type CustomerOrder } from "@/lib/customer-api";
import { canTrackOrder } from "@/lib/order-actions";
import {
  courierTrackUrl,
  friendlyCourierStatus,
  TRACK_COPY,
} from "@/lib/shipment-track";
import { toast } from "@/components/toast-host";
import type { OrderDeliveryPack } from "@/components/order-delivery-packs";

function packAwb(pack: OrderDeliveryPack) {
  return (pack.awbCode || pack.shipment?.awbCode || "").trim();
}

function scanEvents(pack: OrderDeliveryPack): PackTimelineEvent[] {
  const scans = pack.shipment?.scans ?? [];
  if (scans.length) {
    return scans.map((sc) => ({
      kind: "courier" as const,
      label: friendlyCourierStatus(sc.status),
      detail: [sc.location, sc.instructions].filter(Boolean).join(" · "),
      at: sc.at,
    }));
  }
  return (pack.timeline ?? [])
    .filter((e) => e.kind === "courier")
    .map((e) => ({
      ...e,
      label: friendlyCourierStatus(e.label),
    }));
}

function trackablePacks(order: CustomerOrder): OrderDeliveryPack[] {
  const packs = order.packs ?? [];
  const moving = packs.filter((p) => {
    const st = p.status ?? "";
    return (
      (st === "SHIPPED" || st === "DELIVERED") && Boolean(packAwb(p))
    );
  });
  if (moving.length) return moving;
  const withAwb = packs.filter((p) => packAwb(p));
  if (withAwb.length) return withAwb;
  if (order.trackingNumber?.trim()) {
    return [
      {
        id: order.id,
        sequence: 1,
        label: "Shipment",
        status: order.status,
        awbCode: order.trackingNumber,
        estimatedDays: order.estimatedDeliveryDays,
        shipment: {
          awbCode: order.trackingNumber,
          scans: (order.scans ?? []).map((s) => ({
            status: s.status,
            location: s.location,
            instructions: s.instructions,
            at: s.at,
          })),
        },
        items: [],
        timeline: [],
      },
    ];
  }
  return [];
}

function PackTrackBlock({
  pack,
  estimatedDeliveryDays,
  multi,
}: {
  pack: OrderDeliveryPack;
  estimatedDeliveryDays?: number | null;
  multi: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const awb = packAwb(pack);
  const scans = scanEvents(pack);
  const latest = scans.length ? scans[scans.length - 1] : null;
  const days = pack.estimatedDays ?? estimatedDeliveryDays ?? null;
  const carrierHref = awb ? courierTrackUrl(awb) : null;

  return (
    <article className="border border-ink/10 bg-white px-4 py-4 sm:px-5">
      {multi ? (
        <p className="text-[10px] font-medium uppercase tracking-[0.14em] text-ink/40">
          {pack.label || `Shipment ${pack.sequence}`}
        </p>
      ) : null}
      {latest ? (
        <p className={`${multi ? "mt-1.5" : ""} font-serif text-xl text-ink`}>
          {latest.label}
        </p>
      ) : (
        <p className={`${multi ? "mt-1.5" : ""} font-serif text-xl text-ink`}>
          {pack.status === "DELIVERED" ? "Delivered" : "Shipped"}
        </p>
      )}
      {latest?.detail ? (
        <p className="mt-1 text-[13px] leading-relaxed text-ink/55">
          {latest.detail}
        </p>
      ) : null}
      {days != null && days > 0 && pack.status !== "DELIVERED" ? (
        <p className="mt-1.5 text-[13px] text-ink/50">
          Expected by{" "}
          <span className="font-medium text-ink">{workingDayEddLabel(days)}</span>
        </p>
      ) : null}

      <PackProgressBar status={pack.status} />

      {awb ? (
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
          <div>
            <p className="text-[10px] uppercase tracking-[0.14em] text-ink/40">
              {TRACK_COPY.trackingNumber}
            </p>
            <p className="mt-0.5 font-mono text-[13px] text-ink">{awb}</p>
          </div>
          <button
            type="button"
            className="text-[11px] uppercase tracking-[0.12em] text-ink/45 hover:text-ink"
            aria-label={TRACK_COPY.copyTrackingNumber}
            onClick={() => {
              void navigator.clipboard.writeText(awb);
              setCopied(true);
              window.setTimeout(() => setCopied(false), 1600);
              toast(TRACK_COPY.trackingCopied, "success");
            }}
          >
            {copied ? "Copied" : "Copy"}
          </button>
        </div>
      ) : null}

      {scans.length > 0 ? (
        <PackTimelineList
          events={scans}
          compact
          alwaysOpen
          newestFirst
        />
      ) : null}

      {carrierHref ? (
        <a
          href={carrierHref}
          target="_blank"
          rel="noopener noreferrer"
          className="cta-link-muted mt-4 inline-flex !min-h-10"
        >
          {TRACK_COPY.openCarrierTracking}
        </a>
      ) : null}
    </article>
  );
}

export default function ShipmentTrackDrawer({
  open,
  onClose,
  orderNumber,
  seed,
}: {
  open: boolean;
  onClose: () => void;
  orderNumber: string | null;
  seed?: CustomerOrder | null;
}) {
  const [order, setOrder] = useState<CustomerOrder | null>(null);
  const [loading, setLoading] = useState(true);
  const fetchKey = open && orderNumber ? orderNumber : "";
  const [seenKey, setSeenKey] = useState(fetchKey);
  if (fetchKey !== seenKey) {
    setSeenKey(fetchKey);
    setOrder(null);
    setLoading(Boolean(fetchKey));
  }

  useEffect(() => {
    if (!open || !orderNumber) return;
    let cancelled = false;
    setLoading(true);
    void fetchMyOrder(orderNumber)
      .then((next) => {
        if (!cancelled) setOrder(next);
      })
      .catch(() => {
        if (!cancelled) setOrder(seed ?? null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // Seed is only a fallback if refetch fails.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, orderNumber]);

  const packs = order ? trackablePacks(order) : [];
  const multi = packs.length > 1;
  const showEmpty = !loading && (!order || !canTrackOrder(order));

  return (
    <Modal
      open={open}
      onClose={onClose}
      variant="drawer"
      labelledBy="shipment-track-title"
      panelClassName="flex max-sm:h-[min(88dvh,100%)] w-full flex-col overflow-hidden !p-0 sm:h-full sm:!max-w-md"
    >
      <div className="flex h-full min-h-0 flex-col">
        <div className="shrink-0 border-b border-ink/10 px-5 pb-4 pt-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[10px] font-medium uppercase tracking-[0.18em] text-ink/45">
                {order?.orderNumber || "Order"}
              </p>
              <h2
                id="shipment-track-title"
                className="mt-1 font-serif text-2xl tracking-tight text-ink"
              >
                Track
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="shrink-0 px-1 py-1 text-[11px] uppercase tracking-[0.14em] text-muted transition hover:text-ink"
            >
              Close
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">
          {loading ? (
            <TrackingTimelineSkeleton />
          ) : showEmpty ? (
            <p className="skeleton-swap-in py-8 text-sm text-ink/50">
              Tracking appears here once your parcel ships.
            </p>
          ) : (
            <div className="skeleton-swap-in space-y-4">
              {packs.map((pack) => (
                <PackTrackBlock
                  key={pack.id}
                  pack={pack}
                  estimatedDeliveryDays={order?.estimatedDeliveryDays}
                  multi={multi}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
