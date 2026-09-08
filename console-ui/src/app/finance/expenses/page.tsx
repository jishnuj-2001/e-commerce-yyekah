"use client";

import { Suspense, useEffect, useState } from "react";
import {
  Button,
  EmptyState,
  FieldLabel,
  SoftBadge,
} from "@/components/ui-kit";
import { ListPagination } from "@/components/list-controls";
import { SectionLoader } from "@/components/loader";
import { useToast } from "@/components/toast";
import { useConfirm } from "@/components/confirm-dialog";
import { InfoTip } from "@/components/tooltip";
import { consoleApi, type FinanceExpense } from "@/lib/api";
import { formatDate } from "@/lib/mock-data";
import {
  FinanceChrome,
  FinanceIndiaEmpty,
  moneyMinor,
  useFinanceFilters,
} from "../finance-chrome";
import { FINANCE_TAB_INFO } from "../finance-help";

const PAGE_SIZE = 30;

const EXPENSE_CATEGORIES = [
  { value: "OTHER", label: "Other" },
  { value: "GATEWAY_FEES", label: "Gateway fees" },
  { value: "COURIER", label: "Courier" },
  { value: "ADS", label: "Ads" },
  { value: "RENT", label: "Rent" },
  { value: "PACKAGING", label: "Packaging" },
] as const;

const EMPTY_FORM = {
  title: "",
  amountRupees: "",
  note: "",
  category: "OTHER",
  vendorName: "",
  vendorGstin: "",
  billNumber: "",
  billDate: "",
  taxableRupees: "",
  cgstRupees: "",
  sgstRupees: "",
  igstRupees: "",
  itcEligible: false,
};

function parseRupees(s: string): number | null {
  const n = Number(s.trim());
  return Number.isFinite(n) ? n : null;
}

