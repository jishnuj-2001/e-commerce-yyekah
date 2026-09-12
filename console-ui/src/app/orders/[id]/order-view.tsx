"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Thumb } from "@/components/thumb";
import { RequireRole } from "@/components/require-role";
import { useConfirm } from "@/components/confirm-dialog";
import { useAuth } from "@/components/auth-provider";
import {
  Button,
  EmptyState,
  Panel,
  PanelHeader,
  SoftBadge,
  StatusBadge,
} from "@/components/ui-kit";
import { CircleLoader, SectionLoader } from "@/components/loader";
import { useToast } from "@/components/toast";
import { consoleApi, type ApiOrder, type SupportTicketAdmin } from "@/lib/api";
import { canPermission } from "@/lib/auth";
import { pickPackDeskHref } from "@/lib/orders-desk";
import {
  OrderStatus,
  STATUS_LABEL,
  packStatusLabel,
  formatMoney,
  formatDate,
} from "@/lib/mock-data";
import { OrderFulfillmentPacksPanel } from "@/components/order-fulfillment-packs";
import { ROUTES, shippingHref } from "@/lib/routes";
import { gmailComposeUrl } from "@/lib/gmail";

function money(paise: number, currency?: string | null) {
  return formatMoney(paise / 100, currency || "INR");
}

function supportQueueForTicket(t: SupportTicketAdmin): string {
  if (t.category === "CANCEL_ORDER") return "cancels";
  if (t.type === "RETURN") return "returns";
  if (t.type === "REFUND_REQUEST") return "refunds";
  return "other";
}

function ticketKindLabel(t: SupportTicketAdmin) {
  if (t.category === "CANCEL_ORDER") return "Cancel";
  if (t.type === "RETURN") return "Return";
  if (t.type === "REFUND_REQUEST") return "Refund";
  return "Support";
}

function ticketStatusLabel(status: string) {
  switch (status) {
    case "OPEN":
    case "IN_PROGRESS":
      return "Open";
    case "AWAITING_SHIPMENT":
      return "Awaiting pickup";
    case "RECEIVED":
      return "Received";
    case "RESOLVED":
      return "Resolved";
    case "CLOSED":
      return "Closed";
    case "REJECTED":
      return "Rejected";
    default:
      return status.replace(/_/g, " ");
  }
}

const ACTIONABLE = new Set<OrderStatus>([
  "PAID",
  "CONFIRMED",
  "PACKED",
  "PARTIALLY_SHIPPED",
]);

const CANCELLABLE = new Set<OrderStatus>([
  "PENDING_PAYMENT",
  "PAID",
  "CONFIRMED",
]);

