"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuthStore } from "@/store/auth";
import {
  fetchMyOrder,
  fetchOrderSupportTickets,
  type CustomerOrder,
  type OrderTimelineEvent,
  type SupportTicket,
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
import { useMinHold } from "@/lib/await-at-least";
import AuthGate from "@/components/auth-gate";
import OrderActionsPanel from "@/components/order-actions-panel";
import {
  lineQtyLabel,
  workingDayEddLabel,
  type OrderDeliveryPack,
} from "@/components/order-delivery-packs";
import { OrderPriceDetails } from "@/components/order-price-details";
import {
  OrderEyebrow,
  OrderItemRow,
  OrderStatusPill,
  orderSurface,
} from "@/components/order-ui";
import {
  courierTrackUrl,
  customerPackExceptionMessage,
  friendlyCourierStatus,
  TRACK_COPY,
} from "@/lib/shipment-track";
import {
  FulfillmentPipeline,
  PackTimelineList,
  type PackTimelineEvent,
} from "@/components/pack-tracking-ui";
import { toast } from "@/components/toast-host";
import {
  isReturnNotApproved,
  refundStageLabel,
  returnNotApprovedNote,
  ticketKindLabel,
  ticketStatusLabel,
} from "@/lib/support-labels";
import {
  failedMerchandise,
  moneyBackDetail,
  moneyBackKind,
  moneyBackTitle,
  piecesFromBreakup,
  type MoneyBackPiece,
} from "@/lib/money-back";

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
    const careInProgress =
      event.status.startsWith("RETURN_") ||
      event.status.startsWith("RVP_") ||
      event.status.startsWith("REFUND_");
    const closed = isLast ? terminal && !careInProgress : true;
    return {
      id: `${event.status}-${i}`,
      title: event.label,
      detail: event.detail,
      at: new Date(event.at),
      done: !isLast || closed,
      current: isLast && !closed,
    };
  });
}

function packVisual(status?: string): {
  label: string;
  tone: "prep" | "ready" | "ship" | "done" | "fail" | "muted";
} {
  switch (status) {
    case "EXCEPTION":
      return { label: "Couldn't ship", tone: "fail" };
    case "CANCELLED":
      return { label: "Cancelled", tone: "muted" };
    case "DELIVERED":
      return { label: "Delivered", tone: "done" };
    case "SHIPPED":
      return { label: "On the way", tone: "ship" };
    case "PACKED":
    case "LABELLED":
      return { label: "Ready to ship", tone: "ready" };
    case "PLANNED":
    case "PICKING":
    case "PACKING":
      return { label: "Being prepared", tone: "prep" };
    default:
      return { label: "Update pending", tone: "muted" };
  }
}

function toneDot(tone: ReturnType<typeof packVisual>["tone"]) {
  switch (tone) {
    case "fail":
      return "bg-[color:var(--madder)]";
    case "done":
      return "bg-[color:var(--sage)]";
    case "ship":
      return "bg-[color:var(--madder)] sf-pipeline-current";
    case "ready":
      return "bg-[color:var(--brass)]";
    case "prep":
      return "bg-[color:var(--brass)]/55";
    default:
      return "bg-ink/20";
  }
}

