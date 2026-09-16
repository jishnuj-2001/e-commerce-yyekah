"use client";

import Link from "next/link";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { RequireRole } from "@/components/require-role";
import { ListSearch, ListSelect } from "@/components/list-controls";
import {
  Button,
  PageHeader,
  Panel,
  SoftBadge,
  Tabs,
} from "@/components/ui-kit";
import { PanelLoaderStage } from "@/components/ui/panel-loader-stage";
import { CircleLoader, SectionLoader } from "@/components/loader";
import { useToast } from "@/components/toast";
import { useConfirm } from "@/components/confirm-dialog";
import { consoleApi, type ApiMarket, type SupportTicketAdmin } from "@/lib/api";
import { usePollingResource } from "@/hooks/use-polling-resource";
import { formatDate, formatMoney } from "@/lib/mock-data";
import { useAuth } from "@/components/auth-provider";
import { canPermission } from "@/lib/auth";
import { inwardHref } from "@/lib/routes";

const QUEUES = [
  { id: "RETURN", label: "Returns", view: "returns" },
  { id: "CANCELS", label: "Cancels", view: "cancels" },
  { id: "SUPPORT", label: "Tickets", view: "tickets" },
] as const;

type QueueId = (typeof QUEUES)[number]["id"];

function queueFromParam(raw: string | null): QueueId {
  if (raw === "cancels" || raw === "CANCELS" || raw === "CANCEL_ORDER")
    return "CANCELS";
  if (raw === "returns" || raw === "RETURN") return "RETURN";
  if (raw === "other" || raw === "SUPPORT" || raw === "tickets") return "SUPPORT";
  return "RETURN";
}

function viewParamForQueue(queue: QueueId): string {
  return QUEUES.find((q) => q.id === queue)?.view ?? "returns";
}

function listParamsForQueue(queue: QueueId) {
  if (queue === "CANCELS") {
    return { type: "SUPPORT", category: "CANCEL_ORDER" };
  }
  if (queue === "RETURN") return { type: "RETURN" };
  return { type: "SUPPORT" };
}

type TicketAttachment = {
  name: string;
  contentType: string;
  dataUrl: string;
};

function asAttachments(raw: unknown): TicketAttachment[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (a): a is TicketAttachment =>
      !!a &&
      typeof a === "object" &&
      typeof (a as TicketAttachment).dataUrl === "string" &&
      (a as TicketAttachment).dataUrl.length > 0,
  );
}

function attachmentKey(a: TicketAttachment) {
  return `${a.name}|${a.contentType}|${a.dataUrl.length}|${a.dataUrl.slice(-24)}`;
}

const RETURN_STEPS = [
  { key: "requested", label: "Requested" },
  { key: "approved", label: "Approved" },
  { key: "received", label: "Received" },
  { key: "refund", label: "Refund" },
] as const;

