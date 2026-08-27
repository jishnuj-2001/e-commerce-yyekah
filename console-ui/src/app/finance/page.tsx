"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip as ReTooltip,
  XAxis,
  YAxis,
} from "recharts";
import { RequireRole } from "@/components/require-role";
import { DateRangePicker } from "@/components/date-range-picker";
import {
  Button,
  FieldLabel,
  PageHeader,
  Panel,
  PanelHeader,
  SegmentedControl,
  SoftBadge,
  StatTile,
  EmptyState,
  TableSkeleton,
  FormSkeleton,
} from "@/components/ui-kit";
import { useToast } from "@/components/toast";
import { useConfirm } from "@/components/confirm-dialog";
import { OrderFulfillmentPacksPanel } from "@/components/order-fulfillment-packs";
import {
  consoleApi,
  type ApiOrder,
  type FinanceExpense,
  type FinanceLedgerEntry,
  type FinanceReport,
  type SupportTicketAdmin,
} from "@/lib/api";
import { rangeForPreset, type DatePreset } from "@/lib/date-range";
import { formatDate, formatINR } from "@/lib/mock-data";

const TABS = [
  { value: "overview", label: "Overview" },
  { value: "tax", label: "GST" },
  { value: "refunds", label: "Refunds" },
  { value: "expenses", label: "Expenses" },
  { value: "ledger", label: "Ledger" },
] as const;

