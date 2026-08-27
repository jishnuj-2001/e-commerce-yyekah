"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuthStore } from "@/store/auth";
import { useUiStore } from "@/store/ui";
import {
  fetchMyOrder,
  type CustomerOrder,
  type OrderTimelineEvent,
} from "@/lib/customer-api";
import { downloadOrderInvoice } from "@/lib/checkout-api";
import { BusyContent } from "@/components/loader";
import { formatINR } from "@/lib/format";
import {
  formatTrackWhen,
  getOrderFulfillmentCopy,
  getRefundCopy,
  isTerminalStatus,
  mockEta,
  type TrackingEvent,
} from "@/lib/mock-tracking";
import { OrderDetailSkeleton } from "@/components/skeletons";
import OrderActionsPanel from "@/components/order-actions-panel";
import {
  OrderDeliveryPacks,
  workingDayEddLabel,
} from "@/components/order-delivery-packs";
import { OrderPriceDetails } from "@/components/order-price-details";
import { WhatHappensNextSection } from "@/components/order-confirmation-details";
import {
  courierTrackUrl,
  friendlyCourierStatus,
  TRACK_COPY,
} from "@/lib/shipment-track";
import {
  FULFILLMENT_PIPELINE,
  orderPipelineIndex,
  packPipelineIndex,
} from "@/components/pack-tracking-ui";
import { toast } from "@/components/toast-host";

const PAID = new Set([
  "PAID",
  "CONFIRMED",
  "PACKED",
  "SHIPPED",
  "PARTIALLY_SHIPPED",
  "DELIVERED",
]);

function mapApiTimeline(
  events: OrderTimelineEvent[],
  orderStatus: string,
): TrackingEvent[] {
  if (!events.length) return [];
  const terminal =
    orderStatus === "DELIVERED" ||
    orderStatus === "CANCELLED" ||
    orderStatus === "FAILED_PAYMENT";
  return events.map((event, i) => {
    const isLast = i === events.length - 1;
    const isRefund = event.status.startsWith("REFUND_");
    return {
      id: `${event.status}-${i}`,
      title: event.label,
      detail: event.detail,
      at: new Date(event.at),
      done: !isLast || terminal || isRefund,
      current: isLast && !terminal && !isRefund,
    };
  });
}

