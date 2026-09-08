"use client";

import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { EmptyState } from "@/components/ui-kit";
import { ListPagination } from "@/components/list-controls";
import { SectionLoader } from "@/components/loader";
import { useToast } from "@/components/toast";
import { consoleApi, type FinancePaymentRow } from "@/lib/api";
import { formatDate } from "@/lib/mock-data";
import {
  FinanceChrome,
  moneyMinor,
  useFinanceFilters,
} from "../finance-chrome";
import { FINANCE_TAB_INFO } from "../finance-help";

const PAGE_SIZE = 30;

function PaymentsInner() {
  const toast = useToast();
  const filters = useFinanceFilters();
  const [loading, setLoading] = useState(true);
  const [total, setTotal] = useState(0);
  const [items, setItems] = useState<FinancePaymentRow[]>([]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void consoleApi
      .financePayments({
        page: filters.page,
        pageSize: PAGE_SIZE,
        from: filters.range.from,
        to: filters.range.to,
        marketId: filters.marketParam,
      })
      .then((res) => {
        if (cancelled) return;
        setItems(res.items);
        setTotal(res.total);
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
  }, [filters.page, filters.range.from, filters.range.to, filters.marketParam]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <FinanceChrome
      filters={filters}
      title="Payments"
      description="Paid-order commerce book. Gateway capture is not a bank credit."
      info={FINANCE_TAB_INFO.payments}
      loading={loading}
      loaderLabel="Loading payments…"
    >
      {items.length === 0 ? (
        <EmptyState title="No paid orders in this range" />
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="console-table min-w-[40rem]">
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Paid</th>
                  <th className="!text-right">Amount</th>
                  <th>Razorpay</th>
                  <th>Refund</th>
                </tr>
              </thead>
              <tbody>
                {items.map((p) => {
                  const cur = p.presentmentCurrency || "INR";
                  return (
                    <tr key={p.id}>
                      <td>
                        <Link
                          href={`/orders/${p.id}`}
                          className="font-mono text-xs font-medium text-[var(--accent)] underline-offset-2 hover:underline"
                        >
                          {p.orderNumber}
                        </Link>
                      </td>
                      <td className="text-xs">
                        {p.paidAt ? formatDate(p.paidAt) : "—"}
                      </td>
                      <td className="text-right tabular-nums">
                        {moneyMinor(p.totalPaise, cur)}
                      </td>
                      <td className="font-mono text-[11px] text-muted">
                        {p.razorpayPaymentId ?? "—"}
                      </td>
                      <td className="text-xs">
                        {p.refundStatus}
                        {p.refundAmountPaise
                          ? ` · ${moneyMinor(p.refundAmountPaise, cur)}`
                          : ""}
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
    </FinanceChrome>
  );
}

export default function FinancePaymentsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[12rem] items-center justify-center py-10">
          <SectionLoader />
        </div>
      }
    >
      <PaymentsInner />
    </Suspense>
  );
}
