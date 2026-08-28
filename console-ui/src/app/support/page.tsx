"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { RequireRole } from "@/components/require-role";
import { ListSearch, ListSelect } from "@/components/list-controls";
import {
  Button,
  FormSkeleton,
  PageHeader,
  Panel,
  SegmentedControl,
  SoftBadge,
  TableSkeleton,
} from "@/components/ui-kit";
import { useToast } from "@/components/toast";
import { useConfirm } from "@/components/confirm-dialog";
import { consoleApi, type SupportTicketAdmin } from "@/lib/api";
import { formatDate, formatINR } from "@/lib/mock-data";
import { useAuth } from "@/components/auth-provider";

const QUEUES = [
  { id: "RETURN", label: "Returns" },
  { id: "REFUND_REQUEST", label: "Refunds" },
  { id: "SUPPORT", label: "Other" },
] as const;

const SUPPORT_STATUSES = [
  "OPEN",
  "IN_PROGRESS",
  "RESOLVED",
  "CLOSED",
  "REJECTED",
] as const;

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
    // First message usually mirrors ticket.attachmentsJson — show once via ticket gallery.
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

export default function SupportPage() {
  const toast = useToast();
  const confirm = useConfirm();
  const searchParams = useSearchParams();
  const { user } = useAuth();
  const canAct = user?.role === "OWNER" || user?.role === "ADMIN" || user?.role === "OPS";
  const canPayRefunds = user?.role === "OWNER";

  const [queue, setQueue] = useState<(typeof QUEUES)[number]["id"]>("RETURN");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [statusCounts, setStatusCounts] = useState<Record<string, number>>({});
  const pageSize = 20;
  const [q, setQ] = useState(() => searchParams.get("q") || "");
  const [qDebounced, setQDebounced] = useState(() => searchParams.get("q") || "");
  const [list, setList] = useState<SupportTicketAdmin[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<SupportTicketAdmin | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [statusDraft, setStatusDraft] = useState("OPEN");
  const [statusNote, setStatusNote] = useState("");
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [disposition, setDisposition] = useState("RESTOCK");
  const [viewingAttachment, setViewingAttachment] =
    useState<TicketAttachment | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setQDebounced(q), 250);
    return () => clearTimeout(t);
  }, [q]);

  useEffect(() => {
    setPage(1);
    setSelectedId(null);
    setDetail(null);
  }, [queue, statusFilter, qDebounced]);

  const loadList = useCallback(() => {
    setLoading(true);
    consoleApi
      .listSupportTickets({
        type: queue,
        status: statusFilter === "ALL" ? undefined : statusFilter,
        q: qDebounced || undefined,
        page,
        pageSize,
      })
      .then((res) => {
        setList(res.items);
        setTotal(res.total);
        setStatusCounts(res.statusCounts ?? {});
        if (selectedId && !res.items.some((i) => i.id === selectedId)) {
          setSelectedId(null);
          setDetail(null);
        }
      })
      .catch((e) => toast.error((e as Error).message))
      .finally(() => setLoading(false));
  }, [queue, statusFilter, qDebounced, page, selectedId, toast]);

  useEffect(() => {
    loadList();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queue, statusFilter, qDebounced, page]);

  const typeTotal = Object.values(statusCounts).reduce((s, n) => s + n, 0);
  const pageCount = Math.max(1, Math.ceil(total / pageSize));

  const STATUS_CHIPS = [
    { id: "ALL", label: "All" },
    { id: "OPEN", label: "Open" },
    { id: "IN_PROGRESS", label: "Processing" },
    { id: "RESOLVED", label: "Resolved" },
    { id: "CLOSED", label: "Closed" },
    { id: "REJECTED", label: "Rejected" },
  ] as const;

  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      setDetailLoading(false);
      setStatusNote("");
      return;
    }
    let cancelled = false;
    setDetailLoading(true);
    setDetail(null);
    setStatusNote("");
    setViewingAttachment(null);
    consoleApi
      .getSupportTicket(selectedId)
      .then((t) => {
        if (!cancelled) {
          setDetail(t);
          setStatusDraft(t.status);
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
    <RequireRole roles={["OWNER", "ADMIN", "OPS", "VIEWER"]}>
      <PageHeader
        eyebrow="Operations"
        title="Support"
        description="Returns and support tickets. Owner pays refunds in Finance; here you review and close tickets."
      />

      <div className="mb-3 flex flex-wrap items-center gap-3">
        <SegmentedControl
          value={queue}
          onChange={(v) => setQueue(v as typeof queue)}
          options={QUEUES.map((x) => ({
            value: x.id,
            label:
              x.id === queue && typeTotal > 0
                ? `${x.label} (${typeTotal})`
                : x.label,
          }))}
        />
        <div className="min-w-[200px] flex-1">
          <ListSearch value={q} onChange={setQ} placeholder="Ticket, order, email…" />
        </div>
      </div>

      <div className="mb-4 flex flex-wrap gap-1.5">
        {STATUS_CHIPS.map((chip) => {
          const count =
            chip.id === "ALL"
              ? typeTotal
              : statusCounts[chip.id] ?? 0;
          const active = statusFilter === chip.id;
          return (
            <button
              key={chip.id}
              type="button"
              onClick={() => setStatusFilter(chip.id)}
              className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
                active
                  ? "bg-ink text-cream"
                  : "bg-[rgba(148,163,184,0.12)] text-ink/70 hover:bg-[rgba(148,163,184,0.2)]"
              }`}
            >
              {chip.label}
              <span className="ml-1 tabular-nums opacity-80">{count}</span>
            </button>
          );
        })}
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <Panel flush className="min-h-[28rem] overflow-hidden !p-0">
          {loading ? (
            <TableSkeleton rows={6} />
          ) : list.length === 0 ? (
            <p className="p-6 text-sm text-muted">No tickets in this queue.</p>
          ) : (
            <ul className="divide-y divide-line">
              {list.map((t) => (
                <li key={t.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedId(t.id)}
                    className={`block w-full px-4 py-3.5 text-left transition ${
                      selectedId === t.id
                        ? "bg-[rgba(196,92,62,0.08)]"
                        : "hover:bg-[rgba(148,163,184,0.08)]"
                    }`}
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
                        {asAttachments(t.attachmentsJson).length > 0 ? (
                          <p className="mt-1 text-[10px] uppercase tracking-[0.1em] text-terracotta">
                            {asAttachments(t.attachmentsJson).length} photo
                            {asAttachments(t.attachmentsJson).length === 1
                              ? ""
                              : "s"}
                          </p>
                        ) : null}
                      </div>
                      <SoftBadge>{t.status.replace(/_/g, " ")}</SoftBadge>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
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
        </Panel>

        <Panel className="min-h-[28rem]">
          {detailLoading ? (
            <div className="space-y-4" aria-busy="true" aria-label="Loading ticket">
              <FormSkeleton rows={6} />
            </div>
          ) : !detail ? (
            <p className="text-sm text-muted">Select a ticket.</p>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-[10px] font-medium uppercase tracking-[0.14em] text-muted">
                    {detail.ticketNumber} · {detail.type.replace(/_/g, " ")}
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

              {detail.returnReason ? (
                <p className="text-sm text-ink">
                  Reason:{" "}
                  <span className="font-medium">
                    {detail.returnReason.replace(/_/g, " ")}
                  </span>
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
                    Refund: {formatINR(detail.refundAmountPaise / 100)}
                  </p>
                  {detail.refundBreakup ? (
                    <ul className="mt-1.5 space-y-0.5 text-xs text-muted tabular-nums">
                      <li>
                        Items{" "}
                        {formatINR(
                          (detail.refundBreakup.merchandiseGrossPaise ?? 0) /
                            100,
                        )}
                      </li>
                      {(detail.refundBreakup.discountSharePaise ?? 0) > 0 ? (
                        <li>
                          Coupon
                          {detail.refundBreakup.couponCode
                            ? ` (${detail.refundBreakup.couponCode})`
                            : ""}{" "}
                          −
                          {formatINR(
                            (detail.refundBreakup.discountSharePaise ?? 0) /
                              100,
                          )}
                        </li>
                      ) : null}
                      {(detail.refundBreakup.shippingPaise ?? 0) > 0 ? (
                        <li>
                          Delivery{" "}
                          {formatINR(
                            (detail.refundBreakup.shippingPaise ?? 0) / 100,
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

              <AttachmentViewer
                attachment={viewingAttachment}
                onClose={() => setViewingAttachment(null)}
              />

              {canAct ? (
                <div className="space-y-3 border-t border-line pt-3">
                  <p className="text-xs text-muted">
                    Update status to email the customer. Optional note is included
                    in that email. Use return/refund actions below for RMA steps.
                  </p>
                  <label className="block">
                    <span className="mb-1 block text-xs font-medium text-muted">
                      Status
                    </span>
                    <ListSelect
                      className="w-full"
                      value={statusDraft}
                      onChange={setStatusDraft}
                      options={(detail.type === "SUPPORT" ||
                      detail.type === "REFUND_REQUEST"
                        ? SUPPORT_STATUSES
                        : [
                            ...SUPPORT_STATUSES,
                            "AWAITING_SHIPMENT",
                            "RECEIVED",
                          ]
                      ).map((s) => ({
                        value: s,
                        label: s.replace(/_/g, " "),
                      }))}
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
                      placeholder="Included in the status email…"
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
                        await consoleApi.updateSupportTicketStatus(detail.id, {
                          status: statusDraft,
                          note: statusNote.trim() || undefined,
                        });
                        setStatusNote("");
                        toast.success("Status updated · customer emailed");
                      })
                    }
                  >
                    Update status
                  </Button>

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
                      {!detail.returnLabelAwb ? (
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
                          Issue prepaid return label
                        </Button>
                      ) : (
                        <SoftBadge>
                          Label {detail.returnLabelAwb}
                        </SoftBadge>
                      )}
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

                  {detail.type === "RETURN" && detail.status === "RECEIVED" ? (
                    <div className="flex flex-wrap items-end gap-2">
                      <label className="block">
                        <span className="mb-1 block text-xs text-muted">
                          Disposition
                        </span>
                        <ListSelect
                          className="w-full min-w-[180px]"
                          value={disposition}
                          onChange={setDisposition}
                          options={[
                            { value: "RESTOCK", label: "Restock" },
                            { value: "DAMAGED", label: "Damaged" },
                            {
                              value: "REJECTED",
                              label: "Rejected (no refund)",
                            },
                          ]}
                        />
                      </label>
                      <Button
                        size="sm"
                        loading={busyKey === "inspect"}
                        disabled={!!busyKey && busyKey !== "inspect"}
                        onClick={() =>
                          void run("inspect", () =>
                            consoleApi.inspectReturn(detail.id, {
                              disposition,
                            }),
                          )
                        }
                      >
                        Complete inspection
                      </Button>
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
        </Panel>
      </div>
    </RequireRole>
  );
}
