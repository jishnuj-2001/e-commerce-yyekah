"use client";

import { Suspense, useEffect, useState } from "react";
import { Button, EmptyState, FieldLabel } from "@/components/ui-kit";
import { ListPagination } from "@/components/list-controls";
import { SectionLoader } from "@/components/loader";
import { useToast } from "@/components/toast";
import { consoleApi } from "@/lib/api";
import { formatDate } from "@/lib/mock-data";
import {
  FinanceChrome,
  FinanceIndiaEmpty,
  moneyMinor,
  useFinanceFilters,
} from "../finance-chrome";
import { FINANCE_TAB_INFO } from "../finance-help";

const PAGE_SIZE = 30;

type SettlementRow = {
  id: string;
  razorpaySettlementId: string;
  amountPaise: number;
  feesPaise: number;
  taxPaise: number;
  refundsPaise: number;
  settledAt: string | null;
  utr: string | null;
  matchedAt: string | null;
};

function SettlementsInner() {
  const toast = useToast();
  const filters = useFinanceFilters();
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [available, setAvailable] = useState(true);
  const [reason, setReason] = useState<string | null>(null);
  const [total, setTotal] = useState(0);
  const [items, setItems] = useState<SettlementRow[]>([]);
  const [form, setForm] = useState({
    razorpaySettlementId: "",
    amountRupees: "",
    feesRupees: "",
    taxRupees: "",
    utr: "",
  });

  async function reload() {
    const res = await consoleApi.financeSettlements({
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

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <FinanceChrome
      filters={filters}
      title="Settlements"
      description="Razorpay UTRs credited to the India bank account."
      info={FINANCE_TAB_INFO.settlements}
      loading={loading}
      loaderLabel="Loading settlements…"
      extraFilters={
        available ? (
          <Button
            size="sm"
            variant="secondary"
            loading={busy === "sync"}
            onClick={() =>
              void (async () => {
                setBusy("sync");
                try {
                  const sync = await consoleApi.financeSyncSettlements({
                    from: filters.range.from,
                    to: filters.range.to,
                  });
                  await reload();
                  toast.success(
                    sync.emptyHint ||
                      `Synced ${sync.upserted} of ${sync.fetched} settlements`,
                  );
                } catch (e) {
                  toast.error((e as Error).message);
                } finally {
                  setBusy(null);
                }
              })()
            }
          >
            Sync Razorpay
          </Button>
        ) : null
      }
    >
      {!available ? (
        <FinanceIndiaEmpty title="Settlements unavailable" reason={reason} />
      ) : (
        <div className="space-y-4">
          <div className="grid gap-3 md:grid-cols-5">
            <label className="block md:col-span-2">
              <FieldLabel>Razorpay settlement id</FieldLabel>
              <input
                className="field font-mono text-sm"
                value={form.razorpaySettlementId}
                onChange={(e) =>
                  setForm((s) => ({
                    ...s,
                    razorpaySettlementId: e.target.value,
                  }))
                }
              />
            </label>
            <label className="block">
              <FieldLabel>Amount (₹)</FieldLabel>
              <input
                className="field"
                inputMode="decimal"
                value={form.amountRupees}
                onChange={(e) =>
                  setForm((s) => ({ ...s, amountRupees: e.target.value }))
                }
              />
            </label>
            <label className="block">
              <FieldLabel>Fees (₹)</FieldLabel>
              <input
                className="field"
                inputMode="decimal"
                value={form.feesRupees}
                onChange={(e) =>
                  setForm((s) => ({ ...s, feesRupees: e.target.value }))
                }
              />
            </label>
            <label className="block">
              <FieldLabel>UTR</FieldLabel>
              <input
                className="field font-mono text-sm"
                value={form.utr}
                onChange={(e) =>
                  setForm((s) => ({ ...s, utr: e.target.value }))
                }
              />
            </label>
          </div>
          <Button
            size="sm"
            loading={busy === "save"}
            onClick={() =>
              void (async () => {
                const amt = Number(form.amountRupees);
                if (!form.razorpaySettlementId.trim() || !Number.isFinite(amt) || amt <= 0) {
                  toast.error("Settlement id and amount required");
                  return;
                }
                setBusy("save");
                try {
                  await consoleApi.financeUpsertSettlement({
                    razorpaySettlementId: form.razorpaySettlementId.trim(),
                    amountPaise: Math.round(amt * 100),
                    feesPaise: Math.round(Number(form.feesRupees || "0") * 100),
                    taxPaise: Math.round(Number(form.taxRupees || "0") * 100),
                    utr: form.utr.trim() || undefined,
                    match: true,
                    settledAt: new Date().toISOString(),
                  });
                  setForm({
                    razorpaySettlementId: "",
                    amountRupees: "",
                    feesRupees: "",
                    taxRupees: "",
                    utr: "",
                  });
                  await reload();
                  toast.success("Settlement saved");
                } catch (e) {
                  toast.error((e as Error).message);
                } finally {
                  setBusy(null);
                }
              })()
            }
          >
            Save & match
          </Button>

          {items.length === 0 ? (
            <EmptyState title="No settlements in this range" />
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="console-table min-w-[36rem]">
                  <thead>
                    <tr>
                      <th>Settlement</th>
                      <th>Settled</th>
                      <th className="!text-right">Net</th>
                      <th className="!text-right">Fees</th>
                      <th>UTR</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((s) => (
                      <tr key={s.id}>
                        <td className="font-mono text-[11px]">
                          {s.razorpaySettlementId}
                        </td>
                        <td className="text-xs">
                          {s.settledAt ? formatDate(s.settledAt) : "—"}
                        </td>
                        <td className="text-right">
                          {moneyMinor(s.amountPaise, "INR")}
                        </td>
                        <td className="text-right">
                          {moneyMinor(s.feesPaise + s.taxPaise, "INR")}
                        </td>
                        <td className="font-mono text-[11px] text-muted">
                          {s.utr || (s.matchedAt ? "matched" : "unmatched")}
                        </td>
                      </tr>
                    ))}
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
      )}
    </FinanceChrome>
  );
}

export default function FinanceSettlementsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[12rem] items-center justify-center py-10">
          <SectionLoader />
        </div>
      }
    >
      <SettlementsInner />
    </Suspense>
  );
}
