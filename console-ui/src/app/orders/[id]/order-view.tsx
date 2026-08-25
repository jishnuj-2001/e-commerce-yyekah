"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Thumb } from "@/components/thumb";
import { RequireRole } from "@/components/require-role";
import {
  Button,
  PageHeader,
  Panel,
  SoftBadge,
  StatusBadge,
  FormSkeleton,
} from "@/components/ui-kit";
import { useToast } from "@/components/toast";
import { consoleApi, type ApiOrder } from "@/lib/api";
import {
  OrderStatus,
  STATUS_LABEL,
  formatINR,
  formatDate,
} from "@/lib/mock-data";

const ACTIONABLE = new Set<OrderStatus>([
  "PAID",
  "CONFIRMED",
  "PACKED",
]);

export default function OrderView() {
  const pathname = usePathname();
  const id = pathname.split("/").filter(Boolean).pop() || "";
  const toast = useToast();
  const [order, setOrder] = useState<ApiOrder | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    consoleApi
      .getOrder(id)
      .then((o) => {
        if (!cancelled) setOrder(o);
      })
      .catch((e) => {
        if (!cancelled) toast.error((e as Error).message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  if (loading) {
    return (
      <RequireRole roles={["OWNER", "ADMIN", "OPS", "VIEWER"]}>
        <FormSkeleton rows={8} />
      </RequireRole>
    );
  }

  if (!order) {
    return (
      <RequireRole roles={["OWNER", "ADMIN", "OPS", "VIEWER"]}>
        <p className="text-sm text-muted">Order not found.</p>
        <Link href="/orders" className="mt-2 inline-block text-xs text-terracotta">
          ← Back to orders
        </Link>
      </RequireRole>
    );
  }

  const status = order.status as OrderStatus;
  const canOpenDesk = ACTIONABLE.has(status);

  return (
    <RequireRole roles={["OWNER", "ADMIN", "OPS", "VIEWER"]}>
      <PageHeader
        eyebrow="Operations"
        title={order.orderNumber}
        description={`Placed ${formatDate(order.createdAt)} · view only`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {canOpenDesk ? (
              <Link href={`/pick-pack`}>
                <Button size="sm">Open in Pick & Pack</Button>
              </Link>
            ) : null}
            <p className="text-2xl font-semibold tabular-nums tracking-tight">
              {formatINR(order.totalPaise / 100)}
            </p>
          </div>
        }
      />

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <StatusBadge
          status={order.status}
          label={STATUS_LABEL[status] || order.status}
        />
        <SoftBadge>{order.paymentLabel || "Prepaid"}</SoftBadge>
        {order.couponCode ? (
          <SoftBadge>Coupon {order.couponCode}</SoftBadge>
        ) : null}
        {order.refundStatus && order.refundStatus !== "NONE" ? (
          <SoftBadge tone="terracotta">
            Refund {order.refundStatus}
            {order.refundAmountPaise
              ? ` · ${formatINR(order.refundAmountPaise / 100)}`
              : ""}
          </SoftBadge>
        ) : null}
        {order.fulfillmentWarehouse ? (
          <SoftBadge>
            WH {order.fulfillmentWarehouse.code}
          </SoftBadge>
        ) : (
          <SoftBadge tone="terracotta">No warehouse</SoftBadge>
        )}
        {order.invoiceUrl ? (
          <a
            href={order.invoiceUrl}
            target="_blank"
            rel="noreferrer"
            className="text-xs font-medium text-terracotta underline-offset-2 hover:underline"
          >
            Tax invoice
          </a>
        ) : null}
      </div>

      {order.timeline?.length > 0 && (
        <Panel className="mb-4">
          <h2 className="text-sm font-semibold">Timeline</h2>
          <ol className="relative mt-3">
            {order.timeline.map((event, i) => {
              const isLast = i === order.timeline.length - 1;
              return (
                <li
                  key={`${event.status}-${event.at}-${i}`}
                  className="relative flex gap-3 pb-5 last:pb-0"
                >
                  {i < order.timeline.length - 1 && (
                    <span
                      className="absolute left-[0.45rem] top-3 h-[calc(100%-0.25rem)] w-px bg-line"
                      aria-hidden
                    />
                  )}
                  <span
                    className={`relative z-[1] mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                      isLast
                        ? "bg-terracotta ring-4 ring-terracotta/15"
                        : "bg-terracotta/70"
                    }`}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <p className="text-sm font-medium">{event.label}</p>
                      <time
                        className="text-[11px] tabular-nums text-muted"
                        dateTime={event.at}
                      >
                        {formatDate(event.at)}
                      </time>
                    </div>
                    <p className="mt-0.5 text-xs text-muted">{event.detail}</p>
                  </div>
                </li>
              );
            })}
          </ol>
        </Panel>
      )}

      <div className="console-split">
        <div className="space-y-4">
          <Panel>
            <h2 className="text-sm font-semibold">Line items</h2>
            <table className="console-table mt-2">
              <tbody>
                {order.items.map((item) => (
                  <tr key={item.id}>
                    <td className="w-14">
                      <Thumb
                        src={item.imageUrl}
                        alt=""
                        className="h-14 w-11"
                      />
                    </td>
                    <td>
                      <p className="font-medium">{item.productName}</p>
                      <p className="text-[11px] text-muted">
                        {item.size} · ×{item.quantity}
                        {item.unitPaise
                          ? ` · ${formatINR(item.unitPaise / 100)} each`
                          : ""}
                      </p>
                    </td>
                    <td className="text-right font-medium">
                      {formatINR((item.unitPaise * item.quantity) / 100)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="mt-3 space-y-1 border-t border-line pt-3 text-xs">
              <div className="flex justify-between text-muted">
                <span>Subtotal</span>
                <span>{formatINR(order.subtotalPaise / 100)}</span>
              </div>
              <div className="flex justify-between text-muted">
                <span>Shipping</span>
                <span>{formatINR(order.shippingPaise / 100)}</span>
              </div>
              {order.discountPaise > 0 && (
                <div className="flex justify-between text-muted">
                  <span>Discount</span>
                  <span>−{formatINR(order.discountPaise / 100)}</span>
                </div>
              )}
              <div className="flex justify-between font-medium">
                <span>Total</span>
                <span>{formatINR(order.totalPaise / 100)}</span>
              </div>
            </div>
          </Panel>

          <Panel>
            <h2 className="text-sm font-semibold">Ship to</h2>
            <p className="mt-2 text-sm font-medium">
              {order.shipping.name || "—"}
            </p>
            <p className="text-xs text-muted">
              {order.shipping.line1}
              {order.shipping.line2 ? `, ${order.shipping.line2}` : ""}
            </p>
            <p className="text-xs text-muted">
              {order.shipping.city}, {order.shipping.state}{" "}
              {order.shipping.pincode}
            </p>
            <p className="mt-1.5 text-xs text-muted">
              {order.phone} · {order.email}
            </p>
          </Panel>
        </div>

        <div className="space-y-4">
          <Panel>
            <h2 className="text-sm font-semibold">Fulfillment</h2>
            <p className="mt-2 text-xs text-muted">
              Packing, waybills, and shipping happen in Pick &amp; Pack.
            </p>
            <dl className="mt-3 space-y-2 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Warehouse</dt>
                <dd>
                  {order.fulfillmentWarehouse
                    ? `${order.fulfillmentWarehouse.code} · ${order.fulfillmentWarehouse.city}`
                    : "Unassigned"}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted">ETA (days)</dt>
                <dd>{order.estimatedDeliveryDays ?? "—"}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Courier / AWB</dt>
                <dd className="text-right">
                  {order.trackingNumber
                    ? `${order.courier || "Courier"} · ${order.trackingNumber}`
                    : "—"}
                </dd>
              </div>
              {order.shipment?.status ? (
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">Shipment</dt>
                  <dd>{order.shipment.status}</dd>
                </div>
              ) : null}
            </dl>
            {canOpenDesk ? (
              <Link href="/pick-pack" className="mt-4 inline-block">
                <Button className="w-full" variant="secondary" size="sm">
                  Open in Pick & Pack
                </Button>
              </Link>
            ) : null}
          </Panel>

          {order.notes ? (
            <Panel>
              <h2 className="text-sm font-semibold">Notes</h2>
              <p className="mt-2 whitespace-pre-wrap text-xs text-muted">
                {order.notes}
              </p>
            </Panel>
          ) : null}
        </div>
      </div>
    </RequireRole>
  );
}