function ExpensesInner() {
  const toast = useToast();
  const confirm = useConfirm();
  const filters = useFinanceFilters();
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [available, setAvailable] = useState(true);
  const [reason, setReason] = useState<string | null>(null);
  const [total, setTotal] = useState(0);
  const [items, setItems] = useState<FinanceExpense[]>([]);
  const [form, setForm] = useState({ ...EMPTY_FORM });
  const [billUrl, setBillUrl] = useState<string | null>(null);
  const [billFileName, setBillFileName] = useState<string | null>(null);

  async function reload() {
    const res = await consoleApi.listExpenses({
      page: filters.page,
      pageSize: PAGE_SIZE,
      from: filters.range.from,
      to: filters.range.to,
      marketId: filters.marketParam,
    });
    setAvailable(res.available !== false);
    setReason(res.reason ?? null);
    setTotal(res.total);
    setItems(res.items);
  }

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void reload()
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
  }, [filters.page, filters.range.from, filters.range.to, filters.marketParam]);

  const taxableR = parseRupees(form.taxableRupees) ?? 0;
  const taxR =
    (parseRupees(form.cgstRupees) ?? 0) +
    (parseRupees(form.sgstRupees) ?? 0) +
    (parseRupees(form.igstRupees) ?? 0);
  const canClaimItc =
    Boolean(billUrl) &&
    form.billNumber.trim() &&
    form.billDate &&
    form.vendorGstin.trim().length === 15 &&
    taxableR > 0 &&
    taxR > 0;

  async function uploadBill(file: File) {
    setBusyKey("bill-upload");
    try {
      const presign = await consoleApi.presignMedia({
        contentType: file.type || "application/octet-stream",
        folder: "finance/bills",
        filename: file.name,
      });
      if (presign.mock || !presign.uploadUrl) {
        throw new Error(
          presign.message || "Bill upload unavailable — check MEDIA_BUCKET.",
        );
      }
      const put = await fetch(presign.uploadUrl, {
        method: "PUT",
        body: file,
        headers: { "Content-Type": file.type || "application/octet-stream" },
      });
      if (!put.ok) throw new Error(`Upload failed (${put.status})`);
      setBillUrl(presign.publicUrl);
      setBillFileName(file.name);
      toast.success("Bill uploaded");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusyKey(null);
    }
  }

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <FinanceChrome
      filters={filters}
      title="Expenses"
      description="Submit, approve, or reject INR ops costs. Approved rows post Ledger OUT."
      info={FINANCE_TAB_INFO.expenses}
      loading={loading}
      loaderLabel="Loading expenses…"
    >
      {!available ? (
        <FinanceIndiaEmpty title="Expenses unavailable" reason={reason} />
      ) : (
        <div className="space-y-5">
          <div className="rounded-lg border border-line px-3 py-3">
            <p className="text-sm font-medium text-ink">Submit expense</p>
            <div className="mt-3 grid gap-3 md:grid-cols-3">
              <label className="block">
                <FieldLabel>Title</FieldLabel>
                <input
                  className="field"
                  value={form.title}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, title: e.target.value }))
                  }
                />
              </label>
              <label className="block">
                <FieldLabel>Category</FieldLabel>
                <select
                  className="field"
                  value={form.category}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, category: e.target.value }))
                  }
                >
                  {EXPENSE_CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <FieldLabel>Amount (₹)</FieldLabel>
                <input
                  className="field"
                  inputMode="decimal"
                  disabled={form.itcEligible}
                  value={
                    form.itcEligible
                      ? taxableR + taxR > 0
                        ? String(taxableR + taxR)
                        : ""
                      : form.amountRupees
                  }
                  onChange={(e) =>
                    setForm((f) => ({ ...f, amountRupees: e.target.value }))
                  }
                />
              </label>
            </div>
            <div className="mt-3 grid gap-3 md:grid-cols-2 lg:grid-cols-4">
              <label className="block">
                <FieldLabel>Vendor</FieldLabel>
                <input
                  className="field"
                  value={form.vendorName}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, vendorName: e.target.value }))
                  }
                />
              </label>
              <label className="block">
                <FieldLabel>Vendor GSTIN</FieldLabel>
                <input
                  className="field font-mono text-sm"
                  maxLength={15}
                  value={form.vendorGstin}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      vendorGstin: e.target.value.toUpperCase(),
                    }))
                  }
                />
              </label>
              <label className="block">
                <FieldLabel>Bill no.</FieldLabel>
                <input
                  className="field"
                  value={form.billNumber}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, billNumber: e.target.value }))
                  }
                />
              </label>
              <label className="block">
                <FieldLabel>Bill date</FieldLabel>
                <input
                  className="field"
                  type="date"
                  value={form.billDate}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, billDate: e.target.value }))
                  }
                />
              </label>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <input
                type="file"
                accept="image/*,application/pdf"
                className="text-xs text-muted"
                disabled={busyKey === "bill-upload"}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void uploadBill(file);
                  e.target.value = "";
                }}
              />
              {billFileName ? (
                <span className="text-xs text-muted">{billFileName}</span>
              ) : (
                <span className="text-xs text-muted">PDF or image</span>
              )}
            </div>
            {billUrl ? (
              <div className="mt-3 grid gap-3 sm:grid-cols-4">
                <label className="block">
                  <FieldLabel>Taxable (₹)</FieldLabel>
                  <input
                    className="field"
                    inputMode="decimal"
                    value={form.taxableRupees}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, taxableRupees: e.target.value }))
                    }
                  />
                </label>
                <label className="block">
                  <FieldLabel>CGST (₹)</FieldLabel>
                  <input
                    className="field"
                    inputMode="decimal"
                    value={form.cgstRupees}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, cgstRupees: e.target.value }))
                    }
                  />
                </label>
                <label className="block">
                  <FieldLabel>SGST (₹)</FieldLabel>
                  <input
                    className="field"
                    inputMode="decimal"
                    value={form.sgstRupees}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, sgstRupees: e.target.value }))
                    }
                  />
                </label>
                <label className="block">
                  <FieldLabel>IGST (₹)</FieldLabel>
                  <input
                    className="field"
                    inputMode="decimal"
                    value={form.igstRupees}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, igstRupees: e.target.value }))
                    }
                  />
                </label>
              </div>
            ) : null}
            <label className="mt-3 flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="h-4 w-4 rounded border-line"
                checked={form.itcEligible}
                disabled={!canClaimItc}
                onChange={(e) =>
                  setForm((f) => ({ ...f, itcEligible: e.target.checked }))
                }
              />
              Claim ITC on this bill
              <InfoTip content="Requires uploaded bill, 15-char GSTIN, bill no/date, and tax split." />
            </label>
            <label className="mt-3 block">
              <FieldLabel>Note</FieldLabel>
              <input
                className="field"
                value={form.note}
                onChange={(e) =>
                  setForm((f) => ({ ...f, note: e.target.value }))
                }
              />
            </label>
            <div className="mt-3 flex gap-2">
              <Button
                size="sm"
                loading={busyKey === "submit"}
                onClick={() =>
                  void (async () => {
                    const amountR = form.itcEligible
                      ? taxableR + taxR
                      : parseRupees(form.amountRupees);
                    if (!form.title.trim() || !amountR || amountR <= 0) {
                      toast.error("Enter a title and amount");
                      return;
                    }
                    setBusyKey("submit");
                    try {
                      await consoleApi.submitExpense({
                        title: form.title.trim(),
                        amountPaise: Math.round(amountR * 100),
                        note: form.note.trim() || undefined,
                        category: form.category,
                        vendorName: form.vendorName.trim() || undefined,
                        vendorGstin: form.vendorGstin.trim() || undefined,
                        billNumber: form.billNumber.trim() || undefined,
                        billDate: form.billDate || undefined,
                        taxablePaise:
                          taxableR > 0 ? Math.round(taxableR * 100) : undefined,
                        cgstPaise: Math.round(
                          (parseRupees(form.cgstRupees) ?? 0) * 100,
                        ),
                        sgstPaise: Math.round(
                          (parseRupees(form.sgstRupees) ?? 0) * 100,
                        ),
                        igstPaise: Math.round(
                          (parseRupees(form.igstRupees) ?? 0) * 100,
                        ),
                        itcEligible: form.itcEligible,
                        billUrl: billUrl || undefined,
                      });
                      setForm({ ...EMPTY_FORM });
                      setBillUrl(null);
                      setBillFileName(null);
                      await reload();
                      toast.success("Expense submitted");
                    } catch (e) {
                      toast.error((e as Error).message);
                    } finally {
                      setBusyKey(null);
                    }
                  })()
                }
              >
                Submit for approval
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setForm({ ...EMPTY_FORM });
                  setBillUrl(null);
                  setBillFileName(null);
                }}
              >
                Clear
              </Button>
            </div>
          </div>

          {items.length === 0 ? (
            <EmptyState title="No expenses in this range" />
          ) : (
            <>
              <ul className="divide-y divide-line rounded-lg border border-line">
                {items.map((e) => (
                  <li
                    key={e.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-3 py-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-ink">
                        {e.title}
                        {e.itcEligible ? (
                          <span className="ml-2 text-[10px] font-semibold uppercase tracking-wide text-emerald-700">
                            ITC
                          </span>
                        ) : null}
                      </p>
                      <p className="text-xs text-muted">
                        {moneyMinor(e.amountPaise, "INR")} · {e.category} ·{" "}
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
                            onClick={() =>
                              void (async () => {
                                const ok = await confirm({
                                  title: "Approve expense?",
                                  description: `${e.title} · ${moneyMinor(e.amountPaise, "INR")}`,
                                  confirmLabel: "Approve",
                                  requireText: "APPROVE",
                                  requireTextLabel: "Type APPROVE to confirm",
                                });
                                if (ok !== true) return;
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
              <ListPagination
                page={filters.page}
                totalPages={totalPages}
                total={total}
                pageSize={PAGE_SIZE}
                onPageChange={filters.setPage}
              />
            </>
          )}
        </div>
      )}
    </FinanceChrome>
  );
}

export default function FinanceExpensesPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[12rem] items-center justify-center py-10">
          <SectionLoader />
        </div>
      }
    >
      <ExpensesInner />
    </Suspense>
  );
}
