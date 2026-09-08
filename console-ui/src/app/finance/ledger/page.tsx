"use client";

import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { EmptyState, SoftBadge, StatTile } from "@/components/ui-kit";
import { ListPagination, ListSelect } from "@/components/list-controls";
import { SectionLoader } from "@/components/loader";
import { useToast } from "@/components/toast";
import {
  consoleApi,
  type FinanceLedgerEntry,
  type FinanceOverview,
} from "@/lib/api";
import { formatDate } from "@/lib/mock-data";
import {
  FinanceChrome,
  moneyMinor,
  useFinanceFilters,
} from "../finance-chrome";
import { FINANCE_LEDGER_STATS, FINANCE_TAB_INFO } from "../finance-help";

const PAGE_SIZE = 30;

function LedgerInner() {
  const toast = useToast();
  const filters = useFinanceFilters();
  const [direction, setDirection] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const [overview, setOverview] = useState<FinanceOverview | null>(null);
  const [total, setTotal] = useState(0);
  const [items, setItems] = useState<FinanceLedgerEntry[]>([]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void Promise.all([
      consoleApi.financeOverview({
        from: filters.range.from,
        to: filters.range.to,
        marketId: filters.marketParam,
      }),
      consoleApi.financeLedger({
        from: filters.range.from,
        to: filters.range.to,
        marketId: filters.marketParam,
        direction: direction === "ALL" ? undefined : direction,
        page: filters.page,
        pageSize: PAGE_SIZE,
      }),
    ])
      .then(([ov, led]) => {
        if (cancelled) return;
        setOverview(ov);
        setItems(led.items);
        setTotal(led.total);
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
  }, [
    filters.page,
    filters.range.from,
    filters.range.to,
    filters.marketParam,
    direction,
  ]);

  const currency = overview?.currency || filters.currency || "INR";
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <FinanceChrome
      filters={filters}
      title="Ledger"
      description="Internal IN/OUT journal. Select a market to sum safely across one currency."
      info={FINANCE_TAB_INFO.ledger}
      loading={loading}
      loaderLabel="Loading ledger…"
      extraFilters={
        <ListSelect
          label="Direction"
          value={direction}
          onChange={setDirection}
          options={[
            { value: "ALL", label: "All" },
            { value: "IN", label: "IN" },
            { value: "OUT", label: "OUT" },
          ]}
        />
      }
    >
      <div className="space-y-4">
        {overview?.ledgerSumSafe ? (
          <div className="grid gap-3 sm:grid-cols-3">
            <StatTile
              label="Ledger in"
              value={moneyMinor(overview.inPaise, currency)}
              info={FINANCE_LEDGER_STATS.in}
            />
            <StatTile
              label="Ledger out"
              value={moneyMinor(overview.outPaise, currency)}
              info={FINANCE_LEDGER_STATS.out}
            />
            <StatTile
              label="Ledger net"
              value={moneyMinor(overview.netPaise, currency)}
              info={FINANCE_LEDGER_STATS.net}
            />
          </div>
        ) : (
          <p className="text-xs text-muted">
            Ledger totals are hidden while multiple presentment currencies are
            in the range. Select a market.
          </p>
        )}

        {items.length === 0 ? (
          <EmptyState title="No ledger rows in this range" />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="console-table min-w-[36rem]">
                <thead>
                  <tr>
                    <th>When</th>
                    <th>Dir</th>
                    <th>Label</th>
                    <th className="!text-right">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((row) => {
                    const cur = row.presentmentCurrency || currency;
                    return (
                      <tr key={row.id}>
                        <td className="text-xs">{formatDate(row.createdAt)}</td>
                        <td>
                          <SoftBadge>{row.direction}</SoftBadge>
                        </td>
                        <td>
                          <p className="text-sm text-ink">{row.label}</p>
                          {row.orderNumber ? (
                            <Link
                              href={`/orders/${row.orderId}`}
                              className="text-[11px] font-medium text-[var(--accent)] underline-offset-2 hover:underline"
                            >
                              {row.orderNumber}
                            </Link>
                          ) : null}
                          {row.expenseTitle ? (
                            <p className="text-[11px] text-muted">
                              {row.expenseTitle}
                            </p>
                          ) : null}
                        </td>
                        <td className="text-right tabular-nums">
                          {moneyMinor(row.amountPaise, cur)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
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
    </FinanceChrome>
  );
}

export default function FinanceLedgerPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[12rem] items-center justify-center py-10">
          <SectionLoader />
        </div>
      }
    >
      <LedgerInner />
    </Suspense>
  );
}