function csvEscape(v: string | number) {
  const s = String(v);
  if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function downloadCsv(filename: string, rows: string[][]) {
  const body = rows.map((r) => r.map(csvEscape).join(",")).join("\n");
  const blob = new Blob([body], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export default function FinancePage() {
  const toast = useToast();
  const confirm = useConfirm();
  const [tab, setTab] = useState<(typeof TABS)[number]["value"]>("overview");
  const [preset, setPreset] = useState<DatePreset>("30");
  const [applied, setApplied] = useState(() => rangeForPreset("30"));
  const [report, setReport] = useState<FinanceReport | null>(null);
  const [overview, setOverview] = useState({
    inPaise: 0,
    outPaise: 0,
    netPaise: 0,
  });
  const [ledger, setLedger] = useState<FinanceLedgerEntry[]>([]);
  const [expenses, setExpenses] = useState<FinanceExpense[]>([]);
  const [pendingRefunds, setPendingRefunds] = useState<SupportTicketAdmin[]>(
    [],
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [ticket, setTicket] = useState<SupportTicketAdmin | null>(null);
  const [order, setOrder] = useState<ApiOrder | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [amountRupees, setAmountRupees] = useState("");
  const [note, setNote] = useState("");
  const [rejectNote, setRejectNote] = useState("");

  async function reloadList() {
    const [ov, led, exp, refunds, rep] = await Promise.all([
      consoleApi.financeOverview({ from: applied.from, to: applied.to }),
      consoleApi.financeLedger({ pageSize: 40, from: applied.from, to: applied.to }),
      consoleApi.listExpenses({ pageSize: 40 }),
      consoleApi.listSupportTickets({
        type: "REFUND_REQUEST",
        pageSize: 50,
      }),
      consoleApi.financeReport({ from: applied.from, to: applied.to }),
    ]);
    setOverview(ov);
    setLedger(led.items);
    setExpenses(exp.items);
    setReport(rep);
    const pending = refunds.items.filter(
      (t) => t.status === "OPEN" || t.status === "IN_PROGRESS",
    );
    setPendingRefunds(pending);
    return pending;
  }

  async function reload() {
    setLoading(true);
    try {
      const pending = await reloadList();
      if (selectedId && !pending.some((t) => t.id === selectedId)) {
        setSelectedId(pending[0]?.id ?? null);
      } else if (!selectedId && pending[0]) {
        setSelectedId(pending[0].id);
      }
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [applied.from, applied.to]);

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

  async function submitExpense() {
    const rupees = Number(amountRupees);
    if (!title.trim() || !Number.isFinite(rupees) || rupees <= 0) {
      toast.error("Enter a title and amount");
      return;
    }
    setBusyKey("submit");
    try {
      await consoleApi.submitExpense({
        title: title.trim(),
        amountPaise: Math.round(rupees * 100),
        note: note.trim() || undefined,
      });
      setTitle("");
      setAmountRupees("");
      setNote("");
      await reloadList();
      toast.success("Expense submitted");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusyKey(null);
    }
  }

  const amt = ticket?.refundAmountPaise ?? 0;
  const breakup = ticket?.refundBreakup;

  const tax = report?.tax;
  const chartData =
    report?.series.map((s) => ({
      date: s.date.slice(5),
      in: s.inPaise / 100,
      out: s.outPaise / 100,
      sales: s.salesPaise / 100,
    })) ?? [];

  return (
    <RequireRole roles={["OWNER"]}>
      <PageHeader
        eyebrow="Owner"
        title="Finance"
        description="Cash in/out, GST summary for your CA, expenses, and refund payouts. This is not a GSTR filing tool."
      />

      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <SegmentedControl
          options={[...TABS]}
          value={tab}
          onChange={(v) => setTab(v as (typeof TABS)[number]["value"])}
        />
        <DateRangePicker
          from={applied.from}
          to={applied.to}
          preset={preset}
          onPreset={(next, range) => {
            setPreset(next);
            setApplied(range);
          }}
          onApply={(range) => {
            setPreset("custom");
            setApplied(range);
          }}
        />
      </div>

      {loading ? (
        <TableSkeleton rows={4} />
      ) : (
        <div className="space-y-4">
          {tab === "overview" ? (
            <>
              <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
                <StatTile label="Cash in" value={formatINR(overview.inPaise / 100)} />
                <StatTile label="Cash out" value={formatINR(overview.outPaise / 100)} />
                <StatTile label="Net cash" value={formatINR(overview.netPaise / 100)} />
                <StatTile
                  label="Paid sales"
                  value={formatINR((report?.sales.gmvPaise ?? 0) / 100)}
                />
                <StatTile
                  label="Refunds"
                  value={formatINR((report?.sales.refundPaise ?? 0) / 100)}
                />
                <StatTile
                  label="GST collected"
                  value={formatINR((tax?.taxPaise ?? 0) / 100)}
                />
              </div>
              <Panel>
                <PanelHeader
                  title="Cash vs sales"
                  description="Ledger in/out (₹) against paid order total for the range."
                />
                {chartData.length === 0 ? (
                  <EmptyState title="No movement in this range" />
                ) : (
                  <div className="mt-2 h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={chartData}>
                        <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                        <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                        <YAxis tick={{ fontSize: 11 }} />
                        <ReTooltip
                          formatter={(v) =>
                            typeof v === "number"
                              ? formatINR(v)
                              : String(v ?? "")
                          }
                        />
                        <Area
                          type="monotone"
                          dataKey="sales"
                          name="Sales"
                          stroke="#C45C3E"
                          fill="#C45C3E"
                          fillOpacity={0.12}
                        />
                        <Area
                          type="monotone"
                          dataKey="in"
                          name="Cash in"
                          stroke="#2F6B4F"
                          fill="#2F6B4F"
                          fillOpacity={0.18}
                        />
                        <Area
                          type="monotone"
                          dataKey="out"
                          name="Cash out"
                          stroke="#6E5F54"
                          fill="#6E5F54"
                          fillOpacity={0.12}
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </Panel>
            </>
          ) : null}

          {tab === "tax" && !tax ? (
            <EmptyState title="No GST data for this range" />
          ) : null}

          {tab === "tax" && tax ? (
            <>
              <p className="text-xs text-muted">
                GSTIN {tax.gstin || "not set"} · PAN {tax.pan || "not set"} ·
                seller {tax.sellerState} ({tax.sellerStateCode}). Intra-state{" "}
                {tax.intraStateCount} · inter-state {tax.interStateCount}. Hand
                this CSV to your CA — do not file GSTR from here.
              </p>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <StatTile
                  label="Taxable"
                  value={formatINR(tax.taxablePaise / 100)}
                />
                <StatTile label="CGST" value={formatINR(tax.cgstPaise / 100)} />
                <StatTile label="SGST" value={formatINR(tax.sgstPaise / 100)} />
                <StatTile label="IGST" value={formatINR(tax.igstPaise / 100)} />
                <StatTile
                  label="Invoices"
                  value={String(tax.invoiceCount)}
                />
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    downloadCsv(`yyekah-invoices-${applied.from}-${applied.to}.csv`, [
                      [
                        "Invoice",
                        "Order",
                        "Date",
                        "Place of supply",
                        "Type",
                        "Taxable",
                        "CGST",
                        "SGST",
                        "IGST",
                        "Total",
                      ],
                      ...tax.invoices.map((i) => [
                        i.invoiceNo,
                        i.orderNumber,
                        i.date.slice(0, 10),
                        i.placeOfSupply,
                        i.interState ? "IGST" : "CGST+SGST",
                        (i.taxablePaise / 100).toFixed(2),
                        (i.cgstPaise / 100).toFixed(2),
                        (i.sgstPaise / 100).toFixed(2),
                        (i.igstPaise / 100).toFixed(2),
                        (i.totalPaise / 100).toFixed(2),
                      ]),
                    ])
                  }
                >
                  Download invoice CSV
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    downloadCsv(`yyekah-hsn-${applied.from}-${applied.to}.csv`, [
                      ["HSN", "GST %", "Qty", "Taxable", "Tax"],
                      ...tax.byHsn.map((h) => [
                        h.hsn,
                        String(h.gstPct),
                        String(h.lines),
                        (h.taxablePaise / 100).toFixed(2),
                        (h.taxPaise / 100).toFixed(2),
                      ]),
                    ])
                  }
                >
                  Download HSN CSV
                </Button>
                <Link
                  href="/settings"
                  className="text-xs font-medium text-terracotta underline-offset-2 hover:underline"
                >
                  Legal / GSTIN in Settings →
                </Link>
              </div>
              <Panel>
                <PanelHeader title="HSN summary" />
                {tax.byHsn.length === 0 ? (
                  <EmptyState title="No paid invoices in this range" />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="console-table min-w-[28rem]">
                      <thead>
                        <tr>
                          <th>HSN</th>
                          <th>GST</th>
                          <th>Qty</th>
                          <th className="!text-right">Taxable</th>
                          <th className="!text-right">Tax</th>
                        </tr>
                      </thead>
                      <tbody>
                        {tax.byHsn.map((h) => (
                          <tr key={`${h.hsn}-${h.gstPct}`}>
                            <td>{h.hsn}</td>
                            <td>{h.gstPct}%</td>
                            <td>{h.lines}</td>
                            <td className="text-right">
                              {formatINR(h.taxablePaise / 100)}
                            </td>
                            <td className="text-right">
                              {formatINR(h.taxPaise / 100)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Panel>
              <Panel>
                <PanelHeader
                  title="Invoice register"
                  description="Latest 200 paid invoices in range."
                />
                {tax.invoices.length === 0 ? (
                  <EmptyState title="No invoices yet" />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="console-table min-w-[40rem]">
                      <thead>
                        <tr>
                          <th>Invoice</th>
                          <th>Order</th>
                          <th>POS</th>
                          <th className="!text-right">Taxable</th>
                          <th className="!text-right">Tax</th>
                          <th className="!text-right">Total</th>
                        </tr>
                      </thead>
                      <tbody>
                        {tax.invoices.map((i) => (
                          <tr key={i.orderNumber}>
                            <td>{i.invoiceNo}</td>
                            <td>{i.orderNumber}</td>
                            <td className="text-muted">
                              {i.placeOfSupply}
                              {i.interState ? " · IGST" : ""}
                            </td>
                            <td className="text-right">
                              {formatINR(i.taxablePaise / 100)}
                            </td>
                            <td className="text-right">
                              {formatINR(
                                (i.cgstPaise + i.sgstPaise + i.igstPaise) / 100,
                              )}
                            </td>
                            <td className="text-right">
                              {formatINR(i.totalPaise / 100)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Panel>
            </>
          ) : null}

          {tab === "refunds" ? (
          <Panel>
            <PanelHeader
              title="Pending refunds"
              description="Select a ticket to review breakup, pack fail reason, and order packs before paying. Type REFUND / REJECT to confirm."
            />
            {pendingRefunds.length === 0 ? (
              <EmptyState
                title="No refunds waiting"
                description="Pack-fail and return refunds appear here when Finance needs to pay."
              />
            ) : (
              <div className="console-split mt-2">
                <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line">
                  {pendingRefunds.map((t) => {
                    const selected = t.id === selectedId;
                    const rowAmt = t.refundAmountPaise ?? 0;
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
                            <SoftBadge>{t.status}</SoftBadge>
                          </div>
                          <p className="mt-0.5 text-xs text-muted">
                            {t.order.orderNumber} · {formatINR(rowAmt / 100)}
                            {t.refundBreakup?.packLabel
                              ? ` · ${t.refundBreakup.packLabel}`
                              : ""}
                          </p>
                          <p className="mt-1 line-clamp-2 text-[11px] text-muted">
                            {t.message}
                          </p>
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
                      description="Review details on the right before approving payment."
                    />
                  ) : (
                    <>
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <p className="text-[10px] font-medium uppercase tracking-[0.14em] text-muted">
                            Refund request
                          </p>
                          <h3 className="mt-1 text-base font-semibold text-ink">
                            {ticket.ticketNumber}
                          </h3>
                          <p className="mt-1 text-xs text-muted">
                            {ticket.order.orderNumber} · {ticket.order.email} ·{" "}
                            {formatDate(ticket.createdAt)}
                          </p>
                        </div>
                        <Link
                          href={`/orders/${ticket.order.id}`}
                          className="text-xs font-medium text-terracotta underline-offset-2 hover:underline"
                        >
                          Open full order →
                        </Link>
                      </div>

                      <div className="rounded-lg border border-line bg-cream/40 px-3 py-3">
                        <p className="text-lg font-semibold tabular-nums text-ink">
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
                            {order.couponCode
                              ? ` · coupon ${order.couponCode}`
                              : ""}
                          </p>
                          <ul className="mt-2 space-y-1">
                            {order.items.map((i) => (
                              <li key={i.id}>
                                {i.productName} · {i.size} ×{i.quantity}
                              </li>
                            ))}
                          </ul>
                        </div>
                      ) : null}

                      {ticket.messages?.length ? (
                        <div className="rounded-lg border border-line px-3 py-3">
                          <p className="text-xs font-semibold text-ink">
                            Ticket timeline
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

                      <div className="flex flex-wrap gap-2 border-t border-line pt-3">
                        <Button
                          size="sm"
                          loading={busyKey === "pay"}
                          disabled={!!busyKey && busyKey !== "pay"}
                          onClick={() =>
                            void (async () => {
                              const ok = await confirm({
                                title: `Pay refund ${formatINR(amt / 100)}?`,
                                description: `${ticket.ticketNumber} · ${ticket.order.orderNumber}. Pays via Razorpay to the original method. Ticket moves to processing, then resolved.`,
                                confirmLabel: "Pay refund",
                                tone: "danger",
                                requireText: "REFUND",
                                requireTextLabel: "Type REFUND to pay",
                              });
                              if (ok !== true) return;
                              setBusyKey("pay");
                              try {
                                await consoleApi.approveRefund(ticket.id);
                                toast.success("Refund paid · ticket resolved");
                                const pending = await reloadList();
                                setSelectedId(pending[0]?.id ?? null);
                              } catch (err) {
                                toast.error((err as Error).message);
                              } finally {
                                setBusyKey(null);
                              }
                            })()
                          }
                        >
                          Approve refund (Razorpay)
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
                                    "Customer is notified. Use for duplicates or wrong amounts — ops pack-fails are normally paid.",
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
                                  const pending = await reloadList();
                                  setSelectedId(pending[0]?.id ?? null);
                                } catch (err) {
                                  toast.error((err as Error).message);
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
                    </>
                  )}
                </div>
              </div>
            )}
          </Panel>
          ) : null}

          {tab === "expenses" ? (
          <>
          <Panel>
            <PanelHeader
              title="Submit expense"
              description="Needs owner approval before it posts as cash out."
            />
            <div className="grid gap-3 md:grid-cols-3">
              <label className="block md:col-span-1">
                <FieldLabel info="Short label shown on the ledger after approval.">
                  Title
                </FieldLabel>
                <input
                  className="field"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </label>
              <label className="block">
                <FieldLabel info="Rupees. Posted as cash out once approved.">
                  Amount (₹)
                </FieldLabel>
                <input
                  className="field"
                  inputMode="decimal"
                  value={amountRupees}
                  onChange={(e) => setAmountRupees(e.target.value)}
                />
              </label>
              <label className="block md:col-span-3">
                <FieldLabel>Note</FieldLabel>
                <input
                  className="field"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              </label>
            </div>
            <div className="mt-3">
              <Button
                size="sm"
                loading={busyKey === "submit"}
                onClick={() => void submitExpense()}
              >
                Submit for approval
              </Button>
            </div>
          </Panel>

          <Panel>
            <PanelHeader title="Expenses" />
            {expenses.length === 0 ? (
              <EmptyState
                title="No expenses yet"
                description="Submit an expense above for owner approval."
              />
            ) : (
              <ul className="divide-y divide-line">
                {expenses.map((e) => (
                  <li
                    key={e.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-3"
                  >
                    <div>
                      <p className="text-sm font-medium text-ink">{e.title}</p>
                      <p className="text-xs text-muted">
                        {formatINR(e.amountPaise)} ·{" "}
                        {e.submittedBy.name || e.submittedBy.email} ·{" "}
                        {formatDate(e.createdAt)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <SoftBadge>{e.status}</SoftBadge>
                      {e.status === "SUBMITTED" ? (
                        <>
                          <Button
                            size="sm"
                            loading={busyKey === `approve:${e.id}`}
                            disabled={
                              !!busyKey && busyKey !== `approve:${e.id}`
                            }
                            onClick={() =>
                              void (async () => {
                                const ok = await confirm({
                                  title: "Approve expense?",
                                  description: `${e.title} · ${formatINR(e.amountPaise)}`,
                                  confirmLabel: "Approve",
                                  requireText: "APPROVE",
                                  requireTextLabel: "Type APPROVE to confirm",
                                });
                                if (ok !== true) return;
                                setBusyKey(`approve:${e.id}`);
                                try {
                                  await consoleApi.approveExpense(e.id);
                                  await reloadList();
                                  toast.success("Expense approved");
                                } catch (err) {
                                  toast.error((err as Error).message);
                                } finally {
                                  setBusyKey(null);
                                }
                              })()
                            }
                          >
                            Approve
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            loading={busyKey === `reject:${e.id}`}
                            disabled={
                              !!busyKey && busyKey !== `reject:${e.id}`
                            }
                            onClick={() =>
                              void (async () => {
                                const ok = await confirm({
                                  title: "Reject expense?",
                                  description: e.title,
                                  confirmLabel: "Reject",
                                  tone: "danger",
                                  requireText: "REJECT",
                                  requireTextLabel: "Type REJECT to confirm",
                                });
                                if (ok !== true) return;
                                setBusyKey(`reject:${e.id}`);
                                try {
                                  await consoleApi.rejectExpense(e.id);
                                  await reloadList();
                                  toast.success("Expense rejected");
                                } catch (err) {
                                  toast.error((err as Error).message);
                                } finally {
                                  setBusyKey(null);
                                }
                              })()
                            }
                          >
                            Reject
                          </Button>
                        </>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          </>
          ) : null}

          {tab === "ledger" ? (
          <Panel>
            {ledger.length === 0 ? (
              <EmptyState title="No ledger entries yet" />
            ) : (
              <div className="overflow-x-auto">
                <table className="console-table min-w-[36rem]">
                  <thead>
                    <tr>
                      <th>When</th>
                      <th>Dir</th>
                      <th>Label</th>
                      <th>Order</th>
                      <th className="!text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ledger.map((row) => (
                      <tr key={row.id}>
                        <td className="text-muted">
                          {formatDate(row.createdAt)}
                        </td>
                        <td>
                          <SoftBadge>{row.direction}</SoftBadge>
                        </td>
                        <td className="text-ink">{row.label}</td>
                        <td className="text-muted">
                          {row.orderNumber || "—"}
                        </td>
                        <td className="text-right font-medium text-ink">
                          {formatINR(row.amountPaise)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
          ) : null}
        </div>
      )}
    </RequireRole>
  );
}
