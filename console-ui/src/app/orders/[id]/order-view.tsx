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
  OrderDetailSkeleton,
} from "@/components/ui-kit";
import { useToast } from "@/components/toast";
import { consoleApi, type ApiOrder } from "@/lib/api";
import {
  OrderStatus,
  STATUS_LABEL,
  formatINR,
  formatDate,
} from "@/lib/mock-data";
import { OrderFulfillmentPacksPanel } from "@/components/order-fulfillment-packs";
import { delhiveryPublicTrackUrl } from "@/lib/delhivery-track";

const ACTIONABLE = new Set<OrderStatus>([
  "PAID",
  "CONFIRMED",
  "PACKED",
  "PARTIALLY_SHIPPED",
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
        <OrderDetailSkeleton />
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
  const packs = order.packs ?? [];
  const multiPack = packs.length > 1;
  const couponDiscount = order.discountPaise ?? 0;
  const shipping = order.shippingPaise ?? 0;
  const listShip = order.shippingListPaise ?? shipping;
  const showDeliverySaving = shipping === 0 && listShip > 0;
  const subtotal = order.subtotalPaise ?? 0;
  const mrpTotal = order.items.reduce((sum, line) => {
    const unit = line.unitPaise;
    const mrp = Math.max(line.compareAtPaise ?? unit, unit);
    return sum + mrp * line.quantity;
  }, 0);
  const productDiscount = Math.max(0, mrpTotal - subtotal);
  // Match storefront bag: hide MRP / product discount when there is no markdown
  const showMrp = productDiscount > 0;
  const totalSavings =
    productDiscount +
    couponDiscount +
    (showDeliverySaving ? listShip : 0);

  return (
    <RequireRole roles={["OWNER", "ADMIN", "OPS", "VIEWER"]}>
      <PageHeader
        eyebrow="Operations"
        title={order.orderNumber}
        description={`Placed ${formatDate(order.createdAt)} · view only${
          multiPack ? ` · ${packs.length} packs` : ""
        }`}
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
        {multiPack ? <SoftBadge>{packs.length} packs</SoftBadge> : null}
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
        {packs.filter(
          (p) => p.status === "EXCEPTION" || p.status === "CANCELLED",
        ).length > 0 ? (
          <SoftBadge tone="danger">
            {packs.filter(
              (p) => p.status === "EXCEPTION" || p.status === "CANCELLED",
            ).length}{" "}
            pack failed
          </SoftBadge>
        ) : null}
        {!multiPack && order.fulfillmentWarehouse ? (
          <SoftBadge>
            WH {order.fulfillmentWarehouse.code}
          </SoftBadge>
        ) : !multiPack ? (
          <SoftBadge tone="terracotta">No warehouse</SoftBadge>
        ) : null}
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
          {packs.length > 0 ? (
            <Panel>
              <OrderFulfillmentPacksPanel
                packs={packs}
                estimatedDeliveryDays={order.estimatedDeliveryDays}
              />
            </Panel>
          ) : null}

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
            <div className="mt-3 space-y-1.5 border-t border-line pt-3 text-xs">
              <p className="text-[10px] font-medium uppercase tracking-wide text-muted">
                Price details
              </p>
              {totalSavings > 0 ? (
                <p className="rounded-md border border-sage/25 bg-sage/5 px-2.5 py-1.5 text-[11px] font-medium text-sage">
                  Customer saves {formatINR(totalSavings / 100)} on this order
                </p>
              ) : null}
              {showMrp ? (
                <div className="flex justify-between text-muted">
                  <span>Total MRP</span>
                  <span className="tabular-nums line-through">
                    {formatINR(mrpTotal / 100)}
                  </span>
                </div>
              ) : null}
              {productDiscount > 0 ? (
                <div className="flex justify-between text-muted">
                  <span>Product discount</span>
                  <span className="tabular-nums text-sage">
                    −{formatINR(productDiscount / 100)}
                  </span>
                </div>
              ) : null}
              <div className="flex justify-between text-muted">
                <span>{showMrp ? "Bag total" : "Subtotal"}</span>
                <span className="tabular-nums">
                  {formatINR(subtotal / 100)}
                </span>
              </div>
              <div className="flex justify-between text-muted">
                <span>
                  Coupon discount
                  {order.couponCode && couponDiscount > 0 ? (
                    <span className="mt-0.5 block text-[10px] uppercase tracking-wide text-sage">
                      {order.couponCode}
                    </span>
                  ) : null}
                </span>
                <span
                  className={`tabular-nums ${
                    couponDiscount > 0 ? "text-sage" : ""
                  }`}
                >
                  {couponDiscount > 0
                    ? `−${formatINR(couponDiscount / 100)}`
                    : "—"}
                </span>
              </div>
              <div className="flex justify-between text-muted">
                <span>
                  Delivery
                  {multiPack ? (
                    <span className="mt-0.5 block text-[10px]">
                      Across {packs.length} packs
                    </span>
                  ) : null}
                  {showDeliverySaving ? (
                    <span className="mt-0.5 block text-[10px] line-through">
                      {formatINR(listShip / 100)}
                    </span>
                  ) : null}
                </span>
                <span
                  className={`tabular-nums ${
                    shipping === 0 ? "font-medium text-sage" : ""
                  }`}
                >
                  {shipping === 0 ? "FREE" : formatINR(shipping / 100)}
                </span>
              </div>
              {showDeliverySaving ? (
                <div className="flex justify-between text-muted">
                  <span>Delivery saving</span>
                  <span className="tabular-nums text-sage">
                    −{formatINR(listShip / 100)}
                  </span>
                </div>
              ) : null}
              <div className="flex justify-between border-t border-line pt-2 font-medium">
                <span>Amount paid</span>
                <span className="tabular-nums">
                  {formatINR(order.totalPaise / 100)}
                </span>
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
              {multiPack
                ? "Pack-level warehouses and AWBs are listed on the left. Waybills are created in Pick & Pack."
                : "Packing, waybills, and shipping happen in Pick & Pack."}
            </p>
            <dl className="mt-3 space-y-2 text-sm">
              {!multiPack ? (
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">Warehouse</dt>
                  <dd>
                    {order.fulfillmentWarehouse
                      ? `${order.fulfillmentWarehouse.code} · ${order.fulfillmentWarehouse.city}`
                      : "Unassigned"}
                  </dd>
                </div>
              ) : (
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">Packs</dt>
                  <dd>{packs.length}</dd>
                </div>
              )}
              <div className="flex justify-between gap-3">
                <dt className="text-muted">ETA (days)</dt>
                <dd>{order.estimatedDeliveryDays ?? "—"}</dd>
              </div>
              {!multiPack ? (
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">Courier / AWB</dt>
                  <dd className="text-right">
                    {order.trackingNumber ? (
                      <span className="inline-flex flex-col items-end gap-0.5">
                        <span>
                          {order.courier || "Courier"} · {order.trackingNumber}
                        </span>
                        <a
                          href={delhiveryPublicTrackUrl(order.trackingNumber)}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[11px] text-terracotta underline-offset-2 hover:underline"
                        >
                          Track
                        </a>
                      </span>
                    ) : (
                      "—"
                    )}
                  </dd>
                </div>
              ) : null}
              {order.shipment?.status ? (
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">Shipment</dt>
                  <dd>{order.shipment.status}</dd>
                </div>
              ) : null}
              {order.shipment?.pickupExternalId ? (
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">Pickup id</dt>
                  <dd>{order.shipment.pickupExternalId}</dd>
                </div>
              ) : null}
              {order.paidAt ? (
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">Paid at</dt>
                  <dd>{formatDate(order.paidAt)}</dd>
                </div>
              ) : null}
              {order.refundStatus && order.refundStatus !== "NONE" ? (
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">Refund</dt>
                  <dd className="text-right">
                    {order.refundStatus}
                    {order.refundAmountPaise
                      ? ` · ${formatINR(order.refundAmountPaise / 100)}`
                      : ""}
                  </dd>
                </div>
              ) : null}
            </dl>
            {(order.scans?.length || order.shipment?.scans?.length) ? (
              <div className="mt-4 border-t border-line pt-3">
                <p className="text-[11px] font-medium uppercase tracking-wide text-muted">
                  Courier scans
                </p>
                <ul className="mt-2 max-h-48 space-y-1 overflow-y-auto text-xs">
                  {(order.scans || order.shipment?.scans || []).map((s, i) => (
                    <li key={`${s.at}-${i}`}>
                      <span className="font-medium">{s.status}</span>
                      {s.location ? ` · ${s.location}` : ""}
                      {s.instructions ? (
                        <span className="text-muted"> — {s.instructions}</span>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {(order.warehouseReassignments?.length ?? 0) > 0 ? (
              <div className="mt-4 border-t border-line pt-3">
                <p className="text-[11px] font-medium uppercase tracking-wide text-muted">
                  Warehouse history
                </p>
                <ul className="mt-2 space-y-1 text-xs text-muted">
                  {order.warehouseReassignments!.map((r) => (
                    <li key={r.id}>
                      {r.fromWarehouse?.code || "—"} → {r.toWarehouse.code}:{" "}
                      {r.reason}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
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
