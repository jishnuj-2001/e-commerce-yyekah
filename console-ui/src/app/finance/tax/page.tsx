"use client";

import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { Button, EmptyState, StatTile } from "@/components/ui-kit";
import { SectionLoader } from "@/components/loader";
import { useToast } from "@/components/toast";
import { InfoTip } from "@/components/tooltip";
import { consoleApi, type FinanceReport } from "@/lib/api";
import { ROUTES } from "@/lib/routes";
import {
  FinanceChrome,
  FinanceIndiaEmpty,
  moneyMinor,
  useFinanceFilters,
} from "../finance-chrome";
import {
  FINANCE_GST_CONTEXT,
  FINANCE_GST_STATS,
  FINANCE_TAB_INFO,
} from "../finance-help";
import { downloadCsvWithLoader, GST_CA_EXPORTS } from "../gst-exports";

function TaxInner() {
  const toast = useToast();
  const filters = useFinanceFilters();
  const [loading, setLoading] = useState(true);
  const [report, setReport] = useState<FinanceReport | null>(null);
  const [gstExportBusy, setGstExportBusy] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void consoleApi
      .financeReport({
        from: filters.dateFrom || undefined,
        to: filters.dateTo || undefined,
        marketId: filters.marketParam,
      })
      .then((res) => {
        if (!cancelled) setReport(res);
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
  }, [filters.dateFrom, filters.dateTo, filters.marketParam]);

  const tax = report?.tax;
  const india = report?.indiaAvailable !== false;

  return (
    <FinanceChrome
      filters={filters}
      title="Tax"
      description="India GST register and CA CSV exports. Not a GSTR filer."
      info={FINANCE_TAB_INFO.tax}
      loading={loading}
      loaderLabel="Loading GST…"
    >
      {!india ? (
        <FinanceIndiaEmpty
          title="GST unavailable"
          reason={report?.indiaUnavailableReason}
        />
      ) : !tax ? (
        <EmptyState title="No GST data for this range" />
      ) : (
        <div className="space-y-4">
          <p className="text-xs text-muted">
            GSTIN {tax.gstin || "not set"} · PAN {tax.pan || "not set"} · seller{" "}
            {tax.sellerState} ({tax.sellerStateCode}) · intra {tax.intraStateCount}{" "}
            · inter {tax.interStateCount}
            {" · "}
            <Link
              href={ROUTES.settingsTaxes}
              className="font-medium text-[var(--accent)] underline-offset-2 hover:underline"
            >
              GSTIN in Settings
            </Link>
            <InfoTip content={FINANCE_GST_CONTEXT} />
          </p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <StatTile
              label="Taxable"
              value={moneyMinor(tax.taxablePaise, "INR")}
              info={FINANCE_GST_STATS.taxable}
            />
            <StatTile
              label="CGST"
              value={moneyMinor(tax.cgstPaise, "INR")}
              info={FINANCE_GST_STATS.cgst}
            />
            <StatTile
              label="SGST"
              value={moneyMinor(tax.sgstPaise, "INR")}
              info={FINANCE_GST_STATS.sgst}
            />
            <StatTile
              label="IGST"
              value={moneyMinor(tax.igstPaise, "INR")}
              info={FINANCE_GST_STATS.igst}
            />
            <StatTile
              label="Invoices"
              value={String(tax.invoiceCount)}
              info={FINANCE_GST_STATS.invoices}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {GST_CA_EXPORTS.map((exp) => (
              <div
                key={exp.id}
                className="flex flex-col gap-2 rounded-lg border border-line px-3 py-3"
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
                      exp.filename(report.from, report.to),
                      exp.buildRows(tax),
                      (busy) => setGstExportBusy(busy ? exp.id : null),
                    )
                  }
                >
                  Download CSV
                </Button>
              </div>
            ))}
          </div>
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
                {tax.byHsn.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="text-muted">
                      No paid invoices in this range
                    </td>
                  </tr>
                ) : (
                  tax.byHsn.map((h) => (
                    <tr key={`${h.hsn}-${h.gstPct}`}>
                      <td>{h.hsn}</td>
                      <td>{h.gstPct}%</td>
                      <td>{h.lines}</td>
                      <td className="text-right">
                        {moneyMinor(h.taxablePaise, "INR")}
                      </td>
                      <td className="text-right">
                        {moneyMinor(h.taxPaise, "INR")}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </FinanceChrome>
  );
}

export default function FinanceTaxPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[12rem] items-center justify-center py-10">
          <SectionLoader />
        </div>
      }
    >
      <TaxInner />
    </Suspense>
  );
}
