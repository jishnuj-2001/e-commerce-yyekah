"use client";

import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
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
  SoftBadge,
  StatTile,
  EmptyState,
  TableSkeleton,
  Tabs,
} from "@/components/ui-kit";
import { PanelLoaderStage } from "@/components/ui/panel-loader-stage";
import { SectionLoader } from "@/components/loader";
import { useToast } from "@/components/toast";
import { useConfirm } from "@/components/confirm-dialog";
import { InfoTip } from "@/components/tooltip";
import {
  consoleApi,
  type FinanceExpense,
  type FinanceLedgerEntry,
  type FinanceReport,
} from "@/lib/api";
import { rangeForPreset, type DatePreset } from "@/lib/date-range";
import { formatDate, formatINR } from "@/lib/mock-data";
import { ROUTES } from "@/lib/routes";
import {
  FINANCE_BOOKS_INFO,
  FINANCE_GST_CONTEXT,
  FINANCE_GST_STATS,
  FINANCE_LEDGER_STATS,
  FINANCE_OVERVIEW_STATS,
  FINANCE_TAB_INFO,
} from "./finance-help";

const TABS = [
  { value: "overview", label: "Overview" },
  { value: "payments", label: "Payments" },
  { value: "settlements", label: "Settlements" },
  { value: "tax", label: "GST" },
  { value: "expenses", label: "Expenses" },
  { value: "ledger", label: "Ledger" },
] as const;

type FinanceTab = (typeof TABS)[number]["value"];

function resolveFinanceView(raw: string | null): FinanceTab {
  if (
    raw === "payments" ||
    raw === "settlements" ||
    raw === "tax" ||
    raw === "expenses" ||
    raw === "ledger" ||
    raw === "overview"
  ) {
    return raw;
  }
  return "overview";
}

const EXPENSE_CATEGORIES = [
  { value: "OTHER", label: "Other" },
  { value: "GATEWAY_FEES", label: "Gateway fees" },
  { value: "COURIER", label: "Courier" },
  { value: "ADS", label: "Ads" },
  { value: "RENT", label: "Rent" },
  { value: "PACKAGING", label: "Packaging" },
] as const;

const EMPTY_EXPENSE_FORM = {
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
  const trimmed = s.trim();
  if (!trimmed) return null;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : null;
}

function rupeesToPaise(r: number) {
  return Math.round(r * 100);
}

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

