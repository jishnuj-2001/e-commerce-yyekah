"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuthStore } from "@/store/auth";
import { useUiStore } from "@/store/ui";
import { fetchMyOrder, type CustomerOrder, type OrderTimelineEvent } from "@/lib/customer-api";
import { downloadOrderInvoice } from "@/lib/checkout-api";
import { BusyContent } from "@/components/loader";
import { formatINR } from "@/lib/format";
import {
  formatTrackWhen,
  getRefundCopy,
  getStatusCopy,
  isTerminalStatus,
  mockEta,
  statusIndex,
  type TrackingEvent,
} from "@/lib/mock-tracking";
import { OrderDetailSkeleton } from "@/components/skeletons";
import OrderActionsPanel from "@/components/order-actions-panel";
import { toast } from "@/components/toast-host";

const PIPELINE = [
  { key: "PAID", label: "Paid" },
  { key: "CONFIRMED", label: "Confirmed" },
  { key: "PACKED", label: "Packed" },
  { key: "SHIPPED", label: "Shipped" },
  { key: "DELIVERED", label: "Delivered" },
] as const;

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

  if (!ready) {
    return <OrderDetailSkeleton />;
  }

  if (!isLoggedIn()) {
    return <OrderDetailSkeleton />;
  }

  if (!order && !error) {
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

  const copy = getStatusCopy(order.status);
  const refundCopy = getRefundCopy(order.refundStatus);
  const idx = statusIndex(order.status);
  const pipelineIdx = Math.max(0, idx - 1); // PAID=0 in pipeline
  const cancelled = isTerminalStatus(order.status);
  const awaitingPay = order.status === "PENDING_PAYMENT";
  const hasShipMeta = Boolean(order.trackingNumber || order.courier);
  const courier = order.courier || null;
  const awb = order.trackingNumber || null;
  const eta = mockEta(order);
  const timeline = mapApiTimeline(order.timeline ?? [], order.status);
  const currentEvent = timeline.find((e) => e.current) || timeline[timeline.length - 1];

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
          </span>
        ) : null}
        </div>
      </header>

      <div className="stagger-children mt-8 space-y-6">
        {/* Current status */}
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
          <p className="mt-2 text-sm text-ink/75">{copy.headline}</p>
          <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm">
            {!cancelled ? (
              <p>
                <span className="text-muted">ETA · </span>
                {eta}
              </p>
            ) : null}
            {order.paymentLabel ? (
              <p>
                <span className="text-muted">Payment · </span>
                {order.paymentLabel}
              </p>
            ) : null}
            {!cancelled && hasShipMeta ? (
              <>
                <p>
                  <span className="text-muted">Courier · </span>
                  {courier || "—"}
                </p>
                <p>
                  <span className="text-muted">AWB · </span>
                  <span className="font-mono text-xs">{awb || "—"}</span>
                </p>
              </>
            ) : !cancelled && !awaitingPay ? (
              <p className="text-muted">
                Tracking appears once we hand your parcel to the courier.
              </p>
            ) : null}
          </div>

          {!cancelled && !awaitingPay ? (
            <div className="mt-4">
              <button
                type="button"
                className="btn-outline !min-h-9 !px-4 !py-2 text-[11px]"
                disabled={invoiceBusy}
                onClick={async () => {
                  if (!order) return;
                  setInvoiceBusy(true);
                  try {
                    await downloadOrderInvoice(order.orderNumber, {
                      authed: true,
                    });
                  } catch {
                    toast("Invoice not available yet", "error");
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
          ) : null}

          {/* Pipeline — only for active fulfilment */}
          {!cancelled && !awaitingPay ? (
            <div className="-mx-4 mt-6 overflow-x-auto px-4 sm:mx-0 sm:overflow-visible sm:px-0">
              <ol className="grid min-w-[min(100%,320px)] grid-cols-5 gap-1 sm:min-w-0">
                {PIPELINE.map((step, i) => {
                const done = i <= pipelineIdx;
                const active = i === pipelineIdx;
                return (
                  <li key={step.key} className="min-w-0 text-center">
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
                      {step.label}
                    </p>
                  </li>
                );
              })}
              </ol>
            </div>
          ) : null}
        </section>

        {/* Tracking timeline */}
        <section className="border border-line bg-white">
          <div className="border-b border-cream-dark px-4 py-3.5 sm:px-5 sm:py-4">
            <h2 className="font-serif text-xl">Tracking timeline</h2>
            <p className="mt-1 text-xs text-muted">
              {timeline.length === 0
                ? "Tracking updates will appear here as your order progresses."
                : hasShipMeta
                  ? "Updates as your order moves through fulfilment."
                  : "Preparing for dispatch — courier details appear after shipping."}
            </p>
          </div>
          {timeline.length === 0 ? (
            <p className="px-4 py-5 text-sm text-muted sm:px-5 sm:py-6">
              No tracking events yet.
            </p>
          ) : (
          <ol className="relative px-4 py-4 sm:px-5 sm:py-5">
            {timeline.map((event, i) => (
              <li key={event.id} className="relative flex gap-4 pb-6 last:pb-0">
                {i < timeline.length - 1 && (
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
                      {event.current ? (
                        <span className="ml-2 text-[10px] uppercase tracking-widest text-terracotta">
                          Now
                        </span>
                      ) : null}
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
          )}
        </section>

        {/* Items */}
        <section className="border border-line bg-white">
          <div className="border-b border-cream-dark px-4 py-3.5 sm:px-5 sm:py-4">
            <h2 className="font-serif text-xl">Items</h2>
          </div>
          <ul className="divide-y divide-cream-dark">
            {order.items.map((item, i) => (
              <li key={i} className="flex gap-3 px-4 py-3.5 sm:gap-4 sm:px-5 sm:py-4">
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
          <dl className="space-y-2 border-t border-cream-dark px-4 py-3.5 text-sm sm:px-5 sm:py-4">
            <div className="flex justify-between gap-4">
              <dt className="text-muted">Subtotal</dt>
              <dd>{formatINR(order.subtotalPaise / 100)}</dd>
            </div>
            {order.discountPaise > 0 && (
              <div className="flex justify-between gap-4">
                <dt className="text-muted">Discount</dt>
                <dd className="text-terracotta">
                  −{formatINR(order.discountPaise / 100)}
                </dd>
              </div>
            )}
            <div className="flex justify-between gap-4">
              <dt className="text-muted">Delivery</dt>
              <dd
                className={order.shippingPaise === 0 ? "text-sage" : undefined}
              >
                {order.shippingPaise === 0
                  ? "FREE"
                  : formatINR(order.shippingPaise / 100)}
              </dd>
            </div>
            <div className="flex justify-between gap-4 border-t border-cream-dark pt-3 font-serif text-xl">
              <dt>Total</dt>
              <dd className="text-terracotta">
                {formatINR(order.totalPaise / 100)}
              </dd>
            </div>
          </dl>
        </section>

        <section className="border border-line bg-white px-4 py-4 sm:px-5 sm:py-5">
          <p className="text-[10px] uppercase tracking-widest text-muted">
            Delivery address
          </p>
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