function ticketTypeLabel(t: { type: string; category: string }) {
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

function returnStepProgress(detail: SupportTicketAdmin): {
  currentIndex: number;
  done: boolean[];
  currentLabel: string;
} {
  const status = detail.status;
  const relatedRefund = !!detail.relatedRefundTicket;

  const requestedDone = status !== "OPEN" && status !== "IN_PROGRESS";
  const approved =
    status === "AWAITING_SHIPMENT" ||
    status === "RECEIVED" ||
    status === "RESOLVED" ||
    (status === "CLOSED" && !!detail.approvedAt);
  const received =
    status === "RECEIVED" ||
    status === "RESOLVED" ||
    (status === "CLOSED" && !!detail.receivedAt);
  const refundPath =
    relatedRefund ||
    (status === "RESOLVED" && detail.disposition !== "REJECTED");

  const done = [requestedDone, approved, received, refundPath];
  let currentIndex = done.findIndex((d) => !d);
  if (currentIndex < 0) currentIndex = RETURN_STEPS.length - 1;
  if (status === "REJECTED") currentIndex = 0;

  return {
    currentIndex,
    done,
    currentLabel: RETURN_STEPS[currentIndex].label,
  };
}

function ReturnTicketStepper({ detail }: { detail: SupportTicketAdmin }) {
  const { currentIndex, done, currentLabel } = returnStepProgress(detail);
  return (
    <div className="space-y-2 border-b border-line pb-3">
      <ol className="flex items-start gap-0">
        {RETURN_STEPS.map((step, i) => {
          const isDone = done[i] && i < currentIndex;
          const isCurrent = i === currentIndex;
          const isComplete = done[i] && currentIndex === RETURN_STEPS.length - 1 && done.every(Boolean);
          const filled = isDone || isCurrent || isComplete;
          return (
            <li key={step.key} className="min-w-0 flex-1">
              <div className="flex items-center gap-1">
                <span
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[9px] font-semibold tabular-nums ${
                    filled
                      ? "border-ink bg-ink text-white"
                      : "border-line bg-[var(--paper)] text-muted"
                  }`}
                >
                  {isDone || isComplete ? "✓" : i + 1}
                </span>
                {i < RETURN_STEPS.length - 1 ? (
                  <span
                    className={`h-px min-w-[4px] flex-1 ${
                      isDone || isComplete ? "bg-ink" : "bg-line"
                    }`}
                  />
                ) : null}
              </div>
              <p
                className={`mt-1.5 truncate pr-1 text-[9px] uppercase tracking-[0.1em] ${
                  isCurrent ? "font-semibold text-ink" : "text-muted"
                }`}
              >
                {step.label}
              </p>
            </li>
          );
        })}
      </ol>
      <p className="text-[11px] text-muted">
        Current · <span className="font-medium text-ink">{currentLabel}</span>
        {detail.status === "REJECTED" ? " · ticket rejected" : ""}
      </p>
    </div>
  );
}

/** Prefer message-level attachments; skip ticket-level copies that repeat the first message. */
function messageAttachments(
  ticketAtts: TicketAttachment[],
  messageAtts: TicketAttachment[],
  messageIndex: number,
): TicketAttachment[] {
  if (!messageAtts.length) return [];
  if (messageIndex === 0 && ticketAtts.length) {
    const ticketKeys = new Set(ticketAtts.map(attachmentKey));
    const onlyNew = messageAtts.filter((a) => !ticketKeys.has(attachmentKey(a)));
    // First message usually mirrors ticket.attachmentsJson ΓÇö show once via ticket gallery.
    if (onlyNew.length === 0) return [];
    return onlyNew;
  }
  return messageAtts;
}

function AttachmentGallery({
  items,
  onOpen,
}: {
  items: TicketAttachment[];
  onOpen: (a: TicketAttachment) => void;
}) {
  if (!items.length) return null;
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      {items.map((a, i) =>
        a.contentType?.startsWith("image/") ? (
          <button
            key={`${a.name}-${i}`}
            type="button"
            onClick={() => onOpen(a)}
            className="group relative h-20 w-20 overflow-hidden rounded-lg border border-line bg-white text-left shadow-sm transition hover:border-terracotta"
            title={a.name || "View attachment"}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={a.dataUrl}
              alt={a.name || "attachment"}
              className="h-full w-full object-cover"
            />
            <span className="absolute inset-x-0 bottom-0 bg-ink/70 px-1 py-0.5 text-center text-[9px] uppercase tracking-wide text-cream opacity-0 transition group-hover:opacity-100">
              View
            </span>
          </button>
        ) : (
          <a
            key={`${a.name}-${i}`}
            href={a.dataUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-20 min-w-[5rem] items-center justify-center rounded-lg border border-line bg-white px-2 text-center text-xs text-terracotta underline"
          >
            {a.name || "File"}
          </a>
        ),
      )}
    </div>
  );
}

function AttachmentViewer({
  attachment,
  onClose,
}: {
  attachment: TicketAttachment | null;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!attachment) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [attachment, onClose]);

  if (!attachment) return null;

  return (
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center bg-ink/70 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={attachment.name || "Attachment"}
      onClick={onClose}
    >
      <div
        className="relative max-h-[90vh] max-w-[min(960px,100%)] overflow-auto rounded-xl bg-white p-3 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-2 flex items-center justify-between gap-3">
          <p className="truncate text-sm font-medium text-ink">
            {attachment.name || "Attachment"}
          </p>
          <button
            type="button"
            className="shrink-0 text-xs font-medium text-muted hover:text-ink"
            onClick={onClose}
          >
            Close
          </button>
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={attachment.dataUrl}
          alt={attachment.name || "attachment"}
          className="mx-auto max-h-[80vh] max-w-full object-contain"
        />
      </div>
    </div>
  );
}

function SupportPageInner() {
  const toast = useToast();
  const confirm = useConfirm();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user } = useAuth();
  const canAct = canPermission(user, "support");
  const canPayRefunds = canPermission(user, "finance");

  const [queue, setQueue] = useState<QueueId>(() =>
    queueFromParam(searchParams.get("view") || searchParams.get("queue")),
  );
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [statusCounts, setStatusCounts] = useState<Record<string, number>>({});
  const pageSize = 20;
  const [q, setQ] = useState(() => searchParams.get("q") || "");
  const [qDebounced, setQDebounced] = useState(() => searchParams.get("q") || "");
  const [marketId, setMarketId] = useState(
    () => searchParams.get("market") || "ALL",
  );
  const [markets, setMarkets] = useState<ApiMarket[]>([]);
  const [list, setList] = useState<SupportTicketAdmin[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(
    () => searchParams.get("ticket") || null,
  );
  const [detail, setDetail] = useState<SupportTicketAdmin | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [statusDraft, setStatusDraft] = useState("OPEN");
  const [statusNote, setStatusNote] = useState("");
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [linkedInwardId, setLinkedInwardId] = useState<string | null>(null);
  const [viewingAttachment, setViewingAttachment] =
    useState<TicketAttachment | null>(null);
  const skipClear = useRef(!!searchParams.get("ticket"));

  useEffect(() => {
    const t = setTimeout(() => setQDebounced(q), 250);
    return () => clearTimeout(t);
  }, [q]);

  useEffect(() => {
    setPage(1);
    if (skipClear.current) {
      skipClear.current = false;
      return;
    }
    setSelectedId(null);
    setDetail(null);
  }, [queue, statusFilter, qDebounced, marketId]);

  useEffect(() => {
    void consoleApi
      .listMarketsAdmin()
      .then(setMarkets)
      .catch(() => setMarkets([]));
  }, []);

  useEffect(() => {
    const view = searchParams.get("view") || searchParams.get("queue");
    if (view === "refunds" || view === "REFUND_REQUEST") {
      const ticket = searchParams.get("ticket");
      const href = ticket
        ? `/finance/refunds?ticket=${encodeURIComponent(ticket)}`
        : "/finance/refunds";
      router.replace(href);
    }
  }, [searchParams, router]);

  useEffect(() => {
    const next = queueFromParam(
      searchParams.get("view") || searchParams.get("queue"),
    );
    setQueue(next);
  }, [searchParams]);

  useEffect(() => {
    const qs = new URLSearchParams(searchParams.toString());
    const view = viewParamForQueue(queue);
    if (qs.get("view") === view && !qs.has("queue") && !qs.has("tab")) return;
    qs.set("view", view);
    qs.delete("queue");
    qs.delete("tab");
    const href = qs.toString()
      ? `/experience/support?${qs.toString()}`
      : "/experience/support";
    router.replace(href, { scroll: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queue]);

  useEffect(() => {
    const ticketId = searchParams.get("ticket");
    if (!ticketId) return;
    let cancelled = false;
    void (async () => {
      try {
        const t = await consoleApi.getSupportTicket(ticketId);
        if (cancelled) return;
        const qParam = searchParams.get("view") || searchParams.get("queue");
        skipClear.current = true;
        if (qParam) {
          setQueue(queueFromParam(qParam));
        } else if (t.category === "CANCEL_ORDER") {
          setQueue("CANCELS");
        } else if (t.type === "RETURN") {
          setQueue("RETURN");
        } else if (t.type === "REFUND_REQUEST") {
          router.replace(
            `/finance/refunds?ticket=${encodeURIComponent(t.id)}`,
          );
          return;
        } else {
          setQueue("SUPPORT");
        }
        setSelectedId(t.id);
      } catch (e) {
        if (!cancelled) toast.error((e as Error).message);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams.get("ticket")]);

  const loadList = useCallback((silent = false) => {
    if (!silent) setLoading(true);
    const qp = listParamsForQueue(queue);
    consoleApi
      .listSupportTickets({
        ...qp,
        ...(statusFilter === "ALL"
          ? {}
          : statusFilter === "OPEN"
            ? { statusIn: "OPEN,IN_PROGRESS" }
            : { status: statusFilter }),
        q: qDebounced || undefined,
        marketId: marketId !== "ALL" ? marketId : undefined,
        page,
        pageSize,
      })
      .then((res) => {
        setList(res.items);
        setTotal(res.total);
        setStatusCounts(res.statusCounts ?? {});
      })
      .catch((e) => toast.error((e as Error).message))
      .finally(() => setLoading(false));
  }, [queue, statusFilter, qDebounced, marketId, page, toast]);

  useEffect(() => {
    loadList();
  }, [loadList]);

  usePollingResource(() => loadList(true), {
    intervalMs: 20_000,
    immediate: false,
  });

  const typeTotal = Object.values(statusCounts).reduce((s, n) => s + n, 0);
  const pageCount = Math.max(1, Math.ceil(total / pageSize));

  const STATUS_CHIPS = [
    { id: "ALL", label: "All" },
    { id: "OPEN", label: "Open" },
    { id: "AWAITING_SHIPMENT", label: "Awaiting pickup" },
    { id: "RECEIVED", label: "Received" },
    { id: "RESOLVED", label: "Resolved" },
    { id: "REJECTED", label: "Rejected" },
  ] as const;

  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      setDetailLoading(false);
      setStatusNote("");
      setLinkedInwardId(null);
      return;
    }
    let cancelled = false;
    setDetailLoading(true);
    setDetail(null);
    setStatusNote("");
    setLinkedInwardId(null);
    setViewingAttachment(null);
    consoleApi
      .getSupportTicket(selectedId)
      .then(async (t) => {
        if (cancelled) return;
        setDetail(t);
        setStatusDraft(t.status);
        if (t.type === "RETURN") {
          try {
            const res = await consoleApi.listInwards({
              source: "RETURN",
              q: t.ticketNumber,
              pageSize: 5,
            });
            const hit =
              res.items.find((r) => r.supportTicketId === t.id) ||
              res.items[0];
            if (!cancelled && hit) setLinkedInwardId(hit.id);
          } catch {
            /* ignore */
          }
        }
      })
      .catch((e) => {
        if (!cancelled) toast.error((e as Error).message);
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedId, toast]);

  async function refreshDetail() {
    if (!selectedId) return;
    const t = await consoleApi.getSupportTicket(selectedId);
    setDetail(t);
    loadList();
  }

  async function run(key: string, action: () => Promise<unknown>) {
    setBusyKey(key);
    try {
      await action();
      await refreshDetail();
      toast.success("Updated");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <RequireRole permission="support">
      <div className="animate-fade-up">
        <PageHeader
          eyebrow="Operations"
          title="Support"
          description="Returns, cancel requests, and support tickets. QA for returns is on Inventory Inward; Owner pays refunds in Finance."
        />

        <Panel flush className="overflow-hidden">
          <Tabs
            className="px-2 sm:px-3"
            value={queue}
            onChange={(v) => setQueue(v as QueueId)}
            options={QUEUES.map((x) => ({
              value: x.id,
              label: x.label,
              count: x.id === queue && typeTotal > 0 ? typeTotal : undefined,
            }))}
          />

          <div className="sticky top-0 z-[1] border-b border-line bg-[var(--paper-deep)]/95 backdrop-blur-sm">
            <div className="flex flex-wrap items-center gap-2 px-3 py-2">
              <ListSearch
                value={q}
                onChange={setQ}
                placeholder="Ticket, order, email…"
              />
              <ListSelect
                label="Market"
                value={marketId}
                onChange={setMarketId}
                options={[
                  { value: "ALL", label: "All markets" },
                  ...markets.map((m) => ({
                    value: m.id,
                    label: `${m.name} (${m.currencyCode})`,
                  })),
                ]}
              />
              <ListSelect
                label="Status"
                value={statusFilter}
                onChange={setStatusFilter}
                options={STATUS_CHIPS.map((chip) => {
                  const count =
                    chip.id === "ALL"
                      ? typeTotal
                      : chip.id === "OPEN"
                        ? (statusCounts.OPEN ?? 0) +
                          (statusCounts.IN_PROGRESS ?? 0)
                        : statusCounts[chip.id] ?? 0;
                  return {
                    value: chip.id,
                    label: `${chip.label} (${count})`,
                  };
                })}
              />
            </div>
          </div>

          <div className="grid gap-0 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:divide-x lg:divide-line">
            <div className="min-h-[28rem]">
              <PanelLoaderStage
                loading={loading}
                loaderLabel="Loading tickets…"
                stageKey={`${queue}-${statusFilter}-${page}`}
                minHeight={360}
              >
                {list.length === 0 && !loading ? (
                  <p className="p-6 text-sm text-muted">No tickets in this queue.</p>
                ) : (
                  <ul className="divide-y divide-line">
                    {list.map((t) => (
                      <li
                        key={t.id}
                        className={
                          selectedId === t.id
                            ? "bg-[rgba(196,92,62,0.08)]"
                            : "hover:bg-[rgba(148,163,184,0.08)]"
                        }
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedId(t.id)}
                          className="block w-full px-4 py-3.5 text-left transition"
                        >
                          <div className="flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <p className="text-[11px] text-muted">{t.ticketNumber}</p>
                              <p className="mt-0.5 truncate text-sm font-medium text-ink">
                                {t.order.orderNumber} ·{" "}
                                {t.user.email || t.user.name || "Customer"}
                              </p>
                              <p className="mt-1 line-clamp-1 text-xs text-muted">
                                {t.message}
                              </p>
                              {t.market?.name ? (
                                <p className="mt-1 text-[10px] text-muted">
                                  {t.market.name}
                                </p>
                              ) : null}
                              {asAttachments(t.attachmentsJson).length > 0 ? (
                                <p className="mt-1 text-[10px] uppercase tracking-[0.1em] text-terracotta">
                                  {asAttachments(t.attachmentsJson).length} photo
                                  {asAttachments(t.attachmentsJson).length === 1
                                    ? ""
                                    : "s"}
                                </p>
                              ) : null}
                            </div>
                            <SoftBadge>{ticketStatusLabel(t.status)}</SoftBadge>
                          </div>
                        </button>
                        {t.inwardReceiptId ? (
                          <div className="px-4 pb-3">
                            <Link
                              href={inwardHref(t.inwardReceiptId)}
                              className="text-[11px] font-medium text-terracotta underline-offset-2 hover:underline"
                            >
                              Open inward
                            </Link>
                          </div>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                )}
              </PanelLoaderStage>
              {!loading && total > 0 ? (
                <div className="flex items-center justify-between gap-2 border-t border-line px-3 py-2">
                  <p className="text-[11px] text-muted">
                    {total} ticket{total === 1 ? "" : "s"} · page {page}/{pageCount}
                  </p>
                  <div className="flex gap-1">
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      Prev
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={page >= pageCount}
                      onClick={() => setPage((p) => Math.min(pageCount, p + 1))}
                    >
                      Next
                    </Button>
                  </div>
                </div>
              ) : null}
            </div>

            <div className="min-h-[28rem] border-t border-line p-4 lg:border-t-0">
              {detailLoading ? (
                <div
                  className="flex min-h-[20rem] items-center justify-center"
                  aria-busy="true"
                  aria-label="Loading ticket"
                >
                  <CircleLoader label="Loading ticket…" />
                </div>
              ) : !detail ? (
                <p className="text-sm text-muted">Select a ticket.</p>
              ) : (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-[10px] font-medium uppercase tracking-[0.14em] text-muted">
                        {detail.ticketNumber} · {ticketTypeLabel(detail)}
                      </p>
                      <h2 className="mt-1 text-lg font-semibold tracking-tight text-ink">
                        {detail.order.orderNumber}
                      </h2>
                      <p className="text-sm text-muted">
                        {detail.user.email} · {formatDate(detail.createdAt)}
                      </p>
                    </div>
                    <Link
                      href={`/orders/${detail.order.id}`}
                      className="interactive text-xs font-medium text-terracotta hover:underline"
                    >
                      Open order
                    </Link>
                  </div>

              {(detail.market?.name ||
                detail.reverseFeePaise != null ||
                detail.returnLabelAwb ||
                (detail.rvpStatus && detail.rvpStatus !== "NONE") ||
                detail.user.serialReturner ||
                (detail.refundBreakup?.restockingFeePaise ?? 0) > 0) && (
                <div className="flex flex-wrap gap-1.5">
                  {detail.market?.name ? (
                    <SoftBadge>{detail.market.name}</SoftBadge>
                  ) : null}
                  {detail.user.serialReturner ? (
                    <SoftBadge>Serial returner</SoftBadge>
                  ) : null}
                  {detail.reverseFeePaise != null &&
                  detail.reverseFeePaise > 0 ? (
                    <SoftBadge>
                      Reverse fee{" "}
                      {formatMoney(
                        detail.reverseFeePaise / 100,
                        detail.order.presentmentCurrency || "INR",
                      )}
                    </SoftBadge>
                  ) : null}
                  {(detail.refundBreakup?.restockingFeePaise ?? 0) > 0 ? (
                    <SoftBadge>
                      Restocking{" "}
                      {formatMoney(
                        (detail.refundBreakup?.restockingFeePaise ?? 0) / 100,
                        detail.order.presentmentCurrency || "INR",
                      )}
                    </SoftBadge>
                  ) : null}
                  {detail.refundBreakup?.refundDuties ? (
                    <SoftBadge>Duties flag (not in refund math)</SoftBadge>
                  ) : null}
                  {detail.returnLabelAwb ? (
                    <SoftBadge>
                      {detail.returnLabelAwb.startsWith("SELF-")
                        ? `Self-ship ${detail.returnLabelAwb}`
                        : `AWB ${detail.returnLabelAwb}`}
                    </SoftBadge>
                  ) : null}
                  {detail.rvpStatus && detail.rvpStatus !== "NONE" ? (
                    <SoftBadge
                      tone={
                        detail.rvpStatus === "FAILED"
                          ? "gold"
                          : detail.rvpStatus === "DELIVERED_TO_WAREHOUSE"
                            ? "olive"
                            : undefined
                      }
                    >
                      Reverse {detail.rvpStatus.replace(/_/g, " ").toLowerCase()}
                    </SoftBadge>
                  ) : null}
                </div>
              )}

              {detail.returnReason ? (
                <p className="text-sm text-ink">
                  Reason:{" "}
                  <span className="font-medium">
                    {detail.returnReason.replace(/_/g, " ")}
                  </span>
                </p>
              ) : null}
              {detail.returnReason === "WANT_EXCHANGE" ||
              detail.returnReason === "SIZE_FIT" ? (
                <p className="text-sm text-muted">
                  We do not exchange. Process as a return and refund. The
                  customer can buy a different size as a new order. Editions
                  are not remade.
                </p>
              ) : null}
              {detail.shipByAt ? (
                <p className="text-sm text-terracotta">
                  Ship by {formatDate(detail.shipByAt)}
                </p>
              ) : null}
              {detail.refundAmountPaise != null ? (
                <div className="rounded-lg border border-line/70 bg-cream/40 px-3 py-2 text-sm">
                  <p className="font-medium text-ink">
                    Refund:{" "}
                    {formatMoney(
                      detail.refundAmountPaise / 100,
                      detail.order.presentmentCurrency || "INR",
                    )}
                  </p>
                  {detail.refundBreakup ? (
                    <ul className="mt-1.5 space-y-0.5 text-xs text-muted tabular-nums">
                      <li>
                        Items{" "}
                        {formatMoney(
                          (detail.refundBreakup.merchandiseGrossPaise ?? 0) /
                            100,
                          detail.order.presentmentCurrency || "INR",
                        )}
                      </li>
                      {(detail.refundBreakup.discountSharePaise ?? 0) > 0 ? (
                        <li>
                          Coupon
                          {detail.refundBreakup.couponCode
                            ? ` (${detail.refundBreakup.couponCode})`
                            : ""}{" "}
                          −
                          {formatMoney(
                            (detail.refundBreakup.discountSharePaise ?? 0) /
                              100,
                            detail.order.presentmentCurrency || "INR",
                          )}
                        </li>
                      ) : null}
                      {(detail.refundBreakup.shippingPaise ?? 0) > 0 ? (
                        <li>
                          Delivery{" "}
                          {formatMoney(
                            (detail.refundBreakup.shippingPaise ?? 0) / 100,
                            detail.order.presentmentCurrency || "INR",
                          )}
                        </li>
                      ) : null}
                      {(detail.refundBreakup.reverseFeePaise ??
                        detail.reverseFeePaise ??
                        0) > 0 ? (
                        <li>
                          Reverse fee −
                          {formatMoney(
                            (detail.refundBreakup.reverseFeePaise ??
                              detail.reverseFeePaise ??
                              0) / 100,
                            detail.order.presentmentCurrency || "INR",
                          )}
                        </li>
                      ) : null}
                    </ul>
                  ) : null}
                </div>
              ) : null}

              {(() => {
                const ticketAtts = asAttachments(detail.attachmentsJson);
                return (
                  <>
                    {ticketAtts.length > 0 ? (
                      <div>
                        <p className="text-[10px] font-medium uppercase tracking-[0.14em] text-muted">
                          Customer attachments
                        </p>
                        <AttachmentGallery
                          items={ticketAtts}
                          onOpen={setViewingAttachment}
                        />
                      </div>
                    ) : null}

                    <div className="console-scroll max-h-64 space-y-3 overflow-y-auto rounded-xl bg-[rgba(148,163,184,0.08)] p-3.5">
                      {detail.messages.map((m, idx) => (
                        <div key={m.id} className="text-sm">
                          <p className="text-[10px] uppercase tracking-wide text-muted">
                            {m.authorKind} · {formatDate(m.createdAt)}
                            {m.emailedAt ? " · emailed" : ""}
                          </p>
                          <p className="mt-0.5 whitespace-pre-wrap text-ink">
                            {m.body}
                          </p>
                          <AttachmentGallery
                            items={messageAttachments(
                              ticketAtts,
                              asAttachments(m.attachmentsJson),
                              idx,
                            )}
                            onOpen={setViewingAttachment}
                          />
                        </div>
                      ))}
                    </div>
                  </>
                );
              })()}

              {detail.type === "RETURN" ? (
                <ReturnTicketStepper detail={detail} />
              ) : null}

              {canAct ? (
                <div className="space-y-3 border-t border-line pt-3">
                  {detail.type === "SUPPORT" &&
                  detail.category !== "CANCEL_ORDER" ? (
                    <>
                      <p className="text-xs text-muted">
                        Status emails the customer. Optional note is included.
                      </p>
                      <label className="block">
                        <span className="mb-1 block text-xs font-medium text-muted">
                          Status
                        </span>
                        <ListSelect
                          className="w-full"
                          value={statusDraft}
                          onChange={setStatusDraft}
                          options={["OPEN", "RESOLVED", "REJECTED"].map(
                            (s) => ({
                              value: s,
                              label: ticketStatusLabel(s),
                            }),
                          )}
                        />
                      </label>
                      <label className="block">
                        <span className="mb-1 block text-xs font-medium text-muted">
                          Note to customer (optional)
                        </span>
                        <textarea
                          className="field min-h-[4.5rem]"
                          value={statusNote}
                          onChange={(e) => setStatusNote(e.target.value)}
                          placeholder="Included in the status email"
                        />
                      </label>
                      <Button
                        size="sm"
                        loading={busyKey === "status"}
                        disabled={
                          !!busyKey ||
                          (statusDraft === detail.status && !statusNote.trim())
                        }
                        onClick={() =>
                          void run("status", async () => {
                            await consoleApi.updateSupportTicketStatus(
                              detail.id,
                              {
                                status: statusDraft,
                                note: statusNote.trim() || undefined,
                              },
                            );
                            setStatusNote("");
                            toast.success("Status updated · customer emailed");
                          })
                        }
                      >
                        Update status
                      </Button>
                    </>
                  ) : (
                    <p className="text-xs text-muted">
                      Status moves with the actions below. Courier pickup is
                      tracked on the AWB, not as a second ticket status.
                    </p>
                  )}

                  {detail.category === "CANCEL_ORDER" &&
                  (detail.status === "OPEN" ||
                    detail.status === "IN_PROGRESS") ? (
                    <Button
                      size="sm"
                      loading={busyKey === "confirm-cancel"}
                      disabled={!!busyKey && busyKey !== "confirm-cancel"}
                      onClick={() =>
                        void (async () => {
                          const ok = await confirm({
                            title: "Confirm cancel?",
                            description:
                              "Cancels the order and opens a refund request for Finance. No Razorpay payout runs here.",
                            confirmLabel: "Confirm cancel",
                            tone: "danger",
                          });
                          if (!ok || ok === "alt") return;
                          await run("confirm-cancel", () =>
                            consoleApi.confirmCancelTicket(detail.id),
                          );
                        })()
                      }
                    >
                      Confirm cancel
                    </Button>
                  ) : null}

                  {detail.type === "RETURN" &&
                  (detail.status === "OPEN" || detail.status === "IN_PROGRESS") ? (
                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        loading={busyKey === "approve"}
                        disabled={!!busyKey && busyKey !== "approve"}
                        onClick={() =>
                          void run("approve", () =>
                            consoleApi.approveReturn(detail.id),
                          )
                        }
                      >
                        Approve return
                      </Button>
                      <div className="flex flex-1 gap-2">
                        <input
                          className="field"
                          placeholder="Reject reason"
                          value={rejectReason}
                          onChange={(e) => setRejectReason(e.target.value)}
                        />
                        <Button
                          size="sm"
                          variant="ghost"
                          loading={busyKey === "reject"}
                          disabled={
                            rejectReason.trim().length < 3 ||
                            (!!busyKey && busyKey !== "reject")
                          }
                          onClick={() =>
                            void run("reject", async () => {
                              await consoleApi.rejectSupportTicket(
                                detail.id,
                                rejectReason.trim(),
                              );
                              setRejectReason("");
                            })
                          }
                        >
                          Reject
                        </Button>
                      </div>
                    </div>
                  ) : null}

                  {detail.type === "RETURN" &&
                  detail.status === "AWAITING_SHIPMENT" ? (
                    <div className="flex flex-wrap gap-2">
                      {!detail.returnLabelAwb ||
                      detail.returnLabelAwb.startsWith("SELF-") ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          loading={busyKey === "label"}
                          disabled={!!busyKey && busyKey !== "label"}
                          onClick={() =>
                            void run("label", () =>
                              consoleApi.issueReturnLabel(detail.id),
                            )
                          }
                        >
                          {detail.returnLabelAwb?.startsWith("SELF-")
                            ? "Resend self-ship instructions"
                            : "Issue prepaid return label"}
                        </Button>
                      ) : detail.returnLabelAwb ? (
                        <SoftBadge>
                          Label {detail.returnLabelAwb}
                        </SoftBadge>
                      ) : null}
                      <Button
                        size="sm"
                        loading={busyKey === "received"}
                        disabled={!!busyKey && busyKey !== "received"}
                        onClick={() =>
                          void run("received", () =>
                            consoleApi.markReturnReceived(detail.id),
                          )
                        }
                      >
                        Mark received
                      </Button>
                    </div>
                  ) : null}

                  {detail.type === "RETURN" &&
                  (detail.status === "RECEIVED" ||
                    detail.status === "RESOLVED" ||
                    !!detail.receivedAt) ? (
                    <div className="rounded-lg border border-line bg-[rgba(148,163,184,0.08)] px-3 py-2 text-xs text-muted">
                      <p>
                        QA is on Inventory Inward — complete pass/fail there
                        before return refunds appear in Finance.
                      </p>
                      <Link
                        href={
                          detail.inwardReceiptId || linkedInwardId
                            ? inwardHref(
                                detail.inwardReceiptId || linkedInwardId || "",
                              )
                            : "/inventory?view=inward"
                        }
                        className="mt-1 inline-block font-medium text-terracotta underline-offset-2 hover:underline"
                      >
                        Open inward
                      </Link>
                    </div>
                  ) : null}

                  {detail.type === "RETURN" && detail.relatedRefundTicket ? (
                    <div className="rounded-lg border border-line bg-[rgba(148,163,184,0.08)] px-3 py-2 text-xs text-muted">
                      <p>
                        Finance refund {detail.relatedRefundTicket.ticketNumber}{" "}
                        · {ticketStatusLabel(detail.relatedRefundTicket.status)}
                      </p>
                      <Link
                        href={`/finance/refunds?ticket=${encodeURIComponent(detail.relatedRefundTicket.id)}`}
                        className="mt-1 inline-block font-medium text-terracotta underline-offset-2 hover:underline"
                      >
                        Open refund
                      </Link>
                    </div>
                  ) : null}

                  {detail.type === "REFUND_REQUEST" &&
                  detail.status !== "RESOLVED" &&
                  detail.status !== "CLOSED" &&
                  detail.status !== "REJECTED" ? (
                    <div className="rounded-lg border border-line bg-[rgba(148,163,184,0.08)] px-3 py-2 text-xs text-muted">
                      <p>
                        {canPayRefunds ? (
                          <>
                            Money payout is handled in{" "}
                            <Link
                              href="/finance/refunds"
                              className="font-medium text-terracotta underline-offset-2 hover:underline"
                            >
                              Finance → Refunds
                            </Link>
                            . After it is paid, the ticket becomes Resolved —
                            then close it here.
                          </>
                        ) : (
                          <>
                            Owner pays this refund in Finance. After payout the
                            ticket becomes Resolved — then close it here.
                          </>
                        )}
                      </p>
                    </div>
                  ) : null}

                  {detail.type === "REFUND_REQUEST" &&
                  detail.status === "RESOLVED" &&
                  canAct ? (
                    <Button
                      size="sm"
                      loading={busyKey === "close-refund"}
                      disabled={!!busyKey && busyKey !== "close-refund"}
                      onClick={() =>
                        void run("close-refund", () =>
                          consoleApi.updateSupportTicketStatus(detail.id, {
                            status: "CLOSED",
                            note: "Closed by Support after Finance payout",
                          }),
                        )
                      }
                    >
                      Close ticket
                    </Button>
                  ) : null}
                </div>
              ) : (
                <p className="text-xs text-muted">View only.</p>
              )}
            </div>
              )}
            </div>
          </div>
        </Panel>
        <AttachmentViewer
          attachment={viewingAttachment}
          onClose={() => setViewingAttachment(null)}
        />
      </div>
    </RequireRole>
  );
}

export default function SupportPage() {
  return (
    <Suspense
      fallback={
        <SectionLoader label="Loading support…" minHeightClass="min-h-[480px]" />
      }
    >
      <SupportPageInner />
    </Suspense>
  );
}