async function downloadCsvWithLoader(
  filename: string,
  rows: string[][],
  onBusy: (busy: boolean) => void,
) {
  onBusy(true);
  await new Promise<void>((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
  );
  try {
    downloadCsv(filename, rows);
    await new Promise<void>((resolve) => setTimeout(resolve, 500));
  } finally {
    onBusy(false);
  }
}

type GstTax = NonNullable<FinanceReport["tax"]>;

const GST_CA_EXPORTS: {
  id: string;
  title: string;
  info: string;
  filename: (from: string, to: string) => string;
  buildRows: (tax: GstTax) => string[][];
}[] = [
  {
    id: "invoices",
    title: "Sales invoices",
    info:
      "Invoice-level sales register for your CA — line items for GSTR-1 B2B/B2C reporting.",
    filename: (from, to) => `yyekah-invoices-${from}-${to}.csv`,
    buildRows: (tax) => [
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
    ],
  },
  {
    id: "hsn",
    title: "HSN summary",
    info:
      "HSN-wise sales totals for GSTR-1 Table 12. HSN is the product tax code (4–8 digits) each SKU uses.",
    filename: (from, to) => `yyekah-hsn-${from}-${to}.csv`,
    buildRows: (tax) => [
      ["HSN", "GST %", "Qty", "Taxable", "Tax"],
      ...tax.byHsn.map((h) => [
        h.hsn,
        String(h.gstPct),
        String(h.lines),
        (h.taxablePaise / 100).toFixed(2),
        (h.taxPaise / 100).toFixed(2),
      ]),
    ],
  },
  {
    id: "credit-notes",
    title: "Credit notes",
    info: "Sales returns and refund adjustments for GSTR-1 credit-note reporting.",
    filename: (from, to) => `yyekah-credit-notes-${from}-${to}.csv`,
    buildRows: (tax) => [
      ["CN", "Order", "Date", "Amount", "Taxable", "CGST", "SGST", "IGST"],
      ...(tax.creditNotes ?? []).map((c) => [
        c.creditNoteNumber,
        c.orderNumber,
        c.date.slice(0, 10),
        (c.amountPaise / 100).toFixed(2),
        (c.taxablePaise / 100).toFixed(2),
        (c.cgstPaise / 100).toFixed(2),
        (c.sgstPaise / 100).toFixed(2),
        (c.igstPaise / 100).toFixed(2),
      ]),
    ],
  },
  {
    id: "purchases",
    title: "Purchases / ITC",
    info:
      "Approved vendor bills with GSTIN, bill no, date, tax split, and bill file. ITC rows only when all fields present.",
    filename: (from, to) => `yyekah-purchases-${from}-${to}.csv`,
    buildRows: (tax) => [
      [
        "Title",
        "Category",
        "Vendor",
        "GSTIN",
        "Bill",
        "Bill date",
        "Amount",
        "Taxable",
        "CGST",
        "SGST",
        "IGST",
        "ITC",
        "Bill URL",
      ],
      ...(tax.purchases ?? []).map((p) => [
        p.title,
        p.category,
        p.vendorName ?? "",
        p.vendorGstin ?? "",
        p.billNumber ?? "",
        p.billDate ? p.billDate.slice(0, 10) : "",
        (p.amountPaise / 100).toFixed(2),
        ((p.taxablePaise ?? 0) / 100).toFixed(2),
        (p.cgstPaise / 100).toFixed(2),
        (p.sgstPaise / 100).toFixed(2),
        (p.igstPaise / 100).toFixed(2),
        p.itcEligible ? "Y" : "N",
        p.billUrl ?? "",
      ]),
    ],
  },
];

function FinancePageInner() {
  const toast = useToast();
  const confirm = useConfirm();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [tab, setTab] = useState<FinanceTab>(() =>
    resolveFinanceView(searchParams.get("view") || searchParams.get("tab")),
  );
  const [gstExportBusy, setGstExportBusy] = useState<string | null>(null);
  const [preset, setPreset] = useState<DatePreset>("30");
  const [applied, setApplied] = useState(() => rangeForPreset("30"));
  const [report, setReport] = useState<FinanceReport | null>(null);
  const [overview, setOverview] = useState<{
    inPaise: number;
    outPaise: number;
    netPaise: number;
    issues?: {
      missingLedgerInCount: number;
      missingLedgerInPaise: number;
      missingLedgerIn: {
        id: string;
        orderNumber: string;
        totalPaise: number;
        paidAt: string | null;
      }[];
      gmvPaise: number;
      gmvVsLedgerInGapPaise: number;
      paidOrderCount: number;
    };
  }>({
    inPaise: 0,
    outPaise: 0,
    netPaise: 0,
  });
  const [mesh, setMesh] = useState<{
    commerce: {
      gmvPaise: number;
      refundPaise: number;
      netPaise: number;
      expensesPaise: number;
      expenseCount: number;
      paidOrderCount: number;
    };
    bank: {
      matchedSettlementPaise: number;
      feesPaise: number;
      taxOnFeesPaise: number;
      unmatchedCount: number;
    };
  } | null>(null);
  const [payments, setPayments] = useState<
    {
      id: string;
      orderNumber: string;
      totalPaise: number;
      paidAt: string | null;
      razorpayPaymentId: string | null;
      refundStatus: string;
      refundAmountPaise: number | null;
      status: string;
    }[]
  >([]);
  const [settlements, setSettlements] = useState<
    {
      id: string;
      razorpaySettlementId: string;
      amountPaise: number;
      feesPaise: number;
      taxPaise: number;
      refundsPaise: number;
      settledAt: string | null;
      utr: string | null;
      matchedAt: string | null;
    }[]
  >([]);
  const [settlementForm, setSettlementForm] = useState({
    razorpaySettlementId: "",
    amountRupees: "",
    feesRupees: "",
    taxRupees: "",
    utr: "",
  });
  const [ledger, setLedger] = useState<FinanceLedgerEntry[]>([]);
  const [expenses, setExpenses] = useState<FinanceExpense[]>([]);
  const [settlementSyncHint, setSettlementSyncHint] = useState<string | null>(
    null,
  );
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [expenseForm, setExpenseForm] = useState({ ...EMPTY_EXPENSE_FORM });
  const [billUrl, setBillUrl] = useState<string | null>(null);
  const [billFileName, setBillFileName] = useState<string | null>(null);

  async function syncSettlementsQuiet(): Promise<string | null> {
    try {
      const sync = await consoleApi.financeSyncSettlements({
        from: applied.from,
        to: applied.to,
      });
      return sync.emptyHint;
    } catch (e) {
      toast.error(`Settlement sync: ${(e as Error).message}`);
      return null;
    }
  }

  async function reloadList() {
    const hint = await syncSettlementsQuiet();
    setSettlementSyncHint(hint);
    const [ov, meshRes, led, exp, rep, pay, sett] = await Promise.all([
      consoleApi.financeOverview({ from: applied.from, to: applied.to }),
      consoleApi.financeMoneyMesh({ from: applied.from, to: applied.to }),
      consoleApi.financeLedger({
        pageSize: 40,
        from: applied.from,
        to: applied.to,
      }),
      consoleApi.listExpenses({
        pageSize: 40,
        from: applied.from,
        to: applied.to,
      }),
      consoleApi.financeReport({ from: applied.from, to: applied.to }),
      consoleApi.financePayments({
        pageSize: 40,
        from: applied.from,
        to: applied.to,
      }),
      consoleApi.financeSettlements({
        pageSize: 40,
        from: applied.from,
        to: applied.to,
      }),
    ]);
    setOverview(ov);
    setMesh(meshRes);
    setLedger(led.items);
    setExpenses(exp.items);
    setReport(rep);
    setPayments(pay.items);
    setSettlements(sett.items);
  }

  async function reload() {
    setLoading(true);
    try {
      await reloadList();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    setTab(
      resolveFinanceView(searchParams.get("view") || searchParams.get("tab")),
    );
  }, [searchParams]);

  useEffect(() => {
    const qs = new URLSearchParams(searchParams.toString());
    if (tab === "overview") qs.delete("view");
    else qs.set("view", tab);
    qs.delete("tab");
    const href = qs.toString() ? `/finance?${qs.toString()}` : "/finance";
    router.replace(href, { scroll: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  useEffect(() => {
    void reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [applied.from, applied.to]);

  async function uploadExpenseBill(file: File) {
    setBusyKey("bill-upload");
    try {
      const presign = await consoleApi.presignMedia({
        contentType: file.type || "application/octet-stream",
        folder: "finance/bills",
        filename: file.name,
      });
      if (presign.mock || !presign.uploadUrl) {
        throw new Error(
          presign.message ||
            "Bill upload unavailable — check MEDIA_BUCKET configuration.",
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

  function resetExpenseForm() {
    setExpenseForm({ ...EMPTY_EXPENSE_FORM });
    setBillUrl(null);
    setBillFileName(null);
  }

  async function submitExpense() {
    const taxableR = parseRupees(expenseForm.taxableRupees);
    const cgstR = parseRupees(expenseForm.cgstRupees) ?? 0;
    const sgstR = parseRupees(expenseForm.sgstRupees) ?? 0;
    const igstR = parseRupees(expenseForm.igstRupees) ?? 0;
    const taxR = cgstR + sgstR + igstR;
    const itcEligible = expenseForm.itcEligible;

    let amountPaise: number;
    if (itcEligible) {
      if (!billUrl) {
        toast.error("Upload vendor bill before claiming ITC");
        return;
      }
      if (!expenseForm.vendorGstin.trim() || expenseForm.vendorGstin.trim().length !== 15) {
        toast.error("Enter valid 15-character vendor GSTIN for ITC");
        return;
      }
      if (!expenseForm.billNumber.trim() || !expenseForm.billDate) {
        toast.error("Bill number and date required for ITC");
        return;
      }
      if (!taxableR || taxableR <= 0 || taxR <= 0) {
        toast.error("Enter taxable value and tax for ITC");
        return;
      }
      amountPaise = rupeesToPaise(taxableR + taxR);
    } else {
      const amountR = parseRupees(expenseForm.amountRupees);
      if (!expenseForm.title.trim() || !amountR || amountR <= 0) {
        toast.error("Enter a title and amount");
        return;
      }
      amountPaise = rupeesToPaise(amountR);
    }

    if (!expenseForm.title.trim()) {
      toast.error("Enter a title");
      return;
    }

    setBusyKey("submit");
    try {
      await consoleApi.submitExpense({
        title: expenseForm.title.trim(),
        amountPaise,
        note: expenseForm.note.trim() || undefined,
        category: expenseForm.category,
        vendorName: expenseForm.vendorName.trim() || undefined,
        vendorGstin: expenseForm.vendorGstin.trim() || undefined,
        billNumber: expenseForm.billNumber.trim() || undefined,
        billDate: expenseForm.billDate || undefined,
        taxablePaise:
          taxableR != null && taxableR > 0 ? rupeesToPaise(taxableR) : undefined,
        cgstPaise: cgstR > 0 ? rupeesToPaise(cgstR) : undefined,
        sgstPaise: sgstR > 0 ? rupeesToPaise(sgstR) : undefined,
        igstPaise: igstR > 0 ? rupeesToPaise(igstR) : undefined,
        itcEligible,
        billUrl: billUrl || undefined,
      });
      resetExpenseForm();
      await reloadList();
      toast.success("Expense submitted");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusyKey(null);
    }
  }

  async function saveSettlement() {
    const amtRs = Number(settlementForm.amountRupees);
    const fees = Number(settlementForm.feesRupees || "0");
    const taxRs = Number(settlementForm.taxRupees || "0");
    if (
      !settlementForm.razorpaySettlementId.trim() ||
      !Number.isFinite(amtRs) ||
      amtRs <= 0
    ) {
      toast.error("Settlement id and amount required");
      return;
    }
    setBusyKey("settlement");
    try {
      await consoleApi.financeUpsertSettlement({
        razorpaySettlementId: settlementForm.razorpaySettlementId.trim(),
        amountPaise: Math.round(amtRs * 100),
        feesPaise: Number.isFinite(fees) ? Math.round(fees * 100) : 0,
        taxPaise: Number.isFinite(taxRs) ? Math.round(taxRs * 100) : 0,
        utr: settlementForm.utr.trim() || undefined,
        match: true,
        settledAt: new Date().toISOString(),
      });
      setSettlementForm({
        razorpaySettlementId: "",
        amountRupees: "",
        feesRupees: "",
        taxRupees: "",
        utr: "",
      });
      await reloadList();
      toast.success("Settlement saved");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusyKey(null);
    }
  }

  const tax = report?.tax;
  const itcTaxRupees =
    (parseRupees(expenseForm.cgstRupees) ?? 0) +
    (parseRupees(expenseForm.sgstRupees) ?? 0) +
    (parseRupees(expenseForm.igstRupees) ?? 0);
  const itcTaxableRupees = parseRupees(expenseForm.taxableRupees) ?? 0;
  const itcComputedTotal = itcTaxableRupees + itcTaxRupees;
  const canClaimItc =
    billUrl &&
    expenseForm.billNumber.trim() &&
    expenseForm.billDate &&
    expenseForm.vendorGstin.trim().length === 15 &&
    itcTaxableRupees > 0 &&
    itcTaxRupees > 0;
  const chartData =
    report?.series.map((s) => ({
      date: s.date.slice(5),
      in: s.inPaise / 100,
      out: s.outPaise / 100,
      sales: s.salesPaise / 100,
    })) ?? [];

  return (
    <RequireRole roles={["OWNER"]}>
      <div className="animate-fade-up">
        <PageHeader
          eyebrow="Owner · Finance"
          title="Books"
          info={FINANCE_BOOKS_INFO}
          actions={
            <Link
              href="/finance/refunds"
              className="text-xs font-medium text-[var(--accent)] underline-offset-2 hover:underline"
            >
              Open refunds →
            </Link>
          }
        />

        <Panel flush className="overflow-hidden">
          <Tabs
            className="px-2 sm:px-3"
            options={[...TABS]}
            value={tab}
            onChange={(v) => setTab(v as FinanceTab)}
          />

          <div className="sticky top-0 z-[1] border-b border-line bg-[var(--paper-deep)]/95 backdrop-blur-sm">
            <div className="flex flex-wrap items-center gap-2 px-3 py-2">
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
              <p className="flex items-center gap-1.5 text-xs text-muted">
                <span className="font-medium text-ink/80">
                  {TABS.find((t) => t.value === tab)?.label}
                </span>
                <InfoTip content={FINANCE_TAB_INFO[tab]} />
              </p>
            </div>
          </div>

          <PanelLoaderStage
            loading={loading}
            loaderLabel="Loading books…"
            stageKey={tab}
            minHeight={420}
          >
            <div className="space-y-4 p-3 sm:p-4">
          {tab === "overview" ? (
            <>
              <Panel>
                <PanelHeader
                  title="Weekly recon checklist"
                  description="~15 min — from commerce-ops-money-mesh.md"
                />
                <ol className="list-decimal space-y-2 pl-5 text-sm text-ink-soft">
                  <li>
                    Razorpay payments/refunds vs Finance → Payments + Ledger
                  </li>
                  <li>Enter or match gateway settlements + bank UTR when live</li>
                  <li>Post gateway fee expense from Razorpay fee invoice</li>
                  <li>Export GST CSVs (Finance → GST) for your CA</li>
                </ol>
              </Panel>
              <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7">
                <StatTile
                  label="GMV"
                  value={formatINR((mesh?.commerce.gmvPaise ?? 0) / 100)}
                  info={FINANCE_OVERVIEW_STATS.gmv}
                />
                <StatTile
                  label="Net sales"
                  value={formatINR((mesh?.commerce.netPaise ?? 0) / 100)}
                  info={FINANCE_OVERVIEW_STATS.netSales}
                />
                <StatTile
                  label="Refunds"
                  value={formatINR((mesh?.commerce.refundPaise ?? 0) / 100)}
                  info={FINANCE_OVERVIEW_STATS.refunds}
                />
                <StatTile
                  label="Expenses"
                  value={formatINR((mesh?.commerce.expensesPaise ?? 0) / 100)}
                  info={FINANCE_OVERVIEW_STATS.expenses}
                />
                <StatTile
                  label="Bank matched"
                  value={formatINR(
                    (mesh?.bank.matchedSettlementPaise ?? 0) / 100,
                  )}
                  info={FINANCE_OVERVIEW_STATS.bankMatched}
                />
                <StatTile
                  label="RZP fees+GST"
                  value={formatINR(
                    ((mesh?.bank.feesPaise ?? 0) +
                      (mesh?.bank.taxOnFeesPaise ?? 0)) /
                      100,
                  )}
                  info={FINANCE_OVERVIEW_STATS.rzpFeesGst}
                />
                <StatTile
                  label="Unmatched sett."
                  value={String(mesh?.bank.unmatchedCount ?? 0)}
                  info={FINANCE_OVERVIEW_STATS.unmatchedSett}
                />
              </div>
              <Panel>
                <PanelHeader
                  title="Cash vs sales"
                  info="Daily ledger IN/OUT (₹) against paid order totals. Spikes show when captures and settlements land on different days."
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

          {tab === "payments" ? (
            <Panel>
              <PanelHeader
                title="Payments"
                info="Paid orders in the commerce book — customer payment captured, not necessarily settled to your bank yet."
              />
              {payments.length === 0 ? (
                <EmptyState title="No paid orders in list" />
              ) : (
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-line text-xs uppercase tracking-wide text-muted">
                        <th className="py-2 pr-3">Order</th>
                        <th className="py-2 pr-3">Paid</th>
                        <th className="py-2 pr-3">Amount</th>
                        <th className="py-2 pr-3">RZP</th>
                        <th className="py-2">Refund</th>
                      </tr>
                    </thead>
                    <tbody>
                      {payments.map((p) => (
                        <tr key={p.id} className="border-b border-line/60">
                          <td className="py-2 pr-3 font-mono text-xs">
                            {p.orderNumber}
                          </td>
                          <td className="py-2 pr-3 text-xs">
                            {p.paidAt ? formatDate(p.paidAt) : "—"}
                          </td>
                          <td className="py-2 pr-3">
                            {formatINR(p.totalPaise / 100)}
                          </td>
                          <td className="py-2 pr-3 font-mono text-[11px]">
                            {p.razorpayPaymentId ?? "—"}
                          </td>
                          <td className="py-2 text-xs">
                            {p.refundStatus}
                            {p.refundAmountPaise
                              ? ` · ${formatINR(p.refundAmountPaise / 100)}`
                              : ""}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Panel>
          ) : null}

          {tab === "settlements" ? (
            <div className="space-y-4">
              <Panel>
                <PanelHeader
                  title="Razorpay settlements"
                  info="Gateway payouts to your bank. Net = credit after fees. Tax column = GST on Razorpay fees (not sales GST). Test mode usually returns none until live T+N payouts."
                  actions={
                    <Button
                      size="sm"
                      variant="secondary"
                      loading={busyKey === "sync-settlements"}
                      onClick={() =>
                        void (async () => {
                          setBusyKey("sync-settlements");
                          try {
                            const sync =
                              await consoleApi.financeSyncSettlements({
                                from: applied.from,
                                to: applied.to,
                              });
                            setSettlementSyncHint(sync.emptyHint);
                            const sett = await consoleApi.financeSettlements({
                              pageSize: 40,
                              from: applied.from,
                              to: applied.to,
                            });
                            setSettlements(sett.items);
                            if (sync.upserted > 0) {
                              toast.success(
                                `Synced ${sync.upserted} settlement${sync.upserted === 1 ? "" : "s"}`,
                              );
                            } else if (sync.emptyHint) {
                              toast.info(sync.emptyHint);
                            } else {
                              toast.success("Settlements up to date");
                            }
                          } catch (e) {
                            toast.error((e as Error).message);
                          } finally {
                            setBusyKey(null);
                          }
                        })()
                      }
                    >
                      Sync now
                    </Button>
                  }
                />
                {settlements.length === 0 ? (
                  <EmptyState
                    title="No settlements in this range"
                    description={
                      settlementSyncHint ??
                      "Live Razorpay settles on T+N. Manual entry below if you have a settlement id from the dashboard."
                    }
                  />
                ) : (
                  <div className="mt-3 overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead>
                        <tr className="border-b border-line text-xs uppercase tracking-wide text-muted">
                          <th className="py-2 pr-3">Id</th>
                          <th className="py-2 pr-3">Settled</th>
                          <th className="py-2 pr-3">Net</th>
                          <th className="py-2 pr-3">Fees</th>
                          <th className="py-2 pr-3">Tax</th>
                          <th className="py-2 pr-3">UTR</th>
                          <th className="py-2">Matched</th>
                        </tr>
                      </thead>
                      <tbody>
                        {settlements.map((s) => (
                          <tr key={s.id} className="border-b border-line/60">
                            <td className="py-2 pr-3 font-mono text-[11px]">
                              {s.razorpaySettlementId}
                            </td>
                            <td className="py-2 pr-3 text-xs">
                              {s.settledAt ? formatDate(s.settledAt) : "—"}
                            </td>
                            <td className="py-2 pr-3">
                              {formatINR(s.amountPaise / 100)}
                            </td>
                            <td className="py-2 pr-3">
                              {formatINR(s.feesPaise / 100)}
                            </td>
                            <td className="py-2 pr-3">
                              {formatINR(s.taxPaise / 100)}
                            </td>
                            <td className="py-2 pr-3 font-mono text-[11px]">
                              {s.utr ?? "—"}
                            </td>
                            <td className="py-2 text-xs">
                              {s.matchedAt ? "Yes" : "No"}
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
                  title="Manual settlement"
                  info="Fallback when Razorpay API is empty or you need to record a payout by hand. Save & match posts UTR and marks bank matched."
                />
                <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                  <div>
                    <FieldLabel info="Razorpay settlement id from dashboard or API response.">
                      Settlement id
                    </FieldLabel>
                    <input
                      className="mt-1 w-full border border-line px-3 py-2 text-sm"
                      value={settlementForm.razorpaySettlementId}
                      onChange={(e) =>
                        setSettlementForm((s) => ({
                          ...s,
                          razorpaySettlementId: e.target.value,
                        }))
                      }
                    />
                  </div>
                  <div>
                    <FieldLabel info="Amount credited to your bank (after Razorpay fees).">
                      Net amount (₹)
                    </FieldLabel>
                    <input
                      className="mt-1 w-full border border-line px-3 py-2 text-sm"
                      value={settlementForm.amountRupees}
                      onChange={(e) =>
                        setSettlementForm((s) => ({
                          ...s,
                          amountRupees: e.target.value,
                        }))
                      }
                    />
                  </div>
                  <div>
                    <FieldLabel info="Razorpay processing fee deducted from captures.">
                      Fees (₹)
                    </FieldLabel>
                    <input
                      className="mt-1 w-full border border-line px-3 py-2 text-sm"
                      value={settlementForm.feesRupees}
                      onChange={(e) =>
                        setSettlementForm((s) => ({
                          ...s,
                          feesRupees: e.target.value,
                        }))
                      }
                    />
                  </div>
                  <div>
                    <FieldLabel info="GST on Razorpay fees (not sales GST).">
                      Tax (₹)
                    </FieldLabel>
                    <input
                      className="mt-1 w-full border border-line px-3 py-2 text-sm"
                      value={settlementForm.taxRupees}
                      onChange={(e) =>
                        setSettlementForm((s) => ({
                          ...s,
                          taxRupees: e.target.value,
                        }))
                      }
                    />
                  </div>
                  <div>
                    <FieldLabel info="Bank UTR / reference. Saving with UTR marks the settlement matched.">
                      UTR
                    </FieldLabel>
                    <input
                      className="mt-1 w-full border border-line px-3 py-2 text-sm"
                      value={settlementForm.utr}
                      onChange={(e) =>
                        setSettlementForm((s) => ({
                          ...s,
                          utr: e.target.value,
                        }))
                      }
                    />
                  </div>
                </div>
                <Button
                  className="mt-3"
                  loading={busyKey === "settlement"}
                  onClick={() => void saveSettlement()}
                >
                  Save & match
                </Button>
              </Panel>
            </div>
          ) : null}

          {tab === "tax" && !tax ? (
            <EmptyState title="No GST data for this range" />
          ) : null}

          {tab === "tax" && tax ? (
            <>
              <Panel quiet className="!p-0">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-1 text-xs text-muted">
                  <span className="flex items-center gap-1.5 font-medium text-ink/80">
                    GST context
                    <InfoTip content={FINANCE_GST_CONTEXT} />
                  </span>
                  <span>
                    GSTIN {tax.gstin || "not set"} · PAN {tax.pan || "not set"} ·
                    seller {tax.sellerState} ({tax.sellerStateCode})
                  </span>
                  <span>
                    intra {tax.intraStateCount} · inter {tax.interStateCount}
                  </span>
                  <Link
                    href={ROUTES.settingsGeneral}
                    className="font-medium text-[var(--accent)] underline-offset-2 hover:underline"
                  >
                    GSTIN in Settings →
                  </Link>
                </div>
              </Panel>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <StatTile
                  label="Taxable"
                  value={formatINR(tax.taxablePaise / 100)}
                  info={FINANCE_GST_STATS.taxable}
                />
                <StatTile
                  label="CGST"
                  value={formatINR(tax.cgstPaise / 100)}
                  info={FINANCE_GST_STATS.cgst}
                />
                <StatTile
                  label="SGST"
                  value={formatINR(tax.sgstPaise / 100)}
                  info={FINANCE_GST_STATS.sgst}
                />
                <StatTile
                  label="IGST"
                  value={formatINR(tax.igstPaise / 100)}
                  info={FINANCE_GST_STATS.igst}
                />
                <StatTile
                  label="Invoices"
                  value={String(tax.invoiceCount)}
                  info={FINANCE_GST_STATS.invoices}
                />
              </div>
              <Panel>
                <PanelHeader
                  title="CA exports"
                  info="Download CSVs for your CA. Do not file GSTR directly from here — CSV opens in Excel and suits most CA/Tally/GST tools."
                />
                <div className="grid gap-3 sm:grid-cols-2">
                  {GST_CA_EXPORTS.map((exp) => (
                    <div
                      key={exp.id}
                      className="flex flex-col gap-2 rounded-xl border border-line/70 bg-surface/40 p-3"
                    >
                      <p className="flex items-center gap-1 text-sm font-medium text-ink">
                        {exp.title}
                        <InfoTip content={exp.info} />
                      </p>
                      <Button
                        size="sm"
                        variant="secondary"
                        className="self-start"
                        loading={gstExportBusy === exp.id}
                        disabled={gstExportBusy !== null}
                        onClick={() =>
                          downloadCsvWithLoader(
                            exp.filename(applied.from, applied.to),
                            exp.buildRows(tax),
                            (busy) =>
                              setGstExportBusy(busy ? exp.id : null),
                          )
                        }
                      >
                        Download CSV
                      </Button>
                    </div>
                  ))}
                </div>
              </Panel>
              <Panel>
                <PanelHeader
                  title="HSN summary"
                  info="Rollup by HSN code and GST rate — same totals your CA needs for GSTR-1 Table 12."
                />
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
                  info="Latest 200 paid tax invoices in the range — invoice no, place of supply, and tax split."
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

          {tab === "expenses" ? (
          <>
          <Panel>
            <PanelHeader
              title="Submit expense"
              info="Book a cost with title and amount. To claim ITC, upload the vendor tax invoice and enter GSTIN, bill no, date, and tax split — CA needs the bill on file."
            />
            <div className="grid gap-3 md:grid-cols-3">
              <label className="block">
                <FieldLabel info="Short label shown on the ledger after approval.">
                  Title
                </FieldLabel>
                <input
                  className="field"
                  value={expenseForm.title}
                  onChange={(e) =>
                    setExpenseForm((f) => ({ ...f, title: e.target.value }))
                  }
                />
              </label>
              <label className="block">
                <FieldLabel info="Expense category for purchase CSV grouping.">
                  Category
                </FieldLabel>
                <select
                  className="field"
                  value={expenseForm.category}
                  onChange={(e) =>
                    setExpenseForm((f) => ({ ...f, category: e.target.value }))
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
                <FieldLabel
                  info={
                    expenseForm.itcEligible
                      ? "Computed from taxable + tax when claiming ITC."
                      : "Total paid — posted as Ledger OUT once approved."
                  }
                >
                  Amount (₹)
                </FieldLabel>
                <input
                  className="field"
                  inputMode="decimal"
                  disabled={expenseForm.itcEligible}
                  value={
                    expenseForm.itcEligible
                      ? itcComputedTotal > 0
                        ? String(itcComputedTotal)
                        : ""
                      : expenseForm.amountRupees
                  }
                  onChange={(e) =>
                    setExpenseForm((f) => ({
                      ...f,
                      amountRupees: e.target.value,
                    }))
                  }
                />
              </label>
            </div>

            <div className="mt-4 rounded-xl border border-line/70 bg-surface/30 p-3">
              <p className="flex items-center gap-1.5 text-sm font-medium text-ink">
                Vendor bill
                <InfoTip
                  content="Upload the supplier tax invoice (PDF or image). Required before ITC can be claimed."
                />
              </p>
              <div className="mt-3 grid gap-3 md:grid-cols-2 lg:grid-cols-4">
                <label className="block">
                  <FieldLabel info="Supplier name on the tax invoice.">
                    Vendor
                  </FieldLabel>
                  <input
                    className="field"
                    value={expenseForm.vendorName}
                    onChange={(e) =>
                      setExpenseForm((f) => ({
                        ...f,
                        vendorName: e.target.value,
                      }))
                    }
                  />
                </label>
                <label className="block">
                  <FieldLabel info="15-character GSTIN from the vendor bill.">
                    Vendor GSTIN
                  </FieldLabel>
                  <input
                    className="field font-mono text-sm"
                    value={expenseForm.vendorGstin}
                    onChange={(e) =>
                      setExpenseForm((f) => ({
                        ...f,
                        vendorGstin: e.target.value.toUpperCase(),
                      }))
                    }
                    maxLength={15}
                    placeholder="29AAAAA0000A1Z5"
                  />
                </label>
                <label className="block">
                  <FieldLabel info="Invoice / bill number from the vendor document.">
                    Bill no.
                  </FieldLabel>
                  <input
                    className="field"
                    value={expenseForm.billNumber}
                    onChange={(e) =>
                      setExpenseForm((f) => ({
                        ...f,
                        billNumber: e.target.value,
                      }))
                    }
                  />
                </label>
                <label className="block">
                  <FieldLabel info="Date printed on the vendor tax invoice.">
                    Bill date
                  </FieldLabel>
                  <input
                    className="field"
                    type="date"
                    value={expenseForm.billDate}
                    onChange={(e) =>
                      setExpenseForm((f) => ({
                        ...f,
                        billDate: e.target.value,
                      }))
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
                    if (file) void uploadExpenseBill(file);
                    e.target.value = "";
                  }}
                />
                {billFileName ? (
                  <span className="text-xs text-muted">
                    {billFileName}
                    {billUrl ? (
                      <>
                        {" · "}
                        <a
                          href={billUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-medium text-[var(--accent)] underline-offset-2 hover:underline"
                        >
                          View
                        </a>
                      </>
                    ) : null}
                  </span>
                ) : (
                  <span className="text-xs text-muted">PDF or image</span>
                )}
              </div>
            </div>

            {billUrl ? (
              <div className="mt-4 rounded-xl border border-line/70 bg-surface/30 p-3">
                <p className="flex items-center gap-1.5 text-sm font-medium text-ink">
                  Tax split
                  <InfoTip
                    content="Copy from the vendor bill. Total must equal taxable + CGST + SGST + IGST."
                  />
                </p>
                <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <label className="block">
                    <FieldLabel info="Taxable value before GST.">
                      Taxable (₹)
                    </FieldLabel>
                    <input
                      className="field"
                      inputMode="decimal"
                      value={expenseForm.taxableRupees}
                      onChange={(e) =>
                        setExpenseForm((f) => ({
                          ...f,
                          taxableRupees: e.target.value,
                        }))
                      }
                    />
                  </label>
                  <label className="block">
                    <FieldLabel info="Central GST on intra-state bills.">
                      CGST (₹)
                    </FieldLabel>
                    <input
                      className="field"
                      inputMode="decimal"
                      value={expenseForm.cgstRupees}
                      onChange={(e) =>
                        setExpenseForm((f) => ({
                          ...f,
                          cgstRupees: e.target.value,
                        }))
                      }
                    />
                  </label>
                  <label className="block">
                    <FieldLabel info="State GST on intra-state bills.">
                      SGST (₹)
                    </FieldLabel>
                    <input
                      className="field"
                      inputMode="decimal"
                      value={expenseForm.sgstRupees}
                      onChange={(e) =>
                        setExpenseForm((f) => ({
                          ...f,
                          sgstRupees: e.target.value,
                        }))
                      }
                    />
                  </label>
                  <label className="block">
                    <FieldLabel info="Integrated GST on inter-state bills.">
                      IGST (₹)
                    </FieldLabel>
                    <input
                      className="field"
                      inputMode="decimal"
                      value={expenseForm.igstRupees}
                      onChange={(e) =>
                        setExpenseForm((f) => ({
                          ...f,
                          igstRupees: e.target.value,
                        }))
                      }
                    />
                  </label>
                </div>
                <label className="mt-3 flex items-center gap-2 text-sm text-ink">
                  <input
                    type="checkbox"
                    className="h-4 w-4 rounded border-line"
                    checked={expenseForm.itcEligible}
                    disabled={!canClaimItc}
                    onChange={(e) =>
                      setExpenseForm((f) => ({
                        ...f,
                        itcEligible: e.target.checked,
                      }))
                    }
                  />
                  <span className="flex items-center gap-1">
                    Claim ITC on this bill
                    <InfoTip
                      content="Only when vendor bill is uploaded, GSTIN and bill details are complete, and tax is entered. Without a bill, expense is P&L only."
                    />
                  </span>
                </label>
                {!canClaimItc ? (
                  <p className="mt-2 text-xs text-muted">
                    Fill vendor GSTIN (15 chars), bill no, date, taxable, and
                    tax to enable ITC.
                  </p>
                ) : null}
              </div>
            ) : null}

            <label className="mt-3 block">
              <FieldLabel info="Optional context for the approver.">
                Note
              </FieldLabel>
              <input
                className="field"
                value={expenseForm.note}
                onChange={(e) =>
                  setExpenseForm((f) => ({ ...f, note: e.target.value }))
                }
              />
            </label>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button
                size="sm"
                loading={busyKey === "submit"}
                disabled={busyKey === "bill-upload"}
                onClick={() => void submitExpense()}
              >
                Submit for approval
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={busyKey === "submit" || busyKey === "bill-upload"}
                onClick={() => resetExpenseForm()}
              >
                Clear
              </Button>
            </div>
          </Panel>

          <Panel>
            <PanelHeader
              title="Expenses"
              info="Submitted expenses in the date range. Approve to post cash out; reject leaves them off the books."
            />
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
                        {formatINR(e.amountPaise / 100)} · {e.category} ·{" "}
                        {e.submittedBy.name || e.submittedBy.email} ·{" "}
                        {formatDate(e.createdAt)}
                      </p>
                      {e.vendorName || e.billNumber ? (
                        <p className="mt-0.5 text-[11px] text-muted">
                          {e.vendorName ?? "Vendor"}
                          {e.vendorGstin ? ` · ${e.vendorGstin}` : ""}
                          {e.billNumber ? ` · Bill ${e.billNumber}` : ""}
                          {e.billDate
                            ? ` · ${e.billDate.slice(0, 10)}`
                            : ""}
                        </p>
                      ) : null}
                      {e.billUrl ? (
                        <a
                          href={e.billUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-0.5 text-[11px] font-medium text-[var(--accent)] underline-offset-2 hover:underline"
                        >
                          View bill →
                        </a>
                      ) : null}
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
                                  description: `${e.title} · ${formatINR(e.amountPaise / 100)}`,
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
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-3">
                <StatTile
                  label="Ledger in"
                  value={formatINR(overview.inPaise / 100)}
                  info={FINANCE_LEDGER_STATS.in}
                />
                <StatTile
                  label="Ledger out"
                  value={formatINR(overview.outPaise / 100)}
                  info={FINANCE_LEDGER_STATS.out}
                />
                <StatTile
                  label="Ledger net"
                  value={formatINR(overview.netPaise / 100)}
                  info={FINANCE_LEDGER_STATS.net}
                />
              </div>

              {overview.issues &&
              (overview.issues.missingLedgerInCount > 0 ||
                Math.abs(overview.issues.gmvVsLedgerInGapPaise) > 100) ? (
                <Panel>
                  <PanelHeader
                    title="Issues"
                    info="Paid orders should each have Ledger IN equal to order total. Gaps mean a missed post or date skew (GMV uses paidAt; ledger uses entry time)."
                  />
                  <ul className="mt-2 space-y-2 text-sm">
                    {overview.issues.missingLedgerInCount > 0 ? (
                      <li className="rounded-lg border border-line bg-[var(--paper-deep)]/40 px-3 py-2">
                        <p className="font-medium text-ink">
                          Missing Ledger IN ·{" "}
                          {overview.issues.missingLedgerInCount} order
                          {overview.issues.missingLedgerInCount === 1
                            ? ""
                            : "s"}{" "}
                          ·{" "}
                          {formatINR(
                            overview.issues.missingLedgerInPaise / 100,
                          )}
                        </p>
                        <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto text-xs text-muted">
                          {overview.issues.missingLedgerIn.map((o) => (
                            <li key={o.id} className="flex justify-between gap-3">
                              <Link
                                href={`/orders/${o.id}`}
                                className="font-medium text-[var(--accent)] underline-offset-2 hover:underline"
                              >
                                {o.orderNumber}
                              </Link>
                              <span className="tabular-nums">
                                {formatINR(o.totalPaise / 100)}
                                {o.paidAt
                                  ? ` · paid ${formatDate(o.paidAt)}`
                                  : ""}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </li>
                    ) : null}
                    {Math.abs(overview.issues.gmvVsLedgerInGapPaise) > 100 ? (
                      <li className="rounded-lg border border-line px-3 py-2 text-xs text-muted">
                        <span className="font-medium text-ink">
                          GMV vs Ledger IN gap:{" "}
                          {formatINR(
                            overview.issues.gmvVsLedgerInGapPaise / 100,
                          )}
                        </span>
                        {" · "}
                        GMV {formatINR(overview.issues.gmvPaise / 100)} (
                        {overview.issues.paidOrderCount} paid) vs IN{" "}
                        {formatINR(overview.inPaise / 100)}. Ideal gap is ~₹0
                        after backfill.
                      </li>
                    ) : null}
                  </ul>
                </Panel>
              ) : (
                <Panel quiet className="!p-0">
                  <p className="flex items-center gap-1.5 px-1 text-xs text-muted">
                    Ledger health
                    <InfoTip
                      content="No missing Ledger IN in this range. GMV and Ledger IN should stay close."
                    />
                  </p>
                </Panel>
              )}

              <Panel>
                <PanelHeader
                  title="Cash ledger"
                  info="Chronological IN/OUT journal entries — payments in, refunds and expenses out. Not your bank statement."
                />
                {ledger.length === 0 ? (
                  <EmptyState title="No ledger entries yet" />
                ) : (
                  <div className="mt-2 overflow-x-auto">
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
                              {formatINR(row.amountPaise / 100)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Panel>
            </div>
          ) : null}
            </div>
          </PanelLoaderStage>
        </Panel>
      </div>
    </RequireRole>
  );
}

export default function FinancePage() {
  return (
    <Suspense
      fallback={
        <SectionLoader
          label="Loading books…"
          minHeightClass="min-h-[480px]"
        />
      }
    >
      <FinancePageInner />
    </Suspense>
  );
}
