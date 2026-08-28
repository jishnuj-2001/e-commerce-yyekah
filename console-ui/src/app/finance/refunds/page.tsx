"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { RequireRole } from "@/components/require-role";
import {
  Button,
  PageHeader,
  Panel,
  PanelHeader,
  SegmentedControl,
  SoftBadge,
  EmptyState,
  TableSkeleton,
  FormSkeleton,
} from "@/components/ui-kit";
import { useToast } from "@/components/toast";
import { useConfirm } from "@/components/confirm-dialog";
import { InfoTip } from "@/components/tooltip";
import { OrderFulfillmentPacksPanel } from "@/components/order-fulfillment-packs";
import {
  consoleApi,
  formatApiError,
  type ApiRequestError,
  type ApiOrder,
  type SupportTicketAdmin,
} from "@/lib/api";
import { formatDate, formatINR } from "@/lib/mock-data";
import {
  FINANCE_REFUND_ACTIONS_INFO,
  FINANCE_REFUND_BREAKUP_INFO,
  FINANCE_REFUND_FAILED_BANNER_INFO,
  FINANCE_REFUNDS_HISTORY_INFO,
  FINANCE_REFUNDS_PAGE_INFO,
  FINANCE_REFUNDS_QUEUE_INFO,
  REFUND_ERROR_HINTS,
} from "../finance-help";

const REFUND_VIEWS = [
  { value: "queue", label: "Queue" },
  { value: "history", label: "History" },
] as const;

type RefundView = (typeof REFUND_VIEWS)[number]["value"];

function historyOutcome(ticket: SupportTicketAdmin) {
  if (ticket.status === "REJECTED") return "Rejected";
  if (ticket.razorpayRefundId || ticket.order.refundStatus === "COMPLETED") {
    return "Paid";
  }
  if (ticket.status === "RESOLVED") return "Resolved";
  return "Closed";
}

function lastRefundFailureMessage(ticket: SupportTicketAdmin | null): string | null {
  if (!ticket?.messages?.length) return null;
  for (let i = ticket.messages.length - 1; i >= 0; i -= 1) {
    const m = ticket.messages[i];
    if (m.authorKind === "SYSTEM" && m.body.startsWith("Refund failed:")) {
      return m.body.replace(/^Refund failed:\s*/i, "");
    }
  }
  return null;
}

async function reloadTicketDetail(
  ticketId: string,
  setTicket: (t: SupportTicketAdmin | null) => void,
  setOrder: (o: ApiOrder | null) => void,
) {
  const t = await consoleApi.getSupportTicket(ticketId);
  setTicket(t);
  const o = await consoleApi.getOrder(t.order.id);
  setOrder(o);
}