export default function OrderView() {
  const pathname = usePathname();
  const id = pathname.split("/").filter(Boolean).pop() || "";
  const toast = useToast();
  const confirm = useConfirm();
  const { user } = useAuth();
  const canWrite = canPermission(user, "orders.write");
  const [order, setOrder] = useState<ApiOrder | null>(null);
  const [loading, setLoading] = useState(true);
  const [invoiceBusy, setInvoiceBusy] = useState<
    "pdf" | "a4" | "thermal" | "label-a4" | "label-4x6" | null
  >(null);
  const [slipBusy, setSlipBusy] = useState(false);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [cancelBusy, setCancelBusy] = useState(false);
  const [markPaidBusy, setMarkPaidBusy] = useState(false);
  const [payLinkBusy, setPayLinkBusy] = useState(false);
  const [printOpen, setPrintOpen] = useState(false);
  const [notesDraft, setNotesDraft] = useState("");
  const [notesBusy, setNotesBusy] = useState(false);
  const [careTickets, setCareTickets] = useState<SupportTicketAdmin[]>([]);
  const [careLoading, setCareLoading] = useState(false);
  const [careBusyKey, setCareBusyKey] = useState<string | null>(null);
  const printRef = useRef<HTMLDivElement>(null);

  async function reload() {
    const o = await consoleApi.getOrder(id);
    setOrder(o);
    setNotesDraft(o.notes || "");
    return o;
  }

  async function loadCare(orderNumber: string) {
    setCareLoading(true);
    try {
      const res = await consoleApi.listSupportTickets({
        q: orderNumber,
        pageSize: 50,
      });
      setCareTickets(
        res.items.filter((t) => t.order.orderNumber === orderNumber),
      );
    } catch {
      setCareTickets([]);
    } finally {
      setCareLoading(false);
    }
  }

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    consoleApi
      .getOrder(id)
      .then((o) => {
        if (!cancelled) {
          setOrder(o);
          setNotesDraft(o.notes || "");
          void loadCare(o.orderNumber);
        }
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

  useEffect(() => {
    if (!printOpen) return;
    function onDoc(e: MouseEvent) {
      if (printRef.current && !printRef.current.contains(e.target as Node)) {
        setPrintOpen(false);
      }
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [printOpen]);

  if (loading) {
    return (
      <RequireRole permission="orders.read">
        <SectionLoader label="Loading order…" minHeightClass="min-h-[50vh]" />
      </RequireRole>
    );
  }

  if (!order) {
    return (
      <RequireRole permission="orders.read">
        <EmptyState
          title="Order not found"
          description="It may have been removed, or the link is out of date."
          action={
            <Link href={ROUTES.orders}>
              <Button size="sm" variant="secondary">
                Back to orders
              </Button>
            </Link>
          }
        />
      </RequireRole>
    );
  }

  const status = order.status as OrderStatus;
  const canOpenDesk = ACTIONABLE.has(status);
  const canOpenShipping =
    Boolean(order.trackingNumber) ||
    (order.packs ?? []).some((p) => Boolean(p.awbCode));
  const canConfirm = canWrite && status === "PAID";
  const canCancel = canWrite && CANCELLABLE.has(status);
  const canMarkPaid = canWrite && status === "PENDING_PAYMENT";
  const payLinkUrl = order.paymentLinkUrl?.trim() || null;
  const packs = order.packs ?? [];
  const currency = order.presentmentCurrency || "INR";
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
  const showMrp = productDiscount > 0;
  const totalSavings =
    productDiscount + couponDiscount + (showDeliverySaving ? listShip : 0);

  async function onConfirm() {
    const ok = await confirm({
      title: "Confirm this order?",
      description:
        "One confirm for the whole order (every pack). Then start pick for each pack separately.",
      confirmLabel: "Confirm order",
    });
    if (!ok || ok === "alt") return;
    setConfirmBusy(true);
    try {
      await consoleApi.updateOrder(order!.id, { status: "CONFIRMED" });
      await reload();
      toast.success("Order confirmed — pick each pack separately");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setConfirmBusy(false);
    }
  }

  async function onCancel() {
    const ok = await confirm({
      title: "Cancel this order?",
      description:
        status === "PAID" || status === "CONFIRMED"
          ? "Paid orders create a cancel request for Support to confirm. Finance pays any refund afterward."
          : "Stock reservations will be released.",
      confirmLabel: "Request cancel",
      tone: "danger",
    });
    if (!ok || ok === "alt") return;
    setCancelBusy(true);
    try {
      const updated = await consoleApi.updateOrder(order!.id, {
        status: "CANCELLED",
        notes: order!.notes
          ? `${order!.notes}\nCancelled by staff`
          : "Cancelled by staff",
      });
      setOrder(updated);
      setNotesDraft(updated.notes || "");
      await loadCare(updated.orderNumber);
      if (updated.status === "CANCEL_REQUESTED") {
        toast.success("Cancel requested — open Care / Support to confirm");
      } else {
        toast.success("Order cancelled");
      }
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setCancelBusy(false);
    }
  }

  async function onMarkPaid() {
    const ok = await confirm({
      title: "Mark this order as paid?",
      description:
        "Use when cash, UPI, or bank transfer was received outside Razorpay checkout.",
      confirmLabel: "Mark as paid",
    });
    if (!ok || ok === "alt") return;
    setMarkPaidBusy(true);
    try {
      await consoleApi.markOrderPaid(order!.id, { paymentMethod: "manual" });
      await reload();
      toast.success("Marked as paid");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setMarkPaidBusy(false);
    }
  }

  async function onPayLink() {
    setPayLinkBusy(true);
    try {
      const res = await consoleApi.createOrderPaymentLink(order!.id);
      await reload();
      if (res.paymentLinkUrl) {
        await navigator.clipboard.writeText(res.paymentLinkUrl).catch(() => {});
        toast.success("Pay link created · copied");
      } else {
        toast.success("Pay link created");
      }
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setPayLinkBusy(false);
    }
  }

  async function onSaveNotes() {
    setNotesBusy(true);
    try {
      await consoleApi.updateOrder(order!.id, { notes: notesDraft });
      await reload();
      toast.success("Notes saved");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setNotesBusy(false);
    }
  }

  return (
    <RequireRole permission="orders.read">
      <div className="orders-detail-enter animate-fade-up">
        <div className="-mx-1 mb-4 border-b border-line px-1 py-3 sm:-mx-0">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href={ROUTES.orders}
                  className="text-[12px] font-medium text-muted hover:text-ink"
                >
                  ← Orders
                </Link>
                <h1 className="text-xl font-semibold tracking-tight text-ink">
                  {order.orderNumber}
                </h1>
                <span className="text-lg font-semibold tabular-nums text-ink">
                  {money(order.totalPaise, currency)}
                </span>
              </div>
              <p className="mt-1 text-xs text-muted">
                Placed {formatDate(order.createdAt)}
                {order.marketName ? ` · ${order.marketName}` : ""}
                {order.fulfillmentWarehouse
                  ? ` · ${order.fulfillmentWarehouse.code}`
                  : ""}
                {multiPack ? ` · ${packs.length} packs` : ""}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <StatusBadge
                  status={order.status}
                  label={STATUS_LABEL[status] || order.status}
                />
                <SoftBadge>
                  {order.paidAt
                    ? "Paid"
                    : status === "FAILED_PAYMENT"
                      ? "Payment failed"
                      : status === "PENDING_PAYMENT"
                        ? "Unpaid"
                        : order.paymentLabel || "Payment"}
                </SoftBadge>
                {multiPack ? <SoftBadge>{packs.length} packs</SoftBadge> : null}
                {order.couponCode ? (
                  <SoftBadge>Coupon {order.couponCode}</SoftBadge>
                ) : null}
                {order.refundStatus && order.refundStatus !== "NONE" ? (
                  <SoftBadge tone="danger">
                    Refund {order.refundStatus}
                    {order.refundAmountPaise
                      ? ` · ${money(order.refundAmountPaise, currency)}`
                      : ""}
                  </SoftBadge>
                ) : null}
                {status === "CANCEL_REQUESTED" ? (
                  <SoftBadge tone="danger">Cancel requested</SoftBadge>
                ) : null}
                {careTickets.some(
                  (t) =>
                    t.type === "REFUND_REQUEST" &&
                    (t.status === "OPEN" || t.status === "IN_PROGRESS"),
                ) ? (
                  <SoftBadge tone="danger">Refund pending</SoftBadge>
                ) : null}
                {packs.some(
                  (p) =>
                    p.status === "EXCEPTION" || p.status === "CANCELLED",
                ) ? (
                  <SoftBadge tone="danger">Pack failed</SoftBadge>
                ) : null}
              </div>
              {status === "CONFIRMED" && multiPack ? (
                <p className="mt-1.5 text-[11px] text-muted">
                  Confirmed is the order (ops accepted payment), not each pack.
                  Packs still pick independently.
                </p>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {canMarkPaid ? (
                <Button
                  size="sm"
                  loading={markPaidBusy}
                  onClick={() => void onMarkPaid()}
                >
                  Mark as paid
                </Button>
              ) : null}
              {canMarkPaid ? (
                <Button
                  size="sm"
                  variant="secondary"
                  loading={payLinkBusy}
                  onClick={() => void onPayLink()}
                >
                  {payLinkUrl ? "Resend pay link" : "Send pay link"}
                </Button>
              ) : null}
              {canConfirm ? (
                <Button
                  size="sm"
                  loading={confirmBusy}
                  onClick={() => void onConfirm()}
                >
                  Confirm order
                </Button>
              ) : null}
              {canOpenDesk ? (
                <Link href={pickPackDeskHref(order)}>
                  <Button size="sm" variant={canConfirm ? "secondary" : "primary"}>
                    Open in Pick & pack
                  </Button>
                </Link>
              ) : null}
              {canOpenShipping ? (
                <Link href={shippingHref({ orderId: order.id })}>
                  <Button size="sm" variant="secondary">
                    Shipping
                  </Button>
                </Link>
              ) : null}
              <div className="relative" ref={printRef}>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setPrintOpen((v) => !v)}
                >
                  Print
                </Button>
                {printOpen ? (
                  <div className="user-menu !absolute !right-0 !top-[calc(100%+6px)] !min-w-[11rem] z-30">
                    <button
                      type="button"
                      className="flex w-full items-center px-2.5 py-2 text-left text-[13px] hover:bg-[var(--paper-deep)] disabled:opacity-50"
                      disabled={invoiceBusy === "pdf"}
                      onClick={() => {
                        setInvoiceBusy("pdf");
                        void consoleApi
                          .downloadOrderInvoice(order.id, {
                            orderNumber: order.orderNumber,
                          })
                          .catch((e) => toast.error((e as Error).message))
                          .finally(() => {
                            setInvoiceBusy(null);
                            setPrintOpen(false);
                          });
                      }}
                    >
                      Invoice PDF
                    </button>
                    <button
                      type="button"
                      className="flex w-full items-center px-2.5 py-2 text-left text-[13px] hover:bg-[var(--paper-deep)] disabled:opacity-50"
                      disabled={invoiceBusy === "a4"}
                      onClick={() => {
                        setInvoiceBusy("a4");
                        void consoleApi
                          .printOrderInvoice(order.id, {
                            orderNumber: order.orderNumber,
                            paper: "a4",
                          })
                          .catch((e) => toast.error((e as Error).message))
                          .finally(() => {
                            setInvoiceBusy(null);
                            setPrintOpen(false);
                          });
                      }}
                    >
                      Print invoice (A4)
                    </button>
                    <button
                      type="button"
                      className="flex w-full items-center px-2.5 py-2 text-left text-[13px] hover:bg-[var(--paper-deep)] disabled:opacity-50"
                      disabled={invoiceBusy === "thermal"}
                      onClick={() => {
                        setInvoiceBusy("thermal");
                        void consoleApi
                          .printOrderInvoice(order.id, {
                            orderNumber: order.orderNumber,
                            paper: "thermal",
                          })
                          .catch((e) => toast.error((e as Error).message))
                          .finally(() => {
                            setInvoiceBusy(null);
                            setPrintOpen(false);
                          });
                      }}
                    >
                      Print invoice (thermal)
                    </button>
                    <button
                      type="button"
                      className="flex w-full items-center px-2.5 py-2 text-left text-[13px] hover:bg-[var(--paper-deep)] disabled:opacity-50"
                      disabled={slipBusy}
                      onClick={() => {
                        setSlipBusy(true);
                        void consoleApi
                          .openPackingSlip(order.id, {
                            orderNumber: order.orderNumber,
                          })
                          .catch((e) => toast.error((e as Error).message))
                          .finally(() => {
                            setSlipBusy(false);
                            setPrintOpen(false);
                          });
                      }}
                    >
                      Packing slip
                    </button>
                    {packs.some((p) => p.awbCode || p.shipment?.awbCode) ? (
                      <>
                        <button
                          type="button"
                          className="flex w-full items-center px-2.5 py-2 text-left text-[13px] hover:bg-[var(--paper-deep)] disabled:opacity-50"
                          disabled={invoiceBusy === "label-a4"}
                          onClick={() => {
                            setInvoiceBusy("label-a4");
                            void (async () => {
                              for (const pack of packs) {
                                const awb =
                                  pack.awbCode || pack.shipment?.awbCode;
                                if (!awb) continue;
                                await consoleApi.printShippingLabel(
                                  order.id,
                                  pack.id,
                                  {
                                    orderNumber: order.orderNumber,
                                    awb,
                                    paper: "a4",
                                  },
                                );
                              }
                            })()
                              .catch((e) => toast.error((e as Error).message))
                              .finally(() => {
                                setInvoiceBusy(null);
                                setPrintOpen(false);
                              });
                          }}
                        >
                          Print label (A4)
                        </button>
                        <button
                          type="button"
                          className="flex w-full items-center px-2.5 py-2 text-left text-[13px] hover:bg-[var(--paper-deep)] disabled:opacity-50"
                          disabled={invoiceBusy === "label-4x6"}
                          onClick={() => {
                            setInvoiceBusy("label-4x6");
                            void (async () => {
                              for (const pack of packs) {
                                const awb =
                                  pack.awbCode || pack.shipment?.awbCode;
                                if (!awb) continue;
                                await consoleApi.printShippingLabel(
                                  order.id,
                                  pack.id,
                                  {
                                    orderNumber: order.orderNumber,
                                    awb,
                                    paper: "4x6",
                                  },
                                );
                              }
                            })()
                              .catch((e) => toast.error((e as Error).message))
                              .finally(() => {
                                setInvoiceBusy(null);
                                setPrintOpen(false);
                              });
                          }}
                        >
                          Print label (4×6)
                        </button>
                      </>
                    ) : null}
                    {order.invoiceUrl ? (
                      <a
                        href={order.invoiceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="flex w-full items-center px-2.5 py-2 text-left text-[13px] hover:bg-[var(--paper-deep)]"
                        onClick={() => setPrintOpen(false)}
                      >
                        Tax invoice link
                      </a>
                    ) : null}
                  </div>
                ) : null}
              </div>
              {canCancel ? (
                <Button
                  size="sm"
                  variant="secondary"
                  loading={cancelBusy}
                  onClick={() => void onCancel()}
                >
                  Cancel
                </Button>
              ) : null}
            </div>
          </div>
        </div>

        {canConfirm ? (
          <div className="mb-4 rounded-[10px] border border-[var(--accent)]/25 bg-[var(--accent-soft)] px-3.5 py-3">
            <p className="text-sm font-medium text-ink">
              Paid — confirm the order, then pick
            </p>
            <p className="mt-0.5 text-xs text-muted">
              Confirm once for the whole order. After that, start pick for each
              pack on its own — confirming Pack B does not pick Pack A.
            </p>
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-8">
            {packs.length > 0 ? (
              <Panel>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-line/70 pb-3">
                  <h2 className="text-sm font-semibold text-ink">
                    Fulfillment packs
                  </h2>
                  {canOpenDesk ? (
                    <Link href={pickPackDeskHref(order, packs[0]?.id)}>
                      <Button size="sm" variant="secondary">
                        Open pack on desk
                      </Button>
                    </Link>
                  ) : null}
                </div>
                <OrderFulfillmentPacksPanel
                  packs={packs}
                  estimatedDeliveryDays={order.estimatedDeliveryDays}
                />
                {packs.length > 1 ? (
                  <ul className="mt-3 space-y-1 border-t border-line pt-3 text-xs">
                    {packs.map((p) => (
                      <li
                        key={p.id}
                        className="flex items-center justify-between gap-2"
                      >
                        <span className="text-muted">
                          Pack · {p.warehouse?.code || "Unassigned"} ·{" "}
                          {packStatusLabel(p.status)}
                        </span>
                        <span className="flex shrink-0 items-center gap-2">
                          {canOpenDesk ? (
                            <Link
                              href={pickPackDeskHref(order, p.id)}
                              className="font-medium text-[var(--accent)] hover:underline"
                            >
                              Open on desk
                            </Link>
                          ) : null}
                          {p.awbCode ? (
                            <Link
                              href={shippingHref({ orderId: order.id })}
                              className="font-medium text-[var(--accent)] hover:underline"
                            >
                              Shipping
                            </Link>
                          ) : null}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </Panel>
            ) : (
              <Panel>
                <PanelHeader title="Fulfillment" />
                <p className="text-xs text-muted">
                  No packs yet. Confirm the order, then open Pick & pack.
                </p>
                {canOpenDesk ? (
                  <Link href={pickPackDeskHref(order)} className="mt-3 inline-block">
                    <Button size="sm" variant="secondary">
                      Open in Pick & pack
                    </Button>
                  </Link>
                ) : null}
              </Panel>
            )}

            <Panel>
              <PanelHeader title="Care" />
              {careLoading ? (
                <div className="flex min-h-[4rem] items-center justify-center py-4">
                  <CircleLoader label="Loading tickets…" />
                </div>
              ) : careTickets.length === 0 ? (
                <p className="text-xs text-muted">
                  No support tickets linked to this order.
                </p>
              ) : (
                <ul className="divide-y divide-line">
                  {careTickets.map((t) => {
                    const openTicket =
                      t.status === "OPEN" || t.status === "IN_PROGRESS";
                    const isRefund = t.type === "REFUND_REQUEST";
                    const isReturn = t.type === "RETURN";
                    const isCancel = t.category === "CANCEL_ORDER";
                    const awaitingPickup =
                      isReturn && t.status === "AWAITING_SHIPMENT";
                    const supportHref = `/experience/support?ticket=${t.id}&view=${supportQueueForTicket(t)}`;
                    return (
                      <li
                        key={t.id}
                        className="flex flex-wrap items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-ink">
                            {t.ticketNumber}
                            <span className="ml-2 text-xs font-normal text-muted">
                              {ticketKindLabel(t)}
                            </span>
                          </p>
                          <p className="mt-0.5 line-clamp-1 text-xs text-muted">
                            {t.message}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <SoftBadge>{ticketStatusLabel(t.status)}</SoftBadge>
                          {isRefund ? (
                            <>
                              <Link
                                href={`/finance/refunds?ticket=${t.id}`}
                                className="text-xs font-medium text-[var(--accent)] hover:underline"
                              >
                                Open refund
                              </Link>
                              <Link
                                href={supportHref}
                                className="text-xs font-medium text-muted hover:underline"
                              >
                                Support
                              </Link>
                            </>
                          ) : isReturn && openTicket ? (
                            <>
                              <Button
                                size="sm"
                                variant="secondary"
                                loading={careBusyKey === `approve-${t.id}`}
                                disabled={
                                  !!careBusyKey &&
                                  careBusyKey !== `approve-${t.id}`
                                }
                                onClick={() =>
                                  void (async () => {
                                    setCareBusyKey(`approve-${t.id}`);
                                    try {
                                      await consoleApi.approveReturn(t.id);
                                      toast.success("Return approved");
                                      if (order?.orderNumber) {
                                        await loadCare(order.orderNumber);
                                      }
                                    } catch (e) {
                                      toast.error((e as Error).message);
                                    } finally {
                                      setCareBusyKey(null);
                                    }
                                  })()
                                }
                              >
                                Approve return
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                loading={careBusyKey === `reject-${t.id}`}
                                disabled={
                                  !!careBusyKey &&
                                  careBusyKey !== `reject-${t.id}`
                                }
                                onClick={() =>
                                  void (async () => {
                                    const ok = await confirm({
                                      title: "Reject return?",
                                      description:
                                        "The customer is emailed. You will enter a reason next.",
                                      confirmLabel: "Reject",
                                      tone: "danger",
                                    });
                                    if (!ok || ok === "alt") return;
                                    const reason = window.prompt(
                                      "Reject reason (required)",
                                    );
                                    if (!reason || reason.trim().length < 3) {
                                      toast.error("Enter a reject reason");
                                      return;
                                    }
                                    setCareBusyKey(`reject-${t.id}`);
                                    try {
                                      await consoleApi.rejectSupportTicket(
                                        t.id,
                                        reason.trim(),
                                      );
                                      toast.success("Return rejected");
                                      if (order?.orderNumber) {
                                        await loadCare(order.orderNumber);
                                      }
                                    } catch (e) {
                                      toast.error((e as Error).message);
                                    } finally {
                                      setCareBusyKey(null);
                                    }
                                  })()
                                }
                              >
                                Reject
                              </Button>
                              <Link
                                href={supportHref}
                                className="text-xs font-medium text-[var(--accent)] hover:underline"
                              >
                                Open in Support
                              </Link>
                            </>
                          ) : awaitingPickup ? (
                            <>
                              <Button
                                size="sm"
                                variant="secondary"
                                loading={careBusyKey === `received-${t.id}`}
                                disabled={
                                  !!careBusyKey &&
                                  careBusyKey !== `received-${t.id}`
                                }
                                onClick={() =>
                                  void (async () => {
                                    setCareBusyKey(`received-${t.id}`);
                                    try {
                                      await consoleApi.markReturnReceived(t.id);
                                      toast.success("Marked received");
                                      if (order?.orderNumber) {
                                        await loadCare(order.orderNumber);
                                      }
                                    } catch (e) {
                                      toast.error((e as Error).message);
                                    } finally {
                                      setCareBusyKey(null);
                                    }
                                  })()
                                }
                              >
                                Mark received
                              </Button>
                              <Link
                                href={supportHref}
                                className="text-xs font-medium text-[var(--accent)] hover:underline"
                              >
                                Open in Support
                              </Link>
                            </>
                          ) : (
                            <Link
                              href={supportHref}
                              className="text-xs font-medium text-[var(--accent)] hover:underline"
                            >
                              Open
                            </Link>
                          )}
                          {isCancel && openTicket ? (
                            <Button
                              size="sm"
                              variant="secondary"
                              loading={careBusyKey === `cancel-${t.id}`}
                              disabled={
                                !!careBusyKey &&
                                careBusyKey !== `cancel-${t.id}`
                              }
                              onClick={() =>
                                void (async () => {
                                  const ok = await confirm({
                                    title: "Confirm cancel?",
                                    description:
                                      "Cancels the order and opens a refund request for Finance.",
                                    confirmLabel: "Confirm cancel",
                                    tone: "danger",
                                  });
                                  if (!ok || ok === "alt") return;
                                  setCareBusyKey(`cancel-${t.id}`);
                                  try {
                                    await consoleApi.confirmCancelTicket(t.id);
                                    toast.success("Cancel confirmed");
                                    await reload();
                                    if (order?.orderNumber) {
                                      await loadCare(order.orderNumber);
                                    }
                                  } catch (e) {
                                    toast.error((e as Error).message);
                                  } finally {
                                    setCareBusyKey(null);
                                  }
                                })()
                              }
                            >
                              Confirm cancel
                            </Button>
                          ) : null}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Panel>

            <Panel>
              <PanelHeader title="Line items" />
              <table className="console-table">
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
                            ? ` · ${money(item.unitPaise, currency)} each`
                            : ""}
                        </p>
                      </td>
                      <td className="text-right font-medium tabular-nums">
                        {money(item.unitPaise * item.quantity, currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="mt-3 space-y-1.5 border-t border-line pt-3 text-xs">
                {totalSavings > 0 ? (
                  <p className="rounded-[8px] border border-sage/25 bg-sage/5 px-2.5 py-1.5 text-[11px] font-medium text-sage">
                    Customer saves {money(totalSavings, currency)} on this order
                  </p>
                ) : null}
                {showMrp ? (
                  <div className="flex justify-between text-muted">
                    <span>Total MRP</span>
                    <span className="tabular-nums line-through">
                      {money(mrpTotal, currency)}
                    </span>
                  </div>
                ) : null}
                {productDiscount > 0 ? (
                  <div className="flex justify-between text-muted">
                    <span>Product discount</span>
                    <span className="tabular-nums text-sage">
                      −{money(productDiscount, currency)}
                    </span>
                  </div>
                ) : null}
                <div className="flex justify-between text-muted">
                  <span>{showMrp ? "Bag total" : "Subtotal"}</span>
                  <span className="tabular-nums">
                    {money(subtotal, currency)}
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
                      ? `−${money(couponDiscount, currency)}`
                      : "—"}
                  </span>
                </div>
                <div className="flex justify-between text-muted">
                  <span>Delivery</span>
                  <span
                    className={`tabular-nums ${
                      shipping === 0 ? "font-medium text-sage" : ""
                    }`}
                  >
                    {shipping === 0 ? "FREE" : money(shipping, currency)}
                  </span>
                </div>
                <div className="flex justify-between border-t border-line pt-2 font-medium">
                  <span>Amount paid</span>
                  <span className="tabular-nums">
                    {money(order.totalPaise, currency)}
                  </span>
                </div>
              </div>
            </Panel>

            {order.timeline?.length > 0 ? (
              <Panel>
                <PanelHeader title="Timeline" />
                <ol>
                  {order.timeline.map((event, i) => {
                    const isLast = i === order.timeline.length - 1;
                    return (
                      <li
                        key={`${event.status}-${event.at}-${i}`}
                        className="relative flex gap-3 pb-4 last:pb-0"
                      >
                        {i < order.timeline.length - 1 ? (
                          <span
                            className="absolute left-[0.45rem] top-3 h-[calc(100%-0.25rem)] w-px bg-line"
                            aria-hidden
                          />
                        ) : null}
                        <span
                          className={`relative z-[1] mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                            isLast
                              ? "bg-[var(--accent)] ring-4 ring-[var(--accent-soft)]"
                              : "bg-[var(--accent)]/70"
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
                          <p className="mt-0.5 text-xs text-muted">
                            {event.detail}
                          </p>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </Panel>
            ) : null}
          </div>

          <div className="space-y-3 lg:col-span-4">
            <Panel>
              <PanelHeader title="Customer" />
              <p className="text-sm font-medium">
                {order.shipping.name || "—"}
              </p>
              <p className="mt-1 text-xs text-muted">
                <a
                  href={gmailComposeUrl({ to: order.email })}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-[var(--accent)]"
                >
                  {order.email}
                </a>
              </p>
              {order.phone ? (
                <p className="text-xs text-muted">
                  <a
                    href={`tel:${order.phone}`}
                    className="hover:text-[var(--accent)]"
                  >
                    {order.phone}
                  </a>
                </p>
              ) : null}
              <div className="mt-3 border-t border-line pt-3">
                <p className="text-[11px] font-medium uppercase tracking-wide text-muted">
                  Ship to
                </p>
                <p className="mt-1 text-xs text-ink">
                  {order.shipping.line1}
                  {order.shipping.line2 ? `, ${order.shipping.line2}` : ""}
                </p>
                <p className="text-xs text-muted">
                  {order.shipping.city}, {order.shipping.state}{" "}
                  {order.shipping.pincode}
                </p>
              </div>
            </Panel>

            <Panel>
              <PanelHeader title="Payment" />
              <dl className="space-y-2 text-sm">
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">Status</dt>
                  <dd>
                    {order.paidAt
                      ? "Paid"
                      : STATUS_LABEL[status] || order.status}
                  </dd>
                </div>
                {order.paidAt ? (
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted">Paid at</dt>
                    <dd>{formatDate(order.paidAt)}</dd>
                  </div>
                ) : null}
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">Method</dt>
                  <dd>{order.paymentMethod || order.paymentLabel || "—"}</dd>
                </div>
                {order.razorpayPaymentId ? (
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted">Razorpay payment</dt>
                    <dd className="max-w-[11rem] truncate font-mono text-[11px]">
                      {order.razorpayPaymentId}
                    </dd>
                  </div>
                ) : null}
                {order.razorpayOrderId ? (
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted">Razorpay order</dt>
                    <dd className="max-w-[11rem] truncate font-mono text-[11px]">
                      {order.razorpayOrderId}
                    </dd>
                  </div>
                ) : null}
                {order.refundStatus && order.refundStatus !== "NONE" ? (
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted">Refund</dt>
                    <dd className="text-right">
                      {order.refundStatus}
                      {order.refundAmountPaise
                        ? ` · ${money(order.refundAmountPaise, currency)}`
                        : ""}
                    </dd>
                  </div>
                ) : null}
              </dl>
              {payLinkUrl ? (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <a
                    href={payLinkUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <Button size="sm" variant="secondary">
                      Open pay link
                    </Button>
                  </a>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      void navigator.clipboard
                        .writeText(payLinkUrl)
                        .then(() => toast.success("Pay link copied"))
                        .catch(() => toast.error("Could not copy"));
                    }}
                  >
                    Copy
                  </Button>
                  {canMarkPaid ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      loading={payLinkBusy}
                      onClick={() => void onPayLink()}
                    >
                      Resend
                    </Button>
                  ) : null}
                </div>
              ) : null}
              {(status === "PENDING_PAYMENT" ||
                status === "FAILED_PAYMENT") && (
                <Link
                  href={ROUTES.finance}
                  className="mt-3 inline-block text-[12px] font-medium text-[var(--accent)] hover:underline"
                >
                  Open Finance
                </Link>
              )}
            </Panel>

            <Panel>
              <PanelHeader title="Fulfillment summary" />
              <dl className="space-y-2 text-sm">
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
                {canOpenShipping ? (
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted">Shipping</dt>
                    <dd className="text-right">
                      <Link
                        href={shippingHref({ orderId: order.id })}
                        className="text-[11px] text-[var(--accent)] underline-offset-2 hover:underline"
                      >
                        Open shipping
                        {order.trackingNumber
                          ? ` · ${order.trackingNumber}`
                          : ""}
                      </Link>
                    </dd>
                  </div>
                ) : null}
                {order.shipment?.status ? (
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted">Shipment</dt>
                    <dd>{order.shipment.status}</dd>
                  </div>
                ) : null}
              </dl>
              {(order.scans?.length ||
                order.shipment?.scans?.length ||
                packs.some((p) => (p.shipment?.scans?.length ?? 0) > 0)) ? (
                <div className="mt-4 border-t border-line pt-3">
                  <p className="text-[11px] font-medium uppercase tracking-wide text-muted">
                    Courier scans
                  </p>
                  <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto text-xs">
                    {(
                      packs.flatMap((p) => p.shipment?.scans ?? []).length
                        ? packs.flatMap((p) => p.shipment?.scans ?? [])
                        : order.scans || order.shipment?.scans || []
                    ).map((s, i) => (
                      <li key={`${s.at}-${i}`}>
                        <span className="font-medium">{s.status}</span>
                        {s.location ? ` · ${s.location}` : ""}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </Panel>

            <Panel>
              <PanelHeader title="Staff notes" />
              <textarea
                className="field min-h-[88px] text-xs"
                value={notesDraft}
                onChange={(e) => setNotesDraft(e.target.value)}
                placeholder="Internal notes for ops / CS…"
                disabled={!canWrite}
                readOnly={!canWrite}
              />
              <div className="mt-2 flex justify-end">
                <Button
                  size="sm"
                  variant="secondary"
                  loading={notesBusy}
                  disabled={!canWrite || notesDraft === (order.notes || "")}
                  onClick={() => void onSaveNotes()}
                >
                  Save notes
                </Button>
              </div>
            </Panel>
          </div>
        </div>
      </div>
    </RequireRole>
  );
}