export default function OrderView() {
  const pathname = usePathname();
  const id = pathname.split("/").filter(Boolean).pop() || "";
  const router = useRouter();
  const { ready, isLoggedIn } = useAuthStore();
  const openLogin = useUiStore((s) => s.openLogin);
  const [order, setOrder] = useState<CustomerOrder | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [invoiceBusy, setInvoiceBusy] = useState(false);

  useEffect(() => {
    if (!ready) return;
    if (!isLoggedIn()) {
      openLogin();
      router.replace("/");
      return;
    }
    fetchMyOrder(id)
      .then(setOrder)
      .catch(() => setError("Order not found"));
  }, [id, ready, isLoggedIn, openLogin, router]);

  if (!ready || !isLoggedIn() || (!order && !error)) {
    return <OrderDetailSkeleton />;
  }

  if (error || !order) {
    return (
      <div className="py-16 text-center">
        <p className="text-terracotta">{error || "Not found"}</p>
        <button
          type="button"
          className="btn-primary mt-6"
          onClick={() => router.push("/account?tab=orders")}
        >
          Back to orders
        </button>
      </div>
    );
  }

  const copy = getOrderFulfillmentCopy(order);
  const refundCopy = getRefundCopy(order.refundStatus);
  const cancelled = isTerminalStatus(order.status);
  const awaitingPay = order.status === "PENDING_PAYMENT";
  const paid = Boolean(order.status && PAID.has(order.status));
  const packs = order.packs ?? [];
  const multiPack = packs.length > 1;
  const singlePackStatus = packs.length === 1 ? packs[0]?.status : undefined;
  const pipelineIdx =
    singlePackStatus != null
      ? packPipelineIndex(singlePackStatus)
      : orderPipelineIndex(order.status);
  const refundRows = order.refunds ?? [];
  const packDays = packs
    .map((p) => p.estimatedDays)
    .filter((d): d is number => d != null && d > 0);
  const packTrackingNumbers = packs
    .map((p) => p.awbCode)
    .filter((a): a is string => Boolean(a));
  const hasTracking = Boolean(
    order.trackingNumber || packTrackingNumbers.length,
  );
  const trackingNo = order.trackingNumber || packTrackingNumbers[0] || null;

  /** Single-pack / order-level ETA only — multi-pack ETAs live on each pack card. */
  let etaLine: string | null = null;
  if (!cancelled) {
    if (multiPack) {
      if (packDays.length >= 2) {
        const minD = Math.min(...packDays);
        const maxD = Math.max(...packDays);
        etaLine =
          minD === maxD
            ? `Per pack · by ${workingDayEddLabel(minD)}`
            : `Per pack · ${workingDayEddLabel(minD)} – ${workingDayEddLabel(maxD)}`;
      } else if (packDays.length === 1) {
        etaLine = `Per pack · by ${workingDayEddLabel(packDays[0])}`;
      } else if (order.estimatedDeliveryDays != null) {
        etaLine = `Latest pack · by ${workingDayEddLabel(order.estimatedDeliveryDays)}`;
      } else {
        etaLine = "See each pack below";
      }
    } else if (order.estimatedDeliveryDays != null) {
      etaLine = `by ${workingDayEddLabel(order.estimatedDeliveryDays)}`;
    } else if (packDays[0] != null) {
      etaLine = `by ${workingDayEddLabel(packDays[0])}`;
    } else {
      etaLine = mockEta(order);
    }
  }

  const scans = order.scans ?? [];
  const latestScan = scans.length ? scans[scans.length - 1] : null;
  const timeline = mapApiTimeline(order.timeline ?? [], order.status);
  const orderOnlyTimeline = multiPack
    ? timeline.filter(
        (e) =>
          /order placed|paid|refund/i.test(e.title) ||
          e.id.includes("REFUND"),
      )
    : timeline;
  /** Multi-pack: payment/refund only. Single-pack: pack card covers status. */
  const showOrderTimelineSection =
    multiPack && orderOnlyTimeline.length > 0;
  const statusHeadline = latestScan
    ? `${friendlyCourierStatus(latestScan.status)}${
        latestScan.location ? ` · ${latestScan.location}` : ""
      }`
    : copy.headline;

  return (
    <div className="tab-panel">
      <Link
        href="/account?tab=orders"
        className="text-xs uppercase tracking-[0.14em] text-muted transition hover:text-terracotta"
      >
        ← Order history
      </Link>

      <header className="mt-4 flex flex-wrap items-end justify-between gap-4 border-b border-line pb-6">
        <div>
          <p className="eyebrow">Tracking</p>
          <h1 className="mt-1 font-sans text-xl font-medium tracking-wide text-ink sm:text-2xl md:text-[1.75rem]">
            Order #{order.orderNumber}
          </h1>
          <p className="mt-2 text-xs uppercase tracking-[0.16em] text-muted">
            Placed{" "}
            {order.createdAt
              ? new Date(order.createdAt).toLocaleDateString("en-IN", {
                  day: "numeric",
                  month: "short",
                  year: "numeric",
                })
              : "—"}
            {multiPack ? ` · ${packs.length} packs` : ""}
          </p>
        </div>
        <div className="flex flex-col items-end gap-2">
          <span
            className={`inline-flex px-3 py-1.5 text-[10px] uppercase tracking-widest ${
              cancelled
                ? "bg-ink/10 text-muted"
                : awaitingPay
                  ? "bg-terracotta/10 text-terracotta"
                  : "bg-ink text-cream"
            }`}
          >
            {copy.label}
          </span>
          {refundCopy ? (
            <span
              className={`inline-flex px-2.5 py-1 text-[9px] uppercase tracking-widest ${
                refundCopy.tone === "done"
                  ? "bg-sage/15 text-sage"
                  : "bg-terracotta/10 text-terracotta"
              }`}
            >
              {refundCopy.label}
              {order.refundAmountPaise != null
                ? ` · ${formatINR(order.refundAmountPaise / 100)}`
                : ""}
            </span>
          ) : null}
        </div>
      </header>

      <div className="stagger-children mt-8 space-y-6">
        {paid ? (
          <section className="border border-line bg-white px-4 py-4 sm:px-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-serif text-xl">Tax invoice</h2>
                <p className="mt-1 text-sm text-muted">
                  Download the GST invoice for this payment.
                </p>
              </div>
              <button
                type="button"
                className="btn-outline !min-h-10"
                disabled={invoiceBusy}
                onClick={async () => {
                  setInvoiceBusy(true);
                  try {
                    await downloadOrderInvoice(order.orderNumber, {
                      authed: true,
                    });
                  } catch (e) {
                    toast(
                      e instanceof Error
                        ? e.message
                        : "Could not download invoice",
                      "error",
                    );
                  } finally {
                    setInvoiceBusy(false);
                  }
                }}
              >
                <BusyContent
                  busy={invoiceBusy}
                  spinnerClassName="h-3.5 w-3.5"
                >
                  Download invoice
                </BusyContent>
              </button>
            </div>
          </section>
        ) : null}

        <section className="border border-line bg-white px-4 py-4 sm:px-5 sm:py-5">
          <p className="text-[10px] uppercase tracking-widest text-muted">
            Current status
          </p>
          <h2
            className={`mt-2 font-serif text-2xl ${
              cancelled ? "text-muted" : "text-terracotta"
            }`}
          >
            {copy.label}
          </h2>
          <p className="mt-2 text-sm text-ink/75">{statusHeadline}</p>
          <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm">
            {!cancelled && etaLine ? (
              <p>
                <span className="text-muted">ETA · </span>
                {etaLine}
              </p>
            ) : null}
            {order.paymentLabel ? (
              <p>
                <span className="text-muted">Payment · </span>
                {order.paymentLabel}
              </p>
            ) : null}
            {multiPack ? (
              <p>
                <span className="text-muted">Packs · </span>
                {packs.length} separate deliveries
              </p>
            ) : null}
            {!cancelled && hasTracking && !multiPack ? (
              <>
                <p>
                  <span className="text-muted">{TRACK_COPY.trackingNumber} · </span>
                  <span className="font-mono text-xs">{trackingNo || "—"}</span>
                </p>
                {order.trackingUrl || trackingNo ? (
                  <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <a
                      href={
                        order.trackingUrl || courierTrackUrl(trackingNo!)
                      }
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-terracotta underline-offset-2 hover:underline"
                      title={TRACK_COPY.trackOpensNewTab}
                    >
                      {TRACK_COPY.trackShipment}
                    </a>
                    {trackingNo ? (
                      <button
                        type="button"
                        className="text-[11px] uppercase tracking-wider text-muted hover:text-ink"
                        onClick={() => {
                          void navigator.clipboard.writeText(trackingNo);
                          toast(TRACK_COPY.trackingCopied, "success");
                        }}
                      >
                        {TRACK_COPY.copyTrackingNumber}
                      </button>
                    ) : null}
                  </p>
                ) : null}
              </>
            ) : !cancelled && !awaitingPay && !multiPack ? (
              <p className="text-muted">
                Your tracking number appears here once this order ships.
              </p>
            ) : multiPack && !cancelled && !awaitingPay ? (
              <p className="text-muted">
                {packTrackingNumbers.length > 0
                  ? TRACK_COPY.trackEachPack
                  : TRACK_COPY.trackingPending}
              </p>
            ) : null}
          </div>

          {/* Order-level bar is misleading for multi-pack (packs move independently). */}
          {!cancelled && !awaitingPay && !multiPack && pipelineIdx >= 0 ? (
            <div className="-mx-4 mt-6 overflow-x-auto px-4 sm:mx-0 sm:overflow-visible sm:px-0">
              <ol className="grid min-w-[min(100%,320px)] grid-cols-4 gap-1 sm:min-w-0">
                {FULFILLMENT_PIPELINE.map((step, i) => {
                  const done = i <= pipelineIdx;
                  const active = i === pipelineIdx;
                  return (
                    <li key={step} className="min-w-0 text-center">
                      <div
                        className={`mx-auto h-1.5 w-full ${
                          done ? "bg-terracotta" : "bg-cream-dark"
                        } ${active ? "ring-1 ring-terracotta/40" : ""}`}
                      />
                      <p
                        className={`mt-2 truncate text-[9px] uppercase tracking-wider sm:text-[10px] ${
                          done ? "text-ink" : "text-muted"
                        }`}
                      >
                        {step}
                      </p>
                    </li>
                  );
                })}
              </ol>
            </div>
          ) : null}
          {multiPack && !cancelled && !awaitingPay ? (
            <p className="mt-4 text-xs text-muted">
              Each pack below shows its own progress and tracking link once
              shipped.
            </p>
          ) : null}
        </section>

        {refundRows.length > 0 ||
        (order.refundStatus && order.refundStatus !== "NONE") ? (
          <section className="border border-line bg-white px-4 py-4 sm:px-5">
            <h2 className="font-serif text-xl">Refund</h2>
            <p className="mt-1 text-sm text-muted">
              {refundCopy?.tone === "done"
                ? "Paid to your original payment method."
                : "Awaiting Finance approval — we’ll email when paid."}
            </p>
            {refundRows.length > 0 ? (
              <ul className="mt-4 space-y-3">
                {refundRows.map((r) => {
                  const b = r.breakup;
                  const amt = r.refundAmountPaise ?? b?.totalPaise ?? null;
                  return (
                    <li
                      key={r.id}
                      className="border border-cream-dark bg-cream/30 px-3 py-3 text-sm"
                    >
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <p className="text-xs font-semibold uppercase tracking-[0.08em]">
                          {b?.packLabel || r.ticketNumber}
                        </p>
                        <p className="text-[11px] uppercase tracking-wider text-muted">
                          {r.status.replace(/_/g, " ")}
                        </p>
                      </div>
                      {b ? (
                        <dl className="mt-2 space-y-1 text-[13px] tabular-nums text-ink/80">
                          <div className="flex justify-between gap-4">
                            <dt>Items</dt>
                            <dd>
                              {formatINR((b.merchandiseGrossPaise ?? 0) / 100)}
                            </dd>
                          </div>
                          {(b.discountSharePaise ?? 0) > 0 ? (
                            <div className="flex justify-between gap-4">
                              <dt>
                                Coupon
                                {b.couponCode ? ` (${b.couponCode})` : ""}
                              </dt>
                              <dd>
                                −
                                {formatINR((b.discountSharePaise ?? 0) / 100)}
                              </dd>
                            </div>
                          ) : null}
                          {(b.shippingPaise ?? 0) > 0 ? (
                            <div className="flex justify-between gap-4">
                              <dt>Delivery for this pack</dt>
                              <dd>
                                {formatINR((b.shippingPaise ?? 0) / 100)}
                              </dd>
                            </div>
                          ) : null}
                          <div className="flex justify-between gap-4 border-t border-line/60 pt-1.5 font-medium text-ink">
                            <dt>Refund</dt>
                            <dd>
                              {formatINR(
                                (amt ?? b.totalPaise ?? 0) / 100,
                              )}
                            </dd>
                          </div>
                        </dl>
                      ) : amt != null ? (
                        <p className="mt-2 tabular-nums">
                          {formatINR(amt / 100)}
                        </p>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            ) : order.refundAmountPaise != null ? (
              <p className="mt-3 font-serif text-lg text-terracotta">
                {formatINR(order.refundAmountPaise / 100)}
              </p>
            ) : null}
          </section>
        ) : null}

        {packs.length > 0 ? (
          <OrderDeliveryPacks
            packs={packs}
            estimatedDeliveryDays={order.estimatedDeliveryDays}
            showTrackLinks
            showPackTimelines
          />
        ) : null}

        {!awaitingPay ? (
          <WhatHappensNextSection order={order} packs={packs} />
        ) : null}

        {/* Order-level payment/refund timeline — per-pack steps live on each pack above. */}
        {showOrderTimelineSection ? (
        <section className="border border-line bg-white">
          <div className="border-b border-cream-dark px-4 py-3.5 sm:px-5 sm:py-4">
            <h2 className="font-serif text-xl">Order updates</h2>
            <p className="mt-1 text-xs text-muted">
              {multiPack
                ? "Payment and refund updates for the whole order."
                : hasTracking && scans.length > 0
                  ? `${TRACK_COPY.latestCourierUpdate} — use Track shipment above for full details.`
                  : orderOnlyTimeline.length === 0
                    ? "Updates appear here as your order progresses."
                    : "How your order is progressing."}
            </p>
          </div>
          {!multiPack && hasTracking && scans.length > 0 ? (
            <div className="border-b border-cream-dark px-4 py-4 sm:px-5">
              <p className="text-sm text-ink/80">
                {friendlyCourierStatus(latestScan!.status)}
                {latestScan!.location ? ` · ${latestScan!.location}` : ""}
              </p>
              <p className="mt-1 text-xs text-muted">
                {formatTrackWhen(new Date(latestScan!.at))}
              </p>
              {trackingNo ? (
                <a
                  href={order.trackingUrl || courierTrackUrl(trackingNo)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-3 inline-block text-sm text-terracotta underline-offset-2 hover:underline"
                >
                  {TRACK_COPY.trackShipment}
                </a>
              ) : null}
            </div>
          ) : null}
          {orderOnlyTimeline.length === 0 &&
          !(!multiPack && hasTracking && scans.length > 0) ? (
            <p className="px-4 py-5 text-sm text-muted sm:px-5 sm:py-6">
              No updates yet.
            </p>
          ) : orderOnlyTimeline.length > 0 ? (
            <ol className="relative px-4 py-4 sm:px-5 sm:py-5">
              {orderOnlyTimeline.map((event, i) => (
                <li
                  key={event.id}
                  className="relative flex gap-4 pb-6 last:pb-0"
                >
                  {i < orderOnlyTimeline.length - 1 && (
                    <span
                      className={`absolute left-[0.55rem] top-4 h-[calc(100%-0.5rem)] w-px ${
                        event.done ? "bg-terracotta/50" : "bg-cream-dark"
                      }`}
                      aria-hidden
                    />
                  )}
                  <span
                    className={`relative z-[1] mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${
                      event.current
                        ? "bg-terracotta ring-4 ring-terracotta/20"
                        : event.done
                          ? "bg-terracotta"
                          : "bg-cream-dark"
                    }`}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <p
                        className={`font-medium ${
                          event.done ? "text-ink" : "text-muted"
                        }`}
                      >
                        {event.title}
                      </p>
                      <time
                        className="text-[11px] tabular-nums text-muted"
                        dateTime={event.at.toISOString()}
                      >
                        {event.done || event.current
                          ? formatTrackWhen(event.at)
                          : "Pending"}
                      </time>
                    </div>
                    <p
                      className={`mt-0.5 text-sm ${
                        event.done ? "text-ink/70" : "text-muted"
                      }`}
                    >
                      {event.detail}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          ) : null}
        </section>
        ) : null}

        <section className="border border-line bg-white">
          <div className="border-b border-cream-dark px-4 py-3.5 sm:px-5 sm:py-4">
            <h2 className="font-serif text-xl">Items</h2>
          </div>
          <ul className="divide-y divide-cream-dark">
            {order.items.map((item, i) => (
              <li
                key={i}
                className="flex gap-3 px-4 py-3.5 sm:gap-4 sm:px-5 sm:py-4"
              >
                <div className="relative h-24 w-[4.5rem] shrink-0 overflow-hidden bg-cream-muted sm:h-28 sm:w-20">
                  {item.imageUrl ? (
                    <Image
                      src={item.imageUrl}
                      alt={item.productName}
                      fill
                      className="object-cover"
                      sizes="80px"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center text-[10px] text-muted">
                      No image
                    </div>
                  )}
                </div>
                <div className="flex min-w-0 flex-1 flex-col">
                  {item.productId ? (
                    <Link
                      href={`/product/${item.productId}`}
                      className="font-serif text-lg leading-snug transition hover:text-terracotta"
                    >
                      {item.productName}
                    </Link>
                  ) : (
                    <p className="font-serif text-lg leading-snug">
                      {item.productName}
                    </p>
                  )}
                  <p className="mt-1 text-xs text-muted">
                    Size {item.size} · Qty {item.quantity}
                  </p>
                  <p className="mt-auto pt-2 text-sm tabular-nums text-terracotta">
                    {formatINR((item.unitPaise * item.quantity) / 100)}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <OrderPriceDetails
          order={{
            status: order.status,
            totalPaise: order.totalPaise,
            subtotalPaise: order.subtotalPaise,
            shippingPaise: order.shippingPaise,
            shippingListPaise: order.shippingListPaise,
            shippingDiscountPaise: order.shippingDiscountPaise,
            discountPaise: order.discountPaise,
            couponCode: order.couponCode,
            packCount: packs.length,
            items: order.items,
          }}
        />

        <section className="border border-line bg-white px-4 py-4 sm:px-5 sm:py-5">
          <h2 className="font-serif text-xl">Delivery address</h2>
          <p className="mt-3 text-sm leading-relaxed text-ink/80">
            {order.shippingName}
            <br />
            {order.shippingLine1}
            {order.shippingLine2 ? (
              <>
                <br />
                {order.shippingLine2}
              </>
            ) : null}
            <br />
            {order.shippingCity}, {order.shippingState} {order.shippingPincode}
            <br />
            {order.phone || order.email}
          </p>
        </section>

        <OrderActionsPanel
          order={order}
          onAction={() => {
            void fetchMyOrder(id).then(setOrder).catch(() => {});
          }}
        />
      </div>
    </div>
  );
}
