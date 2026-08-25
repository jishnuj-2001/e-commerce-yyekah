"use client";

import { useEffect, useState } from "react";
import { RequireRole } from "@/components/require-role";
import {
  Button,
  FieldLabel,
  PageHeader,
  Panel,
  PanelHeader,
  SoftBadge,
  StatTile,
  EmptyState,
  TableSkeleton,
} from "@/components/ui-kit";
import { useToast } from "@/components/toast";
import { useConfirm } from "@/components/confirm-dialog";
import {
  consoleApi,
  type FinanceExpense,
  type FinanceLedgerEntry,
} from "@/lib/api";
import { formatDate, formatINR } from "@/lib/mock-data";

export default function FinancePage() {
  const toast = useToast();
  const confirm = useConfirm();
  const [overview, setOverview] = useState({
    inPaise: 0,
    outPaise: 0,
    netPaise: 0,
  });
  const [ledger, setLedger] = useState<FinanceLedgerEntry[]>([]);
  const [expenses, setExpenses] = useState<FinanceExpense[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [amountRupees, setAmountRupees] = useState("");
  const [note, setNote] = useState("");

  async function reload() {
    setLoading(true);
    try {
      const [ov, led, exp] = await Promise.all([
        consoleApi.financeOverview(),
        consoleApi.financeLedger({ pageSize: 40 }),
        consoleApi.listExpenses({ pageSize: 40 }),
      ]);
      setOverview(ov);
      setLedger(led.items);
      setExpenses(exp.items);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
      await reload();
      toast.success("Expense submitted");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <RequireRole roles={["OWNER", "ADMIN"]}>
      <PageHeader
        eyebrow="Cashflow"
        title="Finance"
        description="Ops ledger — payments in, refunds and approved expenses out."
      />

      {loading ? (
        <TableSkeleton rows={4} />
      ) : (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <StatTile label="In" value={formatINR(overview.inPaise)} />
            <StatTile label="Out" value={formatINR(overview.outPaise)} />
            <StatTile label="Net" value={formatINR(overview.netPaise)} />
          </div>

          <Panel>
            <PanelHeader
              title="Submit expense"
              description="Needs OWNER/ADMIN approval before it posts as cash out."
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
                description="Submit an expense above for OWNER/ADMIN approval."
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
                            disabled={!!busyKey && busyKey !== `approve:${e.id}`}
                            onClick={() =>
                              void (async () => {
                                setBusyKey(`approve:${e.id}`);
                                try {
                                  await consoleApi.approveExpense(e.id);
                                  await reload();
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
                            disabled={!!busyKey && busyKey !== `reject:${e.id}`}
                            onClick={() =>
                              void (async () => {
                                const ok = await confirm({
                                  title: "Reject expense?",
                                  description: e.title,
                                  confirmLabel: "Reject",
                                  tone: "danger",
                                });
                                if (!ok) return;
                                setBusyKey(`reject:${e.id}`);
                                try {
                                  await consoleApi.rejectExpense(e.id);
                                  await reload();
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

          <Panel>
            <PanelHeader title="Ledger" />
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
        </div>
      )}
    </RequireRole>
  );
}