function PackCard({
  pack,
  estimatedDeliveryDays,
  single,
}: {
  pack: OrderDeliveryPack;
  estimatedDeliveryDays?: number | null;
  single: boolean;
}) {
  const visual = packVisual(pack.status);
  const failed = pack.status === "EXCEPTION" || pack.status === "CANCELLED";
  const days = pack.estimatedDays ?? estimatedDeliveryDays ?? null;
  const [copied, setCopied] = useState(false);
  const trackingNo = pack.awbCode || pack.shipment?.awbCode || null;
  const scans = pack.shipment?.scans ?? [];
  const latestScan = scans.length ? scans[scans.length - 1] : null;
  const fromApi = pack.timeline ?? [];
  const fulfillment = fromApi.filter(
    (e) => e.kind === "fulfillment" || e.kind === "refund",
  );
  const scanEvents: PackTimelineEvent[] = scans.map((sc) => ({
    kind: "courier",
    label: friendlyCourierStatus(sc.status),
    detail: [sc.location, sc.instructions].filter(Boolean).join(" · "),
    at: sc.at,
  }));
  const courier =
    scanEvents.length > 0
      ? scanEvents
      : fromApi
          .filter((e) => e.kind === "courier")
          .map((e) => ({
            ...e,
            label: friendlyCourierStatus(e.label),
          }));
  const timeline: PackTimelineEvent[] = [...fulfillment, ...courier];

  return (
    <article
      className={`${orderSurface} overflow-hidden ${
        failed ? "border-ink/25" : ""
      }`}
    >
      <div
        className={`border-b border-ink/10 px-4 py-4 sm:px-5 ${
          failed ? "bg-ink/[0.03]" : ""
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <OrderEyebrow>
              {single ? "Shipment" : pack.label || `Pack ${pack.sequence}`}
            </OrderEyebrow>
            <h3 className="mt-1 font-serif text-2xl tracking-tight text-ink">
              {visual.label}
            </h3>
            {latestScan && !failed ? (
              <p className="mt-1.5 text-[13px] leading-relaxed text-ink/60">
                {friendlyCourierStatus(latestScan.status)}
                {latestScan.location ? ` · ${latestScan.location}` : ""}
              </p>
            ) : failed ? (
              <p className="mt-1.5 text-[13px] leading-relaxed text-ink/65">
                {customerPackExceptionMessage(pack.exceptionNote, {
                  shortPick:
                    pack.status !== "EXCEPTION" &&
                    pack.items.some((l) => (l.failedQty ?? 0) > 0),
                })}
              </p>
            ) : days != null && days > 0 ? (
              <p className="mt-1.5 text-[13px] text-ink/50">
                Expected by{" "}
                <span className="font-medium text-ink">
                  {workingDayEddLabel(days)}
                </span>
                {pack.warehouse?.city && !single ? ` · from ${pack.warehouse.city}` : ""}
              </p>
            ) : pack.warehouse?.city && !single ? (
              <p className="mt-1.5 text-[13px] text-ink/50">
                Ships from {pack.warehouse.city}
              </p>
            ) : null}
          </div>
          <span
            className={`mt-1 h-3 w-3 shrink-0 rounded-full ${toneDot(visual.tone)}`}
            aria-hidden
          />
        </div>
        {!failed ? <FulfillmentPipeline status={pack.status || ""} /> : (
          <p className="mt-4 text-[11px] uppercase tracking-[0.14em] text-ink/45">
            {single
              ? "A refund for your order is in progress"
              : "Refund for these items is in progress"}
          </p>
        )}
      </div>

      <ul className="divide-y divide-ink/10 px-4 sm:px-5">
        {pack.items.map((line, i) => (
          <li
            key={line.id || `${line.productName}-${line.size}-${i}`}
            className="flex items-center gap-3 py-3"
          >
            <span className="relative h-14 w-11 shrink-0 overflow-hidden bg-[#f0f0f0] sm:h-16 sm:w-12">
              {line.imageUrl ? (
                <Image
                  src={line.imageUrl}
                  alt=""
                  fill
                  className="object-cover"
                  sizes="48px"
                />
              ) : null}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate font-serif text-[15px] text-ink">
                {line.productName}
              </p>
              <p className="mt-0.5 text-[12px] text-ink/45">
                {line.size} · {lineQtyLabel(line)}
                {typeof line.unitPaise === "number"
                  ? ` · ${formatINR(line.unitPaise / 100)}`
                  : ""}
              </p>
            </div>
          </li>
        ))}
      </ul>

      {trackingNo || typeof pack.shippingPaise === "number" ? (
        <div className="border-t border-ink/10 px-4 py-4 sm:px-5">
          {typeof pack.shippingPaise === "number" ? (
            <p className="text-[12px] tabular-nums text-ink/50">
              Delivery{" "}
              <span className="text-ink">
                {pack.shippingPaise === 0
                  ? "FREE"
                  : formatINR(pack.shippingPaise / 100)}
              </span>
            </p>
          ) : null}
              {trackingNo ? (
            <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-4">
              <div>
                <p className="text-[10px] uppercase tracking-[0.14em] text-ink/40">
                  {TRACK_COPY.trackingNumber}
                </p>
                <p className="mt-0.5 break-all font-mono text-[13px] text-ink">
                  {trackingNo}
                </p>
              </div>
              <button
                type="button"
                className="text-[11px] uppercase tracking-[0.12em] text-ink/45 hover:text-ink"
                aria-label={TRACK_COPY.copyTrackingNumber}
                onClick={() => {
                  void navigator.clipboard.writeText(trackingNo);
                  setCopied(true);
                  window.setTimeout(() => setCopied(false), 1600);
                  toast(TRACK_COPY.trackingCopied, "success");
                }}
              >
                {copied ? "Copied" : "Copy"}
              </button>
              <a
                href={courierTrackUrl(trackingNo)}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[11px] uppercase tracking-[0.12em] text-ink/45 hover:text-ink"
              >
                {TRACK_COPY.openCarrierTracking}
              </a>
            </div>
          ) : !failed ? (
            <p className="mt-2 text-[12px] text-ink/45">
              {TRACK_COPY.trackingPending}
            </p>
          ) : null}
        </div>
      ) : null}

      {!failed && timeline.length > 0 ? (
        <div className="px-4 pb-5 sm:px-5">
          <PackTimelineList
            events={timeline}
            defaultOpen={Boolean(trackingNo) || failed}
            newestFirst
          />
        </div>
      ) : null}
    </article>
  );
}

export default function OrderView() {
  const pathname = usePathname();
  const id = pathname.split("/").filter(Boolean).pop() || "";
  const router = useRouter();
  const { ready, user } = useAuthStore();
  const userId = user?.id;
  const [order, setOrder] = useState<CustomerOrder | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [invoiceBusy, setInvoiceBusy] = useState(false);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);

  useEffect(() => {
    if (!ready) return;
    if (!userId) return;
    fetchMyOrder(id)
      .then(setOrder)
      .catch(() => setError("Order not found"));
    fetchOrderSupportTickets(id)
      .then(setTickets)
      .catch(() => setTickets([]));
  }, [id, ready, userId]);

  const dataReady = Boolean(ready && userId && (order || error));
  const holding = useMinHold(dataReady);

  if (ready && !userId) {
    return (
      <AuthGate
        title="Sign in"
        description="Sign in to view this order, tracking, and your invoice."
        notice="account"
      />
    );
  }

  if (!dataReady || holding) {
    return <OrderDetailSkeleton />;
  }

  if (error || !order) {
    return (
      <div className="py-16 text-center">
        <p className="text-ink">{error || "Not found"}</p>
        <button
          type="button"
          className="cta-link mt-6"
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
  const failedPay = order.status === "FAILED_PAYMENT";
  const paid = Boolean(order.paidAt) || Boolean(order.status && PAID.has(order.status));
  const packs = order.packs ?? [];
  const multiPack = packs.length > 1;
  const refundRows = order.refunds ?? [];
  const failedPieces = failedMerchandise(order);
  const failedPacks = packs.filter(
    (p) => p.status === "EXCEPTION" || p.status === "CANCELLED",
  );
  const shippedPacks = packs.filter(
    (p) => p.status === "SHIPPED" || p.status === "DELIVERED",
  );
  const customerTickets = tickets.filter((t) => t.type !== "REFUND_REQUEST");
  const declinedReturn = customerTickets.find(isReturnNotApproved) ?? null;

  const packDays = packs
    .map((p) => p.estimatedDays)
    .filter((d): d is number => d != null && d > 0);

  let etaLine: string | null = null;
  if (!cancelled && !failedPay) {
    if (multiPack && packDays.length >= 2) {
      const minD = Math.min(...packDays);
      const maxD = Math.max(...packDays);
      etaLine =
        minD === maxD
          ? `Arrives by ${workingDayEddLabel(minD)}`
          : `Arrives ${workingDayEddLabel(minD)} – ${workingDayEddLabel(maxD)}`;
    } else if (order.estimatedDeliveryDays != null) {
      etaLine = `Arrives by ${workingDayEddLabel(order.estimatedDeliveryDays)}`;
    } else if (packDays[0] != null) {
      etaLine = `Arrives by ${workingDayEddLabel(packDays[0])}`;
    } else {
      etaLine = mockEta(order);
    }
  }

  const timeline = mapApiTimeline(order.timeline ?? [], order.status);
  const moneyTimeline = timeline.filter(
    (e) => /order placed|paid|refund|payment/i.test(e.title) || e.id.includes("REFUND"),
  );

  const heroTone = failedPay
    ? "alert"
    : cancelled
      ? "muted"
      : failedPacks.length > 0 && shippedPacks.length > 0
        ? "split"
        : failedPacks.length === packs.length && packs.length > 0
          ? "alert"
          : "ok";

  return (
    <div className="skeleton-swap-in tab-panel min-w-0 overflow-x-clip">
      <Link
        href="/account?tab=orders"
        className="text-[11px] font-medium uppercase tracking-[0.14em] text-ink/45 transition hover:text-ink"
      >
        ← Orders
      </Link>

      <header
        className={`mt-6 border border-ink/10 px-4 py-6 sm:px-6 sm:py-8 ${
          heroTone === "alert"
            ? "bg-ink text-white"
            : heroTone === "split"
              ? "bg-ink/[0.03]"
              : "bg-white"
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p
              className={`text-[10px] font-medium uppercase tracking-[0.16em] ${
                heroTone === "alert" ? "text-white/50" : "text-ink/40"
              }`}
            >
              {order.createdAt
                ? new Date(order.createdAt).toLocaleDateString("en-IN", {
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                  })
                : "Order"}
              {multiPack ? ` · ${packs.length} deliveries` : ""}
            </p>
            <h1
              className={`mt-2 font-serif text-[2rem] leading-none tracking-tight sm:text-[2.5rem] ${
                heroTone === "alert" ? "text-white" : "text-ink"
              }`}
            >
              {copy.label}
            </h1>
            <p
              className={`mt-3 max-w-xl text-[14px] leading-relaxed ${
                heroTone === "alert" ? "text-white/70" : "text-ink/55"
              }`}
            >
              {copy.headline}
            </p>
            <p
              className={`mt-2 break-all font-mono text-[12px] ${
                heroTone === "alert" ? "text-white/45" : "text-ink/40"
              }`}
            >
              {order.orderNumber}
            </p>
          </div>
          <div className="flex flex-col items-start gap-2">
            {heroTone !== "alert" ? (
              <OrderStatusPill
                className="hidden sm:inline-flex"
                label={copy.label}
                tone={cancelled ? "alert" : awaitingPay ? "muted" : "active"}
              />
            ) : null}
            {refundCopy ? (
              <OrderStatusPill
                label={`${refundCopy.label}${
                  order.refundAmountPaise != null
                    ? ` · ${formatINR(order.refundAmountPaise / 100)}`
                    : ""
                }`}
                tone={refundCopy.tone === "done" ? "done" : "muted"}
              />
            ) : null}
          </div>
        </div>

        {!cancelled && !awaitingPay && !failedPay && etaLine ? (
          <p
            className={`mt-5 text-[13px] ${
              heroTone === "alert" ? "text-white/60" : "text-ink/50"
            }`}
          >
            {etaLine}
            {order.paymentLabel ? ` · ${order.paymentLabel}` : ""}
          </p>
        ) : order.paymentLabel ? (
          <p
            className={`mt-5 text-[13px] ${
              heroTone === "alert" ? "text-white/60" : "text-ink/50"
            }`}
          >
            {order.paymentLabel}
          </p>
        ) : null}

        {multiPack ? (
          <ul className="mt-6 grid gap-2 sm:grid-cols-2">
            {packs.map((pack) => {
              const visual = packVisual(pack.status);
              return (
                <li
                  key={pack.id}
                  className={`flex items-center gap-3 px-3 py-2.5 ${
                    heroTone === "alert"
                      ? "bg-white/10"
                      : "border border-ink/10 bg-white"
                  }`}
                >
                  <span
                    className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                      heroTone === "alert" ? "bg-white" : toneDot(visual.tone)
                    }`}
                    aria-hidden
                  />
                  <span
                    className={`min-w-0 text-[13px] ${
                      heroTone === "alert" ? "text-white/90" : "text-ink"
                    }`}
                  >
                    <span className="font-medium">
                      {pack.label || `Shipment ${pack.sequence}`}
                    </span>
                    <span
                      className={
                        heroTone === "alert" ? "text-white/55" : "text-ink/45"
                      }
                    >
                      {" "}
                      · {visual.label}
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
        ) : packs.length === 0 && !cancelled && !awaitingPay && !failedPay ? (
          <FulfillmentPipeline status={order.status} />
        ) : null}

        {paid ? (
          <div className="mt-6">
            <button
              type="button"
              className={
                heroTone === "alert"
                  ? "flex min-h-11 w-full items-center justify-center border border-white/30 px-3 text-[11px] font-medium uppercase tracking-[0.14em] text-white sm:inline-flex sm:w-auto"
                  : "cta-link-muted !min-h-11 !w-full sm:!w-auto"
              }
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
              <BusyContent busy={invoiceBusy} spinnerClassName="h-3.5 w-3.5">
                Download invoice
              </BusyContent>
            </button>
          </div>
        ) : null}
      </header>

      <div className="mt-8 min-w-0 space-y-6 overflow-x-clip">
        <section className={`${orderSurface} px-4 py-5 sm:px-5`}>
          <OrderActionsPanel
            order={order}
            onAction={() => {
              void fetchMyOrder(id).then(setOrder).catch(() => {});
              void fetchOrderSupportTickets(id)
                .then(setTickets)
                .catch(() => {});
            }}
          />
        </section>

        {order.status === "CANCEL_REQUESTED" ? (
          <section className={`${orderSurface} px-4 py-5 sm:px-5`}>
            <OrderEyebrow>Cancellation</OrderEyebrow>
            <h2 className="mt-1 font-serif text-xl text-ink">
              We’re reviewing your cancellation
            </h2>
            <ol className="mt-5 space-y-4">
              {[
                {
                  done: true,
                  title: "Cancel requested",
                  detail: "We have your request.",
                },
                {
                  done: false,
                  title: "We confirm it hasn’t left",
                  detail: "We check the order has not packed yet.",
                },
                {
                  done: false,
                  title: "Refund issued",
                  detail: "Refund to your original payment method after we confirm.",
                },
              ].map((step) => (
                <li key={step.title} className="flex gap-3">
                  <span
                    className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${
                      step.done
                        ? "bg-[color:var(--sage)]"
                        : "border border-ink/25"
                    }`}
                  />
                  <div>
                    <p className={step.done ? "font-medium text-ink" : "text-ink/55"}>
                      {step.title}
                    </p>
                    <p className="mt-0.5 text-[12px] text-ink/45">{step.detail}</p>
                  </div>
                </li>
              ))}
            </ol>
          </section>
        ) : null}

        {declinedReturn ? (
          <section className={`${orderSurface} px-4 py-5 sm:px-5`}>
            <OrderEyebrow>Return</OrderEyebrow>
            <h2 className="mt-1 font-serif text-xl text-ink">
              Return not approved
            </h2>
            <p className="mt-1.5 text-[13px] leading-relaxed text-ink/50">
              {returnNotApprovedNote(declinedReturn)}
            </p>
            <Link
              href={`/account?tab=support&ticket=${encodeURIComponent(declinedReturn.id)}`}
              className="mt-4 inline-flex min-h-11 items-center text-[11px] font-medium uppercase tracking-[0.14em] text-ink underline-offset-4 hover:underline"
            >
              View request →
            </Link>
          </section>
        ) : null}

        {refundRows.length > 0 ||
        (order.refundStatus && order.refundStatus !== "NONE") ? (
          <section className={`${orderSurface} px-4 py-5 sm:px-5`}>
            <OrderEyebrow>Money back</OrderEyebrow>
            {(() => {
              const fromBreakup = piecesFromBreakup(refundRows[0]);
              const sectionPieces: MoneyBackPiece[] =
                fromBreakup.length > 0 ? fromBreakup : failedPieces;
              const sectionKind = moneyBackKind(
                refundRows[0],
                sectionPieces,
                failedPieces,
              );
              const sectionPaid = refundCopy?.tone === "done";
              const allRejected =
                refundRows.length > 0 &&
                refundRows.every(
                  (r) =>
                    r.status === "REJECTED" ||
                    r.status === "CLOSED" ||
                    r.status === "RESOLVED",
                ) &&
                refundRows.some((r) => r.status === "REJECTED");
              return (
                <>
                  <h2 className="mt-1 font-serif text-xl text-ink">
                    {moneyBackTitle(
                      refundRows.length <= 1 ? sectionKind : "refund",
                    )}
                  </h2>
                  <p className="mt-1.5 text-[13px] text-ink/50">
                    {allRejected
                      ? "See the note on each request below."
                      : refundRows.length <= 1
                        ? moneyBackDetail(
                            sectionKind,
                            sectionPieces,
                            sectionPaid,
                          )
                        : sectionPaid
                          ? "Paid to your original payment method."
                          : "Refund in progress — check this page for status."}
                  </p>
                </>
              );
            })()}
            {refundRows.length > 0 ? (
              <ul className="mt-4 space-y-3">
                {refundRows.map((r) => {
                  const b = r.breakup;
                  const amt = r.refundAmountPaise ?? b?.totalPaise ?? null;
                  const pieces =
                    piecesFromBreakup(r).length > 0
                      ? piecesFromBreakup(r)
                      : failedPieces;
                  const kind = moneyBackKind(r, pieces, failedPieces);
                  const paid = ["RESOLVED", "CLOSED"].includes(r.status);
                  return (
                    <li
                      key={r.id}
                      className="border border-ink/10 bg-[#fafafa] px-3 py-3"
                    >
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <p className="text-[11px] font-medium uppercase tracking-[0.12em]">
                          {moneyBackTitle(kind)}
                        </p>
                        <p className="text-[11px] uppercase tracking-wider text-ink/40">
                          {refundStageLabel(r.status)}
                        </p>
                      </div>
                      {refundRows.length > 1 ? (
                        <p className="mt-1 text-[12px] leading-relaxed text-ink/50">
                          {moneyBackDetail(kind, pieces, paid)}
                        </p>
                      ) : null}
                      {pieces.length > 0 ? (
                        <ul className="mt-3 space-y-2">
                          {pieces.map((p, i) => (
                            <li
                              key={`${p.productName}-${p.size}-${i}`}
                              className="flex items-baseline justify-between gap-3 text-[13px]"
                            >
                              <span className="min-w-0 text-ink">
                                {p.productName}
                                {p.size ? (
                                  <span className="text-ink/45">
                                    {" "}
                                    · {p.size}
                                    {p.quantity != null
                                      ? ` · ×${p.quantity}`
                                      : ""}
                                  </span>
                                ) : null}
                              </span>
                            </li>
                          ))}
                        </ul>
                      ) : null}
                      {b ? (
                        <dl className="mt-3 space-y-1 text-[13px] tabular-nums text-ink/80">
                          <div className="flex justify-between gap-4">
                            <dt>Items</dt>
                            <dd>
                              {formatINR((b.merchandiseGrossPaise ?? 0) / 100)}
                            </dd>
                          </div>
                          {(b.discountSharePaise ?? 0) > 0 ? (
                            <div className="flex justify-between gap-4">
                              <dt>
                                Offer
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
                              <dt>Delivery</dt>
                              <dd>
                                {formatINR((b.shippingPaise ?? 0) / 100)}
                              </dd>
                            </div>
                          ) : null}
                          <div className="flex justify-between gap-4 border-t border-ink/10 pt-1.5 font-medium text-ink">
                            <dt>Refund</dt>
                            <dd>
                              {formatINR((amt ?? b.totalPaise ?? 0) / 100)}
                            </dd>
                          </div>
                        </dl>
                      ) : amt != null ? (
                        <p className="mt-2 font-serif text-lg tabular-nums">
                          {formatINR(amt / 100)}
                        </p>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <>
                {failedPieces.length > 0 ? (
                  <ul className="mt-4 space-y-2">
                    {failedPieces.map((p, i) => (
                      <li
                        key={`${p.productName}-${p.size}-${i}`}
                        className="flex items-baseline justify-between gap-3 text-[13px]"
                      >
                        <span className="min-w-0 text-ink">
                          {p.productName}
                          {p.size ? (
                            <span className="text-ink/45">
                              {" "}
                              · {p.size}
                              {p.quantity != null ? ` · ×${p.quantity}` : ""}
                            </span>
                          ) : null}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : null}
                {order.refundAmountPaise != null ? (
                  <p className="mt-3 font-serif text-2xl text-ink">
                    {formatINR(order.refundAmountPaise / 100)}
                  </p>
                ) : null}
              </>
            )}
          </section>
        ) : null}

        {packs.length > 0 ? (
          <div className="space-y-4">
            <div>
              <OrderEyebrow>
                {multiPack ? "Deliveries" : "Your delivery"}
              </OrderEyebrow>
              <h2 className="mt-1 font-serif text-xl tracking-tight text-ink">
                {multiPack
                  ? `${packs.length} shipments · track each one`
                  : "Your shipment"}
              </h2>
            </div>
            {packs.map((pack) => (
              <PackCard
                key={pack.id || String(pack.sequence)}
                pack={pack}
                estimatedDeliveryDays={order.estimatedDeliveryDays}
                single={!multiPack}
              />
            ))}
          </div>
        ) : null}

        {moneyTimeline.length > 0 && multiPack ? (
          <section className={`${orderSurface} px-4 py-5 sm:px-5`}>
            <OrderEyebrow>Order</OrderEyebrow>
            <h2 className="mt-1 font-serif text-xl text-ink">Payment updates</h2>
            <ol className="mt-5 space-y-4">
              {moneyTimeline.map((event) => (
                <li key={event.id} className="flex gap-3">
                  <span
                    className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${
                      event.current
                        ? "bg-ink ring-4 ring-ink/15"
                        : event.done
                          ? "bg-ink"
                          : "bg-ink/15"
                    }`}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <p className="text-[13px] font-medium text-ink">
                        {event.title}
                      </p>
                      <time className="text-[11px] tabular-nums text-ink/40">
                        {event.done || event.current
                          ? formatTrackWhen(event.at)
                          : "Pending"}
                      </time>
                    </div>
                    <p className="mt-0.5 text-[12px] text-ink/50">{event.detail}</p>
                  </div>
                </li>
              ))}
            </ol>
          </section>
        ) : null}

        {packs.length === 0 ? (
          <section className={orderSurface}>
            <div className="border-b border-ink/10 px-4 py-4 sm:px-5">
              <OrderEyebrow>Items</OrderEyebrow>
              <h2 className="mt-1 font-serif text-xl tracking-tight text-ink">
                {order.items.length}{" "}
                {order.items.length === 1 ? "piece" : "pieces"}
              </h2>
            </div>
            <ul className="divide-y divide-ink/10 px-4 sm:px-5">
              {order.items.map((item, i) => (
                <OrderItemRow
                  key={i}
                  item={{
                    ...item,
                    productId: item.productId,
                  }}
                />
              ))}
            </ul>
          </section>
        ) : null}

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

        <section className={`${orderSurface} px-4 py-5 sm:px-5`}>
          <OrderEyebrow>Ship to</OrderEyebrow>
          <h2 className="mt-1 font-serif text-xl text-ink">Delivery address</h2>
          <p className="mt-3 text-[14px] leading-relaxed text-ink/75">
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

        {customerTickets.length > 0 ? (
          <section className={`${orderSurface} px-4 py-5 sm:px-5`}>
            <OrderEyebrow>Requests</OrderEyebrow>
            <h2 className="mt-1 font-serif text-xl text-ink">
              {customerTickets.length === 1 ? "Your request" : "Your requests"}
            </h2>
            <p className="mt-1.5 text-[13px] leading-relaxed text-ink/50">
              We email updates to your verified address.
            </p>
            <ul className="mt-4 divide-y divide-ink/10">
              {customerTickets.map((t) => (
                <li
                  key={t.id}
                  className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <p className="font-serif text-[16px] text-ink">
                      {isReturnNotApproved(t)
                        ? "Return not approved"
                        : ticketKindLabel(t)}
                    </p>
                    <p className="mt-0.5 text-[11px] uppercase tracking-[0.12em] text-ink/40">
                      {t.ticketNumber} · {ticketStatusLabel(t.status)}
                    </p>
                  </div>
                  <Link
                    href={`/account?tab=support&ticket=${encodeURIComponent(t.id)}`}
                    className="shrink-0 text-[11px] font-medium uppercase tracking-[0.14em] text-ink underline-offset-4 hover:underline"
                  >
                    View →
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </div>
  );
}