/** Live cash-ops queue + read-only history — no date filter. */
export default function FinanceRefundsPage() {
  const toast = useToast();
  const confirm = useConfirm();
  const [view, setView] = useState<RefundView>("queue");
  const [pendingRefunds, setPendingRefunds] = useState<SupportTicketAdmin[]>(
    [],
  );
  const [historyRefunds, setHistoryRefunds] = useState<SupportTicketAdmin[]>(
    [],
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [ticket, setTicket] = useState<SupportTicketAdmin | null>(null);
  const [order, setOrder] = useState<ApiOrder | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [rejectNote, setRejectNote] = useState("");

  const activeList =
    view === "queue" ? pendingRefunds : historyRefunds;
  const isHistory = view === "history";

  async function reloadList() {
    const refunds = await consoleApi.listSupportTickets({
      type: "REFUND_REQUEST",
      pageSize: 100,
    });
    const pending = refunds.items.filter(
      (t) => t.status === "OPEN" || t.status === "IN_PROGRESS",
    );
    const history = refunds.items.filter(
      (t) =>
        t.status === "RESOLVED" ||
        t.status === "CLOSED" ||
        t.status === "REJECTED",
    );
    setPendingRefunds(pending);
    setHistoryRefunds(history);
    return { pending, history };
  }

  async function reload() {
    setLoading(true);
    try {
      const { pending, history } = await reloadList();
      const list = view === "queue" ? pending : history;
      if (selectedId && !list.some((t) => t.id === selectedId)) {
        setSelectedId(list[0]?.id ?? null);
      } else if (!selectedId && list[0]) {
        setSelectedId(list[0].id);
      }
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  function switchView(next: RefundView) {
    setView(next);
    const list =
      next === "queue" ? pendingRefunds : historyRefunds;
    setSelectedId((prev) => {
      if (prev && list.some((t) => t.id === prev)) return prev;
      return list[0]?.id ?? null;
    });
  }

  useEffect(() => {
    void reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!selectedId) {
      setTicket(null);
      setOrder(null);
      setRejectNote("");
      return;
    }
    let cancelled = false;
    setDetailLoading(true);
    setTicket(null);
    setOrder(null);
    setRejectNote("");
    void (async () => {
      try {
        const t = await consoleApi.getSupportTicket(selectedId);
        if (cancelled) return;
        setTicket(t);
        const o = await consoleApi.getOrder(t.order.id);
        if (cancelled) return;
        setOrder(o);
      } catch (e) {
        if (!cancelled) toast.error((e as Error).message);
      } finally {
        if (!cancelled) setDetailLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

  const amt = ticket?.refundAmountPaise ?? 0;
  const breakup = ticket?.refundBreakup;
  const refundFailed =
    order?.refundStatus === "FAILED" ||
    ticket?.order.refundStatus === "FAILED";
  const booksRetry =
    !isHistory &&
    ticket?.razorpayRefundId &&
    (ticket.status === "OPEN" || ticket.status === "IN_PROGRESS") &&
    refundFailed;
  const lastFailure = lastRefundFailureMessage(ticket);

  return (
    <RequireRole roles={["OWNER"]}>
      <PageHeader
        eyebrow="Owner · Finance"
        title="Refunds"
        info={FINANCE_REFUNDS_PAGE_INFO}
        actions={
          <Link
            href="/finance"
            className="text-xs font-medium text-terracotta underline-offset-2 hover:underline"
          >
            ← Books
          </Link>
        }
      />

      <div className="mb-4 overflow-x-auto pb-0.5">
        <SegmentedControl
          options={[...REFUND_VIEWS]}
          value={view}
          onChange={(v) => switchView(v as RefundView)}
        />
      </div>

      {loading ? (
        <TableSkeleton rows={4} />
      ) : (
        <Panel>
          <PanelHeader
            title={isHistory ? "Refund history" : "Pending refunds"}
            info={
              isHistory
                ? FINANCE_REFUNDS_HISTORY_INFO
                : FINANCE_REFUNDS_QUEUE_INFO
            }
          />
          {activeList.length === 0 ? (
            <EmptyState
              title={
                isHistory ? "No refund history yet" : "No refunds waiting"
              }
              description={
                isHistory
                  ? "Paid and rejected refunds appear here after Finance acts on the queue."
                  : "Pack-fail and return refunds appear here when Finance needs to pay."
              }
            />
          ) : (
            <div className="console-split mt-2">
              <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line">
                {activeList.map((t) => {
                  const selected = t.id === selectedId;
                  const rowAmt = t.refundAmountPaise ?? 0;
                  const outcome = isHistory ? historyOutcome(t) : null;
                  return (
                    <li key={t.id}>
                      <button
                        type="button"
                        className={`w-full px-3 py-3 text-left transition ${
                          selected
                            ? "bg-[rgba(37,99,235,0.08)]"
                            : "hover:bg-[rgba(148,163,184,0.08)]"
                        }`}
                        onClick={() => setSelectedId(t.id)}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-sm font-medium text-ink">
                            {t.ticketNumber}
                          </p>
                          <SoftBadge>
                            {outcome ?? t.status}
                          </SoftBadge>
                        </div>
                        <p className="mt-0.5 text-xs text-muted">
                          {t.order.orderNumber} · {formatINR(rowAmt / 100)}
                          {t.refundBreakup?.packLabel
                            ? ` · ${t.refundBreakup.packLabel}`
                            : ""}
                        </p>
                        {isHistory ? (
                          <p className="mt-0.5 text-[11px] text-muted">
                            {formatDate(t.updatedAt)}
                          </p>
                        ) : (
                          <p className="mt-1 line-clamp-2 text-[11px] text-muted">
                            {t.message}
                          </p>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>

              <div className="min-w-0 space-y-3">
                {detailLoading ? (
                  <FormSkeleton />
                ) : !ticket ? (
                  <EmptyState
                    title="Select a refund"
                    description={
                      isHistory
                        ? "Review paid or rejected refunds on the right."
                        : "Review details on the right before approving payment."
                    }
                  />
                ) : (
                  <>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="text-[10px] font-medium uppercase tracking-[0.14em] text-muted">
                          {isHistory ? "Refund record" : "Refund request"}
                        </p>
                        <h3 className="mt-1 text-base font-semibold text-ink">
                          {ticket.ticketNumber}
                        </h3>
                        <p className="mt-1 text-xs text-muted">
                          {ticket.order.orderNumber} · {ticket.order.email} ·{" "}
                          {formatDate(ticket.createdAt)}
                          {isHistory
                            ? ` · updated ${formatDate(ticket.updatedAt)}`
                            : ""}
                        </p>
                      </div>
                      <Link
                        href={`/orders/${ticket.order.id}`}
                        className="text-xs font-medium text-terracotta underline-offset-2 hover:underline"
                      >
                        Open full order →
                      </Link>
                    </div>

                    {isHistory ? (
                      <div className="rounded-lg border border-line bg-cream/40 px-3 py-2 text-xs">
                        <p className="font-medium text-ink">
                          Outcome: {historyOutcome(ticket)}
                        </p>
                        {ticket.razorpayRefundId ? (
                          <p className="mt-1 font-mono text-[11px] text-muted">
                            Razorpay refund · {ticket.razorpayRefundId}
                          </p>
                        ) : null}
                      </div>
                    ) : null}

                    {refundFailed && !isHistory ? (
                      <div className="rounded-lg border border-terracotta/40 bg-terracotta/5 px-3 py-3 text-sm">
                        <p className="flex items-center gap-1.5 font-medium text-ink">
                          Refund attempt failed
                          <InfoTip content={FINANCE_REFUND_FAILED_BANNER_INFO} />
                        </p>
                        {lastFailure ? (
                          <p className="mt-1 text-xs text-ink/80">{lastFailure}</p>
                        ) : null}
                        {ticket.razorpayRefundId ? (
                          <p className="mt-1 font-mono text-[11px] text-muted">
                            Razorpay refund id on ticket · {ticket.razorpayRefundId}
                          </p>
                        ) : null}
                        {booksRetry ? (
                          <p className="mt-2 text-xs text-ink/70">
                            Razorpay may already have paid the customer. Use{" "}
                            <strong>Retry books completion</strong> — does not
                            charge Razorpay again.
                          </p>
                        ) : null}
                      </div>
                    ) : null}

                    <div className="rounded-lg border border-line bg-cream/40 px-3 py-3">
                      <p className="flex items-center gap-1.5 text-xs font-medium text-muted">
                        Refund amount
                        <InfoTip content={FINANCE_REFUND_BREAKUP_INFO} />
                      </p>
                      <p className="mt-1 text-lg font-semibold tabular-nums text-ink">
                        {formatINR(amt / 100)}
                      </p>
                      {breakup ? (
                        <ul className="mt-2 space-y-1 text-xs tabular-nums text-muted">
                          <li className="flex justify-between gap-4">
                            <span>Items</span>
                            <span>
                              {formatINR(
                                (breakup.merchandiseGrossPaise ?? 0) / 100,
                              )}
                            </span>
                          </li>
                          {(breakup.discountSharePaise ?? 0) > 0 ? (
                            <li className="flex justify-between gap-4">
                              <span>
                                Coupon
                                {breakup.couponCode
                                  ? ` (${breakup.couponCode})`
                                  : ""}
                              </span>
                              <span>
                                −
                                {formatINR(
                                  (breakup.discountSharePaise ?? 0) / 100,
                                )}
                              </span>
                            </li>
                          ) : null}
                          {(breakup.shippingPaise ?? 0) > 0 ? (
                            <li className="flex justify-between gap-4">
                              <span>Pack delivery</span>
                              <span>
                                {formatINR((breakup.shippingPaise ?? 0) / 100)}
                              </span>
                            </li>
                          ) : null}
                        </ul>
                      ) : null}
                      <p className="mt-2 text-xs text-ink/80">{ticket.message}</p>
                    </div>

                    {order?.packs && order.packs.length > 0 ? (
                      <div className="rounded-lg border border-line px-3 py-3">
                        <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-ink">
                          Fulfillment packs
                          <InfoTip
                            content="Which shipment pack this refund relates to — verify items before paying."
                          />
                        </p>
                        <OrderFulfillmentPacksPanel
                          packs={order.packs}
                          estimatedDeliveryDays={order.estimatedDeliveryDays}
                        />
                      </div>
                    ) : order ? (
                      <div className="rounded-lg border border-line px-3 py-3 text-xs text-muted">
                        <p className="font-medium text-ink">Order</p>
                        <p className="mt-1">
                          {order.orderNumber} · {order.status} · paid{" "}
                          {formatINR(order.totalPaise / 100)}
                        </p>
                      </div>
                    ) : null}

                    {ticket.messages?.length ? (
                      <div className="rounded-lg border border-line px-3 py-3">
                        <p className="flex items-center gap-1.5 text-xs font-semibold text-ink">
                          Ticket timeline
                          <InfoTip
                            content="Customer and staff messages on this refund ticket."
                          />
                        </p>
                        <ul className="mt-2 max-h-40 space-y-2 overflow-y-auto">
                          {ticket.messages.map((m) => (
                            <li key={m.id} className="text-[11px] text-muted">
                              <span className="font-medium text-ink/70">
                                {m.authorKind}
                              </span>{" "}
                              · {formatDate(m.createdAt)}
                              <p className="mt-0.5 text-ink/80">{m.body}</p>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}

                    {!isHistory ? (
                      <div className="border-t border-line pt-3">
                        <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-ink">
                          Actions
                          <InfoTip content={FINANCE_REFUND_ACTIONS_INFO} />
                        </p>
                        <div className="flex flex-wrap gap-2">
                          <Button
                            size="sm"
                            loading={busyKey === "pay"}
                            disabled={!!busyKey && busyKey !== "pay"}
                            onClick={() =>
                              void (async () => {
                                const ok = await confirm({
                                  title: booksRetry
                                    ? `Retry books for ${formatINR(amt / 100)}?`
                                    : `Pay refund ${formatINR(amt / 100)}?`,
                                  description: booksRetry
                                    ? `${ticket.ticketNumber} · Razorpay id ${ticket.razorpayRefundId}. Posts ledger + credit note only.`
                                    : `${ticket.ticketNumber} · ${ticket.order.orderNumber}. Pays via Razorpay.`,
                                  confirmLabel: booksRetry
                                    ? "Retry books"
                                    : "Pay refund",
                                  tone: "danger",
                                  requireText: "REFUND",
                                  requireTextLabel: "Type REFUND to confirm",
                                });
                                if (ok !== true) return;
                                setBusyKey("pay");
                                try {
                                  await consoleApi.approveRefund(ticket.id);
                                  toast.success(
                                    booksRetry
                                      ? "Books completed · ticket resolved"
                                      : "Refund paid · ticket resolved",
                                  );
                                  const { pending } = await reloadList();
                                  setSelectedId(pending[0]?.id ?? null);
                                } catch (err) {
                                  const apiErr = err as ApiRequestError;
                                  const hint =
                                    apiErr.code
                                      ? REFUND_ERROR_HINTS[apiErr.code]
                                      : undefined;
                                  toast.error(formatApiError(err));
                                  if (hint) toast.error(hint);
                                  if (ticket.id) {
                                    await reloadTicketDetail(
                                      ticket.id,
                                      setTicket,
                                      setOrder,
                                    );
                                  }
                                } finally {
                                  setBusyKey(null);
                                }
                              })()
                            }
                          >
                            {booksRetry
                              ? "Retry books completion"
                              : "Approve refund (Razorpay)"}
                          </Button>
                          <div className="flex min-w-[12rem] flex-1 flex-wrap items-center gap-2">
                            <input
                              className="field min-w-[10rem] flex-1 text-sm"
                              placeholder="Reject reason (optional)"
                              value={rejectNote}
                              onChange={(e) => setRejectNote(e.target.value)}
                            />
                            <Button
                              size="sm"
                              variant="secondary"
                              loading={busyKey === "reject"}
                              disabled={!!busyKey && busyKey !== "reject"}
                              onClick={() =>
                                void (async () => {
                                  const ok = await confirm({
                                    title: "Reject this refund?",
                                    description:
                                      "Customer is notified. Use for duplicates or wrong amounts.",
                                    confirmLabel: "Reject",
                                    tone: "danger",
                                    requireText: "REJECT",
                                    requireTextLabel: "Type REJECT to confirm",
                                  });
                                  if (ok !== true) return;
                                  setBusyKey("reject");
                                  try {
                                    await consoleApi.rejectSupportTicket(
                                      ticket.id,
                                      rejectNote.trim() ||
                                        "Refund rejected by Finance",
                                    );
                                    toast.success("Refund rejected");
                                    const { pending } = await reloadList();
                                    setSelectedId(pending[0]?.id ?? null);
                                  } catch (err) {
                                    toast.error(formatApiError(err));
                                  } finally {
                                    setBusyKey(null);
                                  }
                                })()
                              }
                            >
                              Reject refund
                            </Button>
                          </div>
                        </div>
                      </div>
                    ) : null}
                  </>
                )}
              </div>
            </div>
          )}
        </Panel>
      )}
    </RequireRole>
  );
}
