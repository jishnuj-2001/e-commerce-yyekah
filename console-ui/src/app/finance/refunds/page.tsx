"use client";

import Link from "next/link";
import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { RequireRole } from "@/components/require-role";
import {
  Button,
  EmptyState,
  PageHeader,
  Panel,
  SoftBadge,
  Tabs,
} from "@/components/ui-kit";
import { ListSelect } from "@/components/list-controls";
import { DateFilter } from "@/components/date-range-picker";
import { CircleLoader } from "@/components/loader";
import { PanelLoaderStage } from "@/components/ui/panel-loader-stage";
import { useToast } from "@/components/toast";
import { useConfirm } from "@/components/confirm-dialog";
import { InfoTip } from "@/components/tooltip";
import { OrderFulfillmentPacksPanel } from "@/components/order-fulfillment-packs";
import {
  consoleApi,
  formatApiError,
  type ApiRequestError,
  type ApiMarket,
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

const SOURCE_OPTIONS = [
  { value: "ALL", label: "All sources" },
  { value: "CANCEL", label: "Cancel" },
  { value: "RETURN", label: "Return" },
  { value: "PACK_FAIL", label: "Pack fail" },
  { value: "RTO", label: "RTO" },
  { value: "OTHER", label: "Other" },
] as const;

function historyOutcome(ticket: SupportTicketAdmin) {
  if (ticket.status === "REJECTED") return "Rejected";
  if (ticket.razorpayRefundId || ticket.order.refundStatus === "COMPLETED") {
    return "Paid";
  }
  if (ticket.status === "RESOLVED") return "Resolved";
  return "Closed";
}

function refundSourceLabel(source?: string | null) {
  switch (source) {
    case "CANCEL":
      return "Cancel";
    case "RETURN":
      return "Return";
    case "PACK_FAIL":
      return "Pack fail";
    case "RTO":
      return "RTO";
    case "OTHER":
      return "Other";
    default:
      return null;
  }
}

function ticketMarketId(t: SupportTicketAdmin): string | null {
  return t.marketId ?? t.market?.id ?? null;
}

function matchesClientFilters(
  t: SupportTicketAdmin,
  opts: {
    dateFrom: string;
    dateTo: string;
    marketId: string;
    source: string;
  },
) {
  if (opts.source !== "ALL" && t.refundSource !== opts.source) return false;
  if (opts.marketId !== "ALL") {
    if (ticketMarketId(t) !== opts.marketId) return false;
  }
  if (opts.dateFrom) {
    const from = new Date(opts.dateFrom);
    from.setHours(0, 0, 0, 0);
    if (new Date(t.createdAt) < from) return false;
  }
  if (opts.dateTo) {
    const to = new Date(opts.dateTo);
    to.setHours(23, 59, 59, 999);
    if (new Date(t.createdAt) > to) return false;
  }
  return true;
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

function FinanceRefundsPageInner() {
  const toast = useToast();
  const confirm = useConfirm();
  const searchParams = useSearchParams();
  const ticketParam = searchParams.get("ticket");
  const initialView =
    searchParams.get("view") === "history" ||
    searchParams.get("tab") === "history"
      ? "history"
      : "queue";

  const [view, setView] = useState<RefundView>(initialView);
  const [pendingRefunds, setPendingRefunds] = useState<SupportTicketAdmin[]>(
    [],
  );
  const [historyRefunds, setHistoryRefunds] = useState<SupportTicketAdmin[]>(
    [],
  );
  const [selectedId, setSelectedId] = useState<string | null>(ticketParam);
  const [ticket, setTicket] = useState<SupportTicketAdmin | null>(null);
  const [order, setOrder] = useState<ApiOrder | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [rejectNote, setRejectNote] = useState("");
  const [markets, setMarkets] = useState<ApiMarket[]>([]);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [marketFilter, setMarketFilter] = useState("ALL");
  const [sourceFilter, setSourceFilter] = useState("ALL");
  const [deepLinkDone, setDeepLinkDone] = useState(false);

  const filterOpts = useMemo(
    () => ({
      dateFrom,
      dateTo,
      marketId: marketFilter,
      source: sourceFilter,
    }),
    [dateFrom, dateTo, marketFilter, sourceFilter],
  );

  const filteredPending = useMemo(
    () => pendingRefunds.filter((t) => matchesClientFilters(t, filterOpts)),
    [pendingRefunds, filterOpts],
  );
  const filteredHistory = useMemo(
    () => historyRefunds.filter((t) => matchesClientFilters(t, filterOpts)),
    [historyRefunds, filterOpts],
  );

  const activeList = view === "queue" ? filteredPending : filteredHistory;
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
      if (ticketParam && !deepLinkDone) {
        const inQueue = pending.some((t) => t.id === ticketParam);
        const inHistory = history.some((t) => t.id === ticketParam);
        if (inQueue) {
          setView("queue");
          setSelectedId(ticketParam);
        } else {
          setView("history");
          setSelectedId(ticketParam);
          if (!inHistory) {
            // Still select so detail fetch can load it
            setSelectedId(ticketParam);
          }
        }
        setDeepLinkDone(true);
        return;
      }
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
    const list = next === "queue" ? filteredPending : filteredHistory;
    setSelectedId((prev) => {
      if (prev && list.some((t) => t.id === prev)) return prev;
      return list[0]?.id ?? null;
    });
  }

  useEffect(() => {
    void reload();
    void consoleApi
      .listMarketsAdmin()
      .then(setMarkets)
      .catch(() => setMarkets([]));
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
  const reverseFeePaise =
    ticket?.reverseFeePaise ?? breakup?.reverseFeePaise ?? 0;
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
      <div className="animate-fade-up">
        <PageHeader
          eyebrow="Owner · Finance"
          title="Refunds"
          info={FINANCE_REFUNDS_PAGE_INFO}
          description="Return refunds appear only after Inward QA pass."
          actions={
            <Link
              href="/finance"
              className="text-xs font-medium text-[var(--accent)] underline-offset-2 hover:underline"
            >
              ← Books
            </Link>
          }
        />

        <Panel flush className="overflow-hidden">
          <Tabs
            className="px-2 sm:px-3"
            options={[...REFUND_VIEWS]}
            value={view}
            onChange={(v) => switchView(v as RefundView)}
          />

          <div className="sticky top-0 z-[1] border-b border-line bg-[var(--paper-deep)]/95 backdrop-blur-sm">
            <div className="flex flex-wrap items-center gap-2 px-3 py-2">
              <DateFilter
                from={dateFrom}
                to={dateTo}
                onChange={({ from, to }) => {
                  setDateFrom(from);
                  setDateTo(to);
                }}
              />
              <ListSelect
                label="Market"
                value={marketFilter}
                onChange={setMarketFilter}
                options={[
                  { value: "ALL", label: "All markets" },
                  ...markets.map((m) => ({ value: m.id, label: m.name })),
                ]}
              />
              <ListSelect
                label="Source"
                value={sourceFilter}
                onChange={setSourceFilter}
                options={[...SOURCE_OPTIONS]}
              />
            </div>
          </div>

          <PanelLoaderStage
            loading={loading}
            loaderLabel="Loading refunds…"
            stageKey={view}
            minHeight={360}
          >
            <div className="border-b border-line px-4 py-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <h2 className="text-sm font-semibold text-ink">
                  {isHistory ? "Refund history" : "Pending refunds"}
                </h2>
                <InfoTip
                  content={
                    isHistory
                      ? FINANCE_REFUNDS_HISTORY_INFO
                      : FINANCE_REFUNDS_QUEUE_INFO
                  }
                />
              </div>
            </div>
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
            <div className="console-split p-3">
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
                          <div className="flex flex-wrap items-center gap-1.5">
                            {refundSourceLabel(t.refundSource) ? (
                              <SoftBadge>
                                {refundSourceLabel(t.refundSource)}
                              </SoftBadge>
                            ) : null}
                            <SoftBadge>
                              {outcome ?? t.status}
                            </SoftBadge>
                          </div>
                        </div>
                        <p className="mt-0.5 text-xs text-muted">
                          {t.order.orderNumber} · {formatINR(rowAmt / 100)}
                          {t.refundBreakup?.packLabel
                            ? ` · ${t.refundBreakup.packLabel}`
                            : ""}
                          {t.market?.name ? ` · ${t.market.name}` : ""}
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
                  <div className="flex min-h-[8rem] items-center justify-center py-8">
                    <CircleLoader label="Loading ticket…" />
                  </div>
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
                        {refundSourceLabel(ticket.refundSource) ? (
                          <div className="mt-2">
                            <SoftBadge>
                              Source · {refundSourceLabel(ticket.refundSource)}
                            </SoftBadge>
                          </div>
                        ) : null}
                      </div>
                      <div className="flex flex-col items-end gap-1.5">
                        <Link
                          href={`/orders/${ticket.order.id}`}
                          className="text-xs font-medium text-[var(--accent)] underline-offset-2 hover:underline"
                        >
                          Open order →
                        </Link>
                        <Link
                          href={`/experience/support?ticket=${ticket.id}&view=refunds`}
                          className="text-xs font-medium text-[var(--accent)] underline-offset-2 hover:underline"
                        >
                          Open ticket →
                        </Link>
                      </div>
                    </div>

                    {isHistory ? (
                      <div className="rounded-lg border border-line bg-[var(--paper-deep)]/40 px-3 py-2 text-xs">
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
                      <div className="rounded-lg border border-[var(--accent)]/40 bg-[var(--accent)]/5 px-3 py-3 text-sm">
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

                    <div className="rounded-lg border border-line bg-[var(--paper-deep)]/40 px-3 py-3">
                      <p className="flex items-center gap-1.5 text-xs font-medium text-muted">
                        Refund amount
                        <InfoTip content={FINANCE_REFUND_BREAKUP_INFO} />
                      </p>
                      <p className="mt-1 text-lg font-semibold tabular-nums text-ink">
                        {formatINR(amt / 100)}
                      </p>
                      {breakup || reverseFeePaise > 0 ? (
                        <ul className="mt-2 space-y-1 text-xs tabular-nums text-muted">
                          {breakup ? (
                            <>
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
                                    {formatINR(
                                      (breakup.shippingPaise ?? 0) / 100,
                                    )}
                                  </span>
                                </li>
                              ) : null}
                            </>
                          ) : null}
                          {reverseFeePaise > 0 ? (
                            <li className="flex justify-between gap-4">
                              <span>Reverse fee</span>
                              <span>
                                −{formatINR(reverseFeePaise / 100)}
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
          </PanelLoaderStage>
        </Panel>
      </div>
    </RequireRole>
  );
}

/** Live cash-ops queue + history with client filters and ?ticket= deep link. */
export default function FinanceRefundsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[12rem] items-center justify-center py-10">
          <CircleLoader label="Loading refunds…" />
        </div>
      }
    >
      <FinanceRefundsPageInner />
    </Suspense>
  );
}
