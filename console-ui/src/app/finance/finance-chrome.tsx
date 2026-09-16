"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { RequireRole } from "@/components/require-role";
import { ListSelect } from "@/components/list-controls";
import { DateFilter } from "@/components/date-range-picker";
import { PageHeader, Panel } from "@/components/ui-kit";
import { PanelLoaderStage } from "@/components/ui/panel-loader-stage";
import { consoleApi, type ApiMarket } from "@/lib/api";
import { formatMoney } from "@/lib/mock-data";
import {
  apiRange,
  financeHref,
  parseFinanceParams,
} from "./finance-query";

export function moneyMinor(
  paise: number | null | undefined,
  currency?: string | null,
) {
  return formatMoney((paise ?? 0) / 100, currency || "INR");
}

export function useFinanceFilters() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const paramsKey = params.toString();
  const initial = useMemo(
    () => parseFinanceParams(new URLSearchParams(paramsKey)),
    [paramsKey],
  );

  const [markets, setMarkets] = useState<ApiMarket[]>([]);
  const [marketId, setMarketId] = useState(initial.marketId);
  const [dateFrom, setDateFrom] = useState(initial.dateFrom);
  const [dateTo, setDateTo] = useState(initial.dateTo);
  const [page, setPage] = useState(initial.page);

  const writingUrl = useRef(false);
  const lastHref = useRef("");
  const skipPageReset = useRef(true);

  const filterKey = `${marketId}|${dateFrom}|${dateTo}`;
  const selectedMarket = markets.find((m) => m.id === marketId) ?? null;
  const currency = selectedMarket?.currencyCode ?? null;
  const range = apiRange(dateFrom, dateTo);
  const marketParam = marketId === "ALL" ? undefined : marketId;

  useEffect(() => {
    void consoleApi
      .listMarketsAdmin()
      .then(setMarkets)
      .catch(() => setMarkets([]));
  }, []);

  useEffect(() => {
    if (skipPageReset.current) {
      skipPageReset.current = false;
      return;
    }
    setPage(1);
  }, [filterKey]);

  useEffect(() => {
    const href = financeHref(pathname, {
      market: marketId,
      dateFrom,
      dateTo,
      page,
    });
    if (href === lastHref.current) return;
    lastHref.current = href;
    writingUrl.current = true;
    router.replace(href, { scroll: false });
    queueMicrotask(() => {
      writingUrl.current = false;
    });
  }, [pathname, marketId, dateFrom, dateTo, page, router]);

  useEffect(() => {
    if (writingUrl.current) return;
    const next = parseFinanceParams(new URLSearchParams(paramsKey));
    const href = financeHref(pathname, {
      market: next.marketId,
      dateFrom: next.dateFrom,
      dateTo: next.dateTo,
      page: next.page,
    });
    if (href === lastHref.current) return;
    lastHref.current = href;
    skipPageReset.current = true;
    setMarketId(next.marketId);
    setDateFrom(next.dateFrom);
    setDateTo(next.dateTo);
    setPage(next.page);
  }, [paramsKey, pathname]);

  return {
    markets,
    marketId,
    setMarketId,
    dateFrom,
    dateTo,
    setDates: (next: { from: string; to: string }) => {
      setDateFrom(next.from);
      setDateTo(next.to);
    },
    page,
    setPage,
    selectedMarket,
    currency,
    range,
    marketParam,
  };
}

export function FinanceChrome({
  filters,
  title,
  description,
  info,
  actions,
  loading,
  loaderLabel,
  extraFilters,
  children,
}: {
  filters: ReturnType<typeof useFinanceFilters>;
  title: string;
  description?: string;
  info?: string;
  actions?: ReactNode;
  loading?: boolean;
  loaderLabel?: string;
  extraFilters?: ReactNode;
  children: ReactNode;
}) {
  return (
    <RequireRole permission="finance">
      <div className="animate-fade-up">
        <PageHeader
          eyebrow="Finance"
          title={title}
          description={description}
          info={info}
          actions={actions}
        />
        <Panel flush className="overflow-hidden">
          <div className="sticky top-0 z-[1] border-b border-line bg-[var(--paper-deep)]/95 backdrop-blur-sm">
            <div className="flex flex-wrap items-center gap-2 px-3 py-2">
              <DateFilter
                from={filters.dateFrom}
                to={filters.dateTo}
                onChange={filters.setDates}
              />
              <ListSelect
                label="Market"
                value={filters.marketId}
                onChange={filters.setMarketId}
                options={[
                  { value: "ALL", label: "All markets" },
                  ...filters.markets.map((m) => ({
                    value: m.id,
                    label: `${m.name} · ${m.currencyCode}`,
                  })),
                ]}
              />
              {extraFilters}
            </div>
          </div>
          <PanelLoaderStage
            loading={!!loading}
            loaderLabel={loaderLabel ?? "Loading…"}
            minHeight={360}
          >
            <div className="p-3 sm:p-4">{children}</div>
          </PanelLoaderStage>
        </Panel>
      </div>
    </RequireRole>
  );
}

export function FinanceIndiaEmpty({
  title,
  reason,
}: {
  title: string;
  reason?: string | null;
}) {
  return (
    <p className="rounded-lg border border-line bg-[var(--paper-deep)]/40 px-3 py-4 text-sm text-muted">
      <span className="font-medium text-ink">{title}</span>
      <span className="mt-1 block">
        {reason || "This book is India / INR only. Select the India market."}
      </span>
    </p>
  );
}
