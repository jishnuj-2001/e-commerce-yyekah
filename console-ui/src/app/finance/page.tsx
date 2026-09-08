"use client";

import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { EmptyState, SoftBadge, StatTile } from "@/components/ui-kit";
import { SectionLoader } from "@/components/loader";
import { useToast } from "@/components/toast";
import {
  consoleApi,
  type FinanceMoneyMesh,
  type FinanceOverview,
} from "@/lib/api";
import { formatDate } from "@/lib/mock-data";
import { ROUTES } from "@/lib/routes";
import {
  FinanceChrome,
  moneyMinor,
  useFinanceFilters,
} from "./finance-chrome";
import { FINANCE_OVERVIEW_INFO, FINANCE_OVERVIEW_STATS } from "./finance-help";
import { FINANCE_VIEW_REDIRECT } from "./finance-query";

function OverviewBody() {
  const toast = useToast();
  const filters = useFinanceFilters();
  const [loading, setLoading] = useState(true);
  const [overview, setOverview] = useState<FinanceOverview | null>(null);
  const [mesh, setMesh] = useState<FinanceMoneyMesh | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void Promise.all([
      consoleApi.financeOverview({
        from: filters.range.from,
        to: filters.range.to,
        marketId: filters.marketParam,
      }),
      consoleApi.financeMoneyMesh({
        from: filters.range.from,
        to: filters.range.to,
        marketId: filters.marketParam,
      }),
    ])
      .then(([ov, ms]) => {
        if (cancelled) return;
        setOverview(ov);
        setMesh(ms);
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
  }, [filters.range.from, filters.range.to, filters.marketParam]);

  const buckets = mesh?.currencyBuckets?.length
    ? mesh.currencyBuckets
    : overview?.currencyBuckets ?? [];
  const issues = overview?.issues;
  const commerce = mesh?.commerce;
  const currency = commerce?.currency || filters.currency || "INR";

  return (
    <FinanceChrome
      filters={filters}
      title="Overview"
      description="Commerce totals by currency, recon gaps, and links into refunds, payments, and India settlements."
      info={FINANCE_OVERVIEW_INFO}
      loading={loading}
      loaderLabel="Loading overview…"
    >
      <div className="space-y-4">
        {buckets.length > 1 ? (
          <div className="overflow-x-auto">
            <table className="console-table min-w-[28rem]">
              <thead>
                <tr>
                  <th>Currency</th>
                  <th className="!text-right">GMV</th>
                  <th className="!text-right">Refunds</th>
                  <th className="!text-right">Net</th>
                  <th className="!text-right">Orders</th>
                </tr>
              </thead>
              <tbody>
                {buckets.map((b) => (
                  <tr key={b.currency}>
                    <td>{b.currency}</td>
                    <td className="text-right">
                      {moneyMinor(b.gmvPaise, b.currency)}
                    </td>
                    <td className="text-right">
                      {moneyMinor(b.refundPaise, b.currency)}
                    </td>
                    <td className="text-right">
                      {moneyMinor(b.netPaise, b.currency)}
                    </td>
                    <td className="text-right">
                      {b.paidOrderCount ?? b.invoiceCount ?? "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-2 text-xs text-muted">
              Totals are not summed across currencies. Select a market to open
              ledger recon.
            </p>
          </div>
        ) : commerce ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <StatTile
              label="GMV"
              value={moneyMinor(commerce.gmvPaise, currency)}
              info={FINANCE_OVERVIEW_STATS.gmv}
            />
            <StatTile
              label="Net sales"
              value={moneyMinor(commerce.netPaise, currency)}
              info={FINANCE_OVERVIEW_STATS.netSales}
            />
            <StatTile
              label="Refunds"
              value={moneyMinor(commerce.refundPaise, currency)}
              info={FINANCE_OVERVIEW_STATS.refunds}
            />
            <StatTile
              label="Paid orders"
              value={String(commerce.paidOrderCount)}
            />
          </div>
        ) : (
          <EmptyState title="No paid orders in this range" />
        )}

        {mesh?.indiaAvailable && mesh.bank.available !== false ? (
          <div className="grid gap-3 sm:grid-cols-3">
            <StatTile
              label="Bank matched"
              value={moneyMinor(mesh.bank.matchedSettlementPaise, "INR")}
              info={FINANCE_OVERVIEW_STATS.bankMatched}
            />
            <StatTile
              label="RZP fees + GST"
              value={moneyMinor(
                mesh.bank.feesPaise + mesh.bank.taxOnFeesPaise,
                "INR",
              )}
              info={FINANCE_OVERVIEW_STATS.rzpFeesGst}
            />
            <StatTile
              label="Unmatched settlements"
              value={String(mesh.bank.unmatchedCount)}
              info={FINANCE_OVERVIEW_STATS.unmatchedSett}
            />
          </div>
        ) : (
          <p className="text-xs text-muted">
            Razorpay settlements and expenses are India / INR only.
            {mesh?.indiaUnavailableReason
              ? ` ${mesh.indiaUnavailableReason}`
              : ""}
          </p>
        )}

        {issues &&
        (issues.missingLedgerInCount > 0 ||
          (issues.gmvVsLedgerInGapPaise != null &&
            Math.abs(issues.gmvVsLedgerInGapPaise) > 100)) ? (
          <div className="rounded-lg border border-line px-3 py-3">
            <p className="text-sm font-medium text-ink">Recon issues</p>
            {issues.missingLedgerInCount > 0 ? (
              <div className="mt-2">
                <p className="text-xs text-muted">
                  Missing Ledger IN · {issues.missingLedgerInCount} order
                  {issues.missingLedgerInCount === 1 ? "" : "s"}
                  {issues.missingLedgerInPaise != null
                    ? ` · ${moneyMinor(
                        issues.missingLedgerInPaise,
                        issues.missingLedgerIn[0]?.presentmentCurrency,
                      )}`
                    : ""}
                </p>
                <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto text-xs">
                  {issues.missingLedgerIn.map((o) => (
                    <li key={o.id} className="flex justify-between gap-3">
                      <Link
                        href={`/orders/${o.id}`}
                        className="font-medium text-[var(--accent)] underline-offset-2 hover:underline"
                      >
                        {o.orderNumber}
                      </Link>
                      <span className="tabular-nums text-muted">
                        {moneyMinor(o.totalPaise, o.presentmentCurrency)}
                        {o.paidAt ? ` · paid ${formatDate(o.paidAt)}` : ""}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {issues.gmvVsLedgerInGapPaise != null &&
            Math.abs(issues.gmvVsLedgerInGapPaise) > 100 ? (
              <p className="mt-2 text-xs text-muted">
                GMV vs ledger IN gap{" "}
                {moneyMinor(issues.gmvVsLedgerInGapPaise, currency)} — paidAt
                vs ledger createdAt, or a missed post.
              </p>
            ) : null}
          </div>
        ) : null}

        <div className="flex flex-wrap gap-2 text-xs">
          <Link
            href={ROUTES.financeRefunds}
            className="rounded-md border border-line px-2.5 py-1.5 font-medium text-ink hover:bg-[var(--paper-deep)]"
          >
            Refunds queue
          </Link>
          <Link
            href={ROUTES.financePayments}
            className="rounded-md border border-line px-2.5 py-1.5 font-medium text-ink hover:bg-[var(--paper-deep)]"
          >
            Payments
          </Link>
          <Link
            href={ROUTES.financeSettlements}
            className="rounded-md border border-line px-2.5 py-1.5 font-medium text-ink hover:bg-[var(--paper-deep)]"
          >
            Settlements
          </Link>
          <Link
            href={ROUTES.financeTax}
            className="rounded-md border border-line px-2.5 py-1.5 font-medium text-ink hover:bg-[var(--paper-deep)]"
          >
            GST / tax
          </Link>
          <SoftBadge>{issues?.paidOrderCount ?? 0} paid orders</SoftBadge>
        </div>
      </div>
    </FinanceChrome>
  );
}

function OverviewInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const view = searchParams.get("view") || searchParams.get("tab");
  const dest = view ? FINANCE_VIEW_REDIRECT[view] : null;
  const redirecting = Boolean(dest && dest !== ROUTES.finance);

  useEffect(() => {
    if (!dest || dest === ROUTES.finance) return;
    const next = new URLSearchParams(searchParams.toString());
    next.delete("view");
    next.delete("tab");
    const qs = next.toString();
    router.replace(qs ? `${dest}?${qs}` : dest);
  }, [dest, router, searchParams]);

  if (redirecting) {
    return (
      <div className="flex min-h-[12rem] items-center justify-center py-10">
        <SectionLoader />
      </div>
    );
  }
  return <OverviewBody />;
}

export default function FinanceOverviewPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[12rem] items-center justify-center py-10">
          <SectionLoader />
        </div>
      }
    >
      <OverviewInner />
    </Suspense>
  );
}
