"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { RequireRole } from "@/components/require-role";
import { ListSearch, ListSelect } from "@/components/list-controls";
import {
  Button,
  PageHeader,
  Panel,
  SegmentedControl,
  SoftBadge,
  TableSkeleton,
} from "@/components/ui-kit";
import { useToast } from "@/components/toast";
import { consoleApi, type SupportTicketAdmin } from "@/lib/api";
import { formatDate, formatINR } from "@/lib/mock-data";
import { useAuth } from "@/components/auth-provider";

const QUEUES = [
  { id: "RETURN", label: "Returns" },
  { id: "REFUND_REQUEST", label: "Refunds" },
  { id: "SUPPORT", label: "Other" },
] as const;

export default function SupportPage() {
  const toast = useToast();
  const { user } = useAuth();
  const canAct = user?.role === "OWNER" || user?.role === "ADMIN" || user?.role === "OPS";
  const canMoney = user?.role === "OWNER" || user?.role === "ADMIN";

  const [queue, setQueue] = useState<(typeof QUEUES)[number]["id"]>("RETURN");
  const [q, setQ] = useState("");
  const [qDebounced, setQDebounced] = useState("");
  const [list, setList] = useState<SupportTicketAdmin[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<SupportTicketAdmin | null>(null);
  const [reply, setReply] = useState("");
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [disposition, setDisposition] = useState("RESTOCK");

  useEffect(() => {
    const t = setTimeout(() => setQDebounced(q), 250);
    return () => clearTimeout(t);
  }, [q]);

  const loadList = useCallback(() => {
    setLoading(true);
    consoleApi
      .listSupportTickets({
        type: queue,
        q: qDebounced || undefined,
        pageSize: 50,
      })
      .then((res) => {
        setList(res.items);
        if (selectedId && !res.items.some((i) => i.id === selectedId)) {
          setSelectedId(null);
          setDetail(null);
        }
      })
      .catch((e) => toast.error((e as Error).message))
      .finally(() => setLoading(false));
  }, [queue, qDebounced, selectedId, toast]);

  useEffect(() => {
    loadList();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queue, qDebounced]);

  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      return;
    }
    consoleApi
      .getSupportTicket(selectedId)
      .then(setDetail)
      .catch((e) => toast.error((e as Error).message));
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
        description="Returns, refunds, and customer tickets."
      />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SegmentedControl
          value={queue}
          onChange={(v) => setQueue(v as typeof queue)}
          options={QUEUES.map((x) => ({ value: x.id, label: x.label }))}
        />
        <div className="min-w-[200px] flex-1">
          <ListSearch value={q} onChange={setQ} placeholder="Ticket, order, email…" />
        </div>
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
                      </div>
                      <SoftBadge>{t.status.replace(/_/g, " ")}</SoftBadge>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel className="min-h-[28rem]">
          {!detail ? (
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
                <p className="text-sm text-ink">
                  Refund amount: {formatINR(detail.refundAmountPaise)}
                </p>
              ) : null}

              <div className="console-scroll max-h-64 space-y-3 overflow-y-auto rounded-xl bg-[rgba(148,163,184,0.08)] p-3.5">
                {detail.messages.map((m) => (
                  <div key={m.id} className="text-sm">
                    <p className="text-[10px] uppercase tracking-wide text-muted">
                      {m.authorKind} · {formatDate(m.createdAt)}
                      {m.emailedAt ? " · emailed" : ""}
                    </p>
                    <p className="mt-0.5 whitespace-pre-wrap text-ink">{m.body}</p>
                    {Array.isArray(m.attachmentsJson) &&
                    m.attachmentsJson.length > 0 ? (
                      <div className="mt-2 flex flex-wrap gap-2">
                        {m.attachmentsJson.map((a, i) =>
                          a.contentType?.startsWith("image/") && a.dataUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              key={`${m.id}-${i}`}
                              src={a.dataUrl}
                              alt={a.name || "attachment"}
                              className="h-16 w-16 rounded-lg object-cover shadow-sm"
                            />
                          ) : (
                            <a
                              key={`${m.id}-${i}`}
                              href={a.dataUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="text-xs text-terracotta underline"
                            >
                              {a.name || "Attachment"}
                            </a>
                          ),
                        )}
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>

              {canAct ? (
                <div className="space-y-3 border-t border-line pt-3">
                  <label className="block">
                    <span className="mb-1 block text-xs font-medium text-muted">
                      Email reply to customer
                    </span>
                    <textarea
                      className="field min-h-[4.5rem]"
                      value={reply}
                      onChange={(e) => setReply(e.target.value)}
                    />
                  </label>
                  <Button
                    size="sm"
                    loading={busyKey === "reply"}
                    disabled={!reply.trim() || !!busyKey}
                    onClick={() =>
                      void run("reply", async () => {
                        await consoleApi.replySupportTicket(
                          detail.id,
                          reply.trim(),
                          { sendEmail: true },
                        );
                        setReply("");
                        toast.success("Reply emailed");
                      })
                    }
                  >
                    Send email reply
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
                    canMoney ? (
                      <Button
                        size="sm"
                        loading={busyKey === "refund"}
                        disabled={!!busyKey && busyKey !== "refund"}
                        onClick={() =>
                          void run("refund", () =>
                            consoleApi.approveRefund(detail.id),
                          )
                        }
                      >
                        Approve refund (Razorpay)
                      </Button>
                    ) : (
                      <p className="text-xs text-muted">
                        OWNER/ADMIN required to approve money.
                      </p>
                    )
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
