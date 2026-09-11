"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { RequireRole } from "@/components/require-role";
import {
  ListPagination,
  ListSearch,
  ListSelect,
} from "@/components/list-controls";
import { DateFilter } from "@/components/date-range-picker";
import { formatDateRangeLabel } from "@/lib/date-range";
import {
  Button,
  EmptyState,
  PageHeader,
  Panel,
  SoftBadge,
  StatusBadge,
  Tabs,
} from "@/components/ui-kit";
import { OrderLineThumbs } from "@/components/order-line-thumbs";
import { SectionLoader } from "@/components/loader";
import { PanelLoaderStage } from "@/components/ui/panel-loader-stage";
import { useToast } from "@/components/toast";
import {
  consoleApi,
  type ApiOrder,
  type ApiWarehouse,
  type ApiMarket,
} from "@/lib/api";
import { DESK_ELIGIBLE_STATUSES, pickPackDeskHref } from "@/lib/orders-desk";
import { usePollingResource } from "@/hooks/use-polling-resource";
import {
  ORDER_VIEWS,
  orderViewById,
  resolveOrderView,
  type OrderViewId,
} from "@/lib/orders-views";
import { orderDetailPath, ordersListHref, pickPackHref, ROUTES } from "@/lib/routes";
import {
  OrderStatus,
  STATUS_LABEL,
  formatMoney,
  formatDate,
} from "@/lib/mock-data";
import { orderPackSummary } from "@/components/order-fulfillment-packs";

const PAGE_SIZE = 20;

type PaymentFilter = "ALL" | "paid" | "unpaid" | "refunded";

function paymentBadge(o: ApiOrder): {
  label: string;
  tone?: "danger" | "olive" | "neutral";
} {
  if (o.refundStatus && o.refundStatus !== "NONE") {
    return { label: `Refund ${o.refundStatus}`, tone: "danger" };
  }
  if (o.status === "FAILED_PAYMENT") return { label: "Failed", tone: "danger" };
  if (o.status === "PENDING_PAYMENT") return { label: "Unpaid" };
  if (o.paidAt) return { label: "Paid", tone: "olive" };
  return { label: o.paymentLabel || "—" };
}

function ageHours(iso: string) {
  const ms = Date.now() - new Date(iso).getTime();
  return Math.max(0, Math.floor(ms / 3_600_000));
}

function parsePage(params: URLSearchParams) {
  const raw = Number(params.get("page") || "1");
  return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 1;
}

function parsePayment(params: URLSearchParams): PaymentFilter {
  const p = params.get("payment");
  if (p === "paid" || p === "unpaid" || p === "refunded") return p;
  return "ALL";
}

function stateFromParams(params: URLSearchParams) {
  return {
    view: resolveOrderView(params),
    q: params.get("q") || "",
    sort: params.get("sort") || "newest",
    page: parsePage(params),
    warehouseId: params.get("warehouse") || "ALL",
    dateFrom: params.get("dateFrom") || "",
    dateTo: params.get("dateTo") || "",
    paymentStatus: parsePayment(params),
    marketId: params.get("market") || "ALL",
  };
}

function OrdersInner() {
  const toast = useToast();
  const router = useRouter();
  const params = useSearchParams();
  const paramsKey = params.toString();
  const initial = useMemo(() => stateFromParams(params), [params]);

  const [view, setView] = useState<OrderViewId>(initial.view);
  const [q, setQ] = useState(initial.q);
  const [qDebounced, setQDebounced] = useState(initial.q);
  const [sort, setSort] = useState(initial.sort);
  const [page, setPage] = useState(initial.page);
  const [list, setList] = useState<ApiOrder[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [warehouses, setWarehouses] = useState<ApiWarehouse[]>([]);
  const [warehouseId, setWarehouseId] = useState(initial.warehouseId);
  const [dateFrom, setDateFrom] = useState(initial.dateFrom);
  const [dateTo, setDateTo] = useState(initial.dateTo);
  const [paymentStatus, setPaymentStatus] = useState<PaymentFilter>(
    initial.paymentStatus,
  );
  const [markets, setMarkets] = useState<ApiMarket[]>([]);
  const [marketId, setMarketId] = useState(initial.marketId);
  const [exporting, setExporting] = useState(false);
  const [counts, setCounts] = useState<Record<string, number>>({});

  const skipPageReset = useRef(true);
  const writingUrl = useRef(false);
  const lastWrittenHref = useRef("");

  const activeView = useMemo(() => orderViewById(view), [view]);

  const filterKey = `${view}|${qDebounced}|${sort}|${warehouseId}|${dateFrom}|${dateTo}|${paymentStatus}|${marketId}`;

  const refreshCounts = useCallback(() => {
    void consoleApi
      .orderCounts({
        warehouseId: warehouseId === "ALL" ? undefined : warehouseId,
        marketId: marketId === "ALL" ? undefined : marketId,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
      })
      .then(setCounts)
      .catch(() => {});
  }, [warehouseId, marketId, dateFrom, dateTo]);

  useEffect(() => {
    void consoleApi
      .listWarehouses({ activeOnly: true })
      .then(setWarehouses)
      .catch(() => {});
    void consoleApi
      .listMarketsAdmin()
      .then(setMarkets)
      .catch(() => {});
  }, []);

  useEffect(() => {
    refreshCounts();
  }, [refreshCounts]);

  useEffect(() => {
    const t = setTimeout(() => setQDebounced(q), 250);
    return () => clearTimeout(t);
  }, [q]);

  // Reset page only when filters change after first paint — preserves ?page= on hydrate
  useEffect(() => {
    if (skipPageReset.current) {
      skipPageReset.current = false;
      return;
    }
    setPage(1);
  }, [filterKey]);

  // Clear payment when leaving All so URL/chips stay honest
  useEffect(() => {
    if (view !== "all" && paymentStatus !== "ALL") {
      setPaymentStatus("ALL");
    }
  }, [view, paymentStatus]);

  // State → URL
  useEffect(() => {
    const href = ordersListHref({
      view,
      q: qDebounced,
      warehouse: warehouseId,
      market: marketId,
      sort,
      page,
      payment: view === "all" ? paymentStatus : "ALL",
      dateFrom,
      dateTo,
    });
    if (href === lastWrittenHref.current) return;
    lastWrittenHref.current = href;
    writingUrl.current = true;
    router.replace(href, { scroll: false });
    queueMicrotask(() => {
      writingUrl.current = false;
    });
  }, [
    view,
    qDebounced,
    warehouseId,
    marketId,
    sort,
    page,
    paymentStatus,
    dateFrom,
    dateTo,
    router,
  ]);

  // URL → state (Back / Forward)
  useEffect(() => {
    if (writingUrl.current) return;
    const next = stateFromParams(new URLSearchParams(paramsKey));
    const href = ordersListHref({
      view: next.view,
      q: next.q,
      warehouse: next.warehouseId,
      market: next.marketId,
      sort: next.sort,
      page: next.page,
      payment: next.view === "all" ? next.paymentStatus : "ALL",
      dateFrom: next.dateFrom,
      dateTo: next.dateTo,
    });
    if (href === lastWrittenHref.current) return;
    lastWrittenHref.current = href;
    skipPageReset.current = true;
    setView(next.view);
    setQ(next.q);
    setQDebounced(next.q);
    setSort(next.sort);
    setPage(next.page);
    setWarehouseId(next.warehouseId);
    setDateFrom(next.dateFrom);
    setDateTo(next.dateTo);
    setPaymentStatus(next.view === "all" ? next.paymentStatus : "ALL");
    setMarketId(next.marketId);
  }, [paramsKey]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);

    const listParams: Parameters<typeof consoleApi.listOrders>[0] = {
      q: qDebounced || undefined,
      page,
      pageSize: PAGE_SIZE,
      sort,
      warehouseId: warehouseId === "ALL" ? undefined : warehouseId,
      dateFrom: dateFrom || undefined,
      dateTo: dateTo || undefined,
      paymentStatus:
        view === "all" && paymentStatus !== "ALL" ? paymentStatus : undefined,
      marketId: marketId === "ALL" ? undefined : marketId,
    };
    if (activeView.statuses?.length) {
      listParams.statuses = activeView.statuses;
    }

    consoleApi
      .listOrders(listParams)
      .then((res) => {
        if (cancelled) return;
        setList(res.items);
        setTotal(res.total);
        setTotalPages(res.totalPages);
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
    view,
    qDebounced,
    sort,
    page,
    warehouseId,
    dateFrom,
    dateTo,
    paymentStatus,
    marketId,
  ]);

  usePollingResource(
    async () => {
      const listParams: Parameters<typeof consoleApi.listOrders>[0] = {
        q: qDebounced || undefined,
        page,
        pageSize: PAGE_SIZE,
        sort,
        warehouseId: warehouseId === "ALL" ? undefined : warehouseId,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
        paymentStatus:
          view === "all" && paymentStatus !== "ALL" ? paymentStatus : undefined,
        marketId: marketId === "ALL" ? undefined : marketId,
      };
      if (activeView.statuses?.length) {
        listParams.statuses = activeView.statuses;
      }
      const res = await consoleApi.listOrders(listParams);
      setList(res.items);
      setTotal(res.total);
      setTotalPages(res.totalPages);
      refreshCounts();
    },
    { intervalMs: 15_000, immediate: false },
  );

  async function exportCsv() {
    setExporting(true);
    try {
      await consoleApi.exportOrdersCsv({
        statuses: activeView.statuses,
        q: qDebounced || undefined,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
        paymentStatus:
          view === "all" && paymentStatus !== "ALL" ? paymentStatus : undefined,
        marketId: marketId === "ALL" ? undefined : marketId,
        warehouseId: warehouseId === "ALL" ? undefined : warehouseId,
      });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setExporting(false);
    }
  }

  function clearFilters() {
    setWarehouseId("ALL");
    setMarketId("ALL");
    setDateFrom("");
    setDateTo("");
    setPaymentStatus("ALL");
    setSort("newest");
    setQ("");
    setQDebounced("");
  }

  const warehouseLabel =
    warehouseId === "ALL"
      ? null
      : warehouses.find((w) => w.id === warehouseId)?.code || "Warehouse";
  const marketLabel =
    marketId === "ALL"
      ? null
      : markets.find((m) => m.id === marketId)?.name || "Market";

  const activeFilterChips: { key: string; label: string; clear: () => void }[] =
    [];
  if (warehouseLabel) {
    activeFilterChips.push({
      key: "wh",
      label: `WH: ${warehouseLabel}`,
      clear: () => setWarehouseId("ALL"),
    });
  }
  if (marketLabel) {
    activeFilterChips.push({
      key: "market",
      label: marketLabel,
      clear: () => setMarketId("ALL"),
    });
  }
  if (dateFrom || dateTo) {
    activeFilterChips.push({
      key: "dates",
      label: formatDateRangeLabel(dateFrom, dateTo),
      clear: () => {
        setDateFrom("");
        setDateTo("");
      },
    });
  }
  if (view === "all" && paymentStatus !== "ALL") {
    activeFilterChips.push({
      key: "pay",
      label: `Payment: ${paymentStatus}`,
      clear: () => setPaymentStatus("ALL"),
    });
  }
  if (sort !== "newest") {
    activeFilterChips.push({
      key: "sort",
      label: `Sort: ${sort}`,
      clear: () => setSort("newest"),
    });
  }

  const showOverlay = loading;
  const dimWhileLoading = loading && list.length > 0;

  return (
    <div className="animate-fade-up">
      <PageHeader
        title="Orders"
        description="Work queues for payment, confirmation, and fulfillment — warehouse work stays in Pick & pack."
        actions={
          <div className="flex flex-wrap gap-2">
            <Link href={ROUTES.ordersCreate}>
              <Button size="sm">Create order</Button>
            </Link>
            <Button
              size="sm"
              variant="secondary"
              loading={exporting}
              onClick={() => void exportCsv()}
            >
              Export CSV
            </Button>
            <Link href={ROUTES.pickPack}>
              <Button size="sm" variant="secondary">
                Pick & pack desk
              </Button>
            </Link>
          </div>
        }
      />

      <Panel flush className="overflow-hidden">
        <Tabs
          className="px-2 sm:px-3"
          value={view}
          onChange={(v) => setView(v as OrderViewId)}
          options={ORDER_VIEWS.map((v) => ({
            value: v.id,
            label: v.label,
            count: counts[v.countKey],
          }))}
        />

        <div className="sticky top-0 z-[1] border-b border-line bg-[var(--paper-deep)]/95 backdrop-blur-sm">
          <div className="flex flex-wrap items-center gap-2 px-3 py-2">
            <ListSearch
              value={q}
              onChange={setQ}
              placeholder="Order, AWB, phone, email…"
            />
            {warehouses.length > 1 ? (
            <ListSelect
              label="Warehouse"
              value={warehouseId}
              onChange={setWarehouseId}
              options={[
                { value: "ALL", label: "All WH" },
                ...warehouses.map((w) => ({
                  value: w.id,
                  label: w.code,
                })),
              ]}
            />
            ) : null}
            {view === "all" ? (
              <ListSelect
                label="Payment"
                value={paymentStatus}
                onChange={(v) => setPaymentStatus(v as PaymentFilter)}
                options={[
                  { value: "ALL", label: "All payments" },
                  { value: "paid", label: "Paid" },
                  { value: "unpaid", label: "Unpaid" },
                  { value: "refunded", label: "Refunded" },
                ]}
              />
            ) : null}
            <ListSelect
              label="Market"
              value={marketId}
              onChange={setMarketId}
              options={[
                { value: "ALL", label: "All markets" },
                ...markets.map((m) => ({
                  value: m.id,
                  label: m.name,
                })),
              ]}
            />
            <DateFilter
              from={dateFrom}
              to={dateTo}
              onChange={({ from, to }) => {
                setDateFrom(from);
                setDateTo(to);
              }}
            />
            <ListSelect
              label="Sort"
              value={sort}
              onChange={setSort}
              options={[
                { value: "newest", label: "Newest" },
                { value: "oldest", label: "Oldest" },
                { value: "total_desc", label: "Total ↓" },
                { value: "total_asc", label: "Total ↑" },
              ]}
            />
          </div>
          {activeFilterChips.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5 border-t border-line/70 px-3 py-1.5">
              <span className="text-[10px] font-medium uppercase tracking-wide text-muted">
                Active
              </span>
              {activeFilterChips.map((chip) => (
                <button
                  key={chip.key}
                  type="button"
                  onClick={chip.clear}
                  className="inline-flex items-center gap-1 rounded-md bg-surface-solid px-2 py-0.5 text-[11px] text-ink ring-1 ring-line hover:bg-[var(--paper-deep)]"
                >
                  {chip.label}
                  <span className="text-muted" aria-hidden>
                    ×
                  </span>
                </button>
              ))}
              <button
                type="button"
                onClick={clearFilters}
                className="ml-1 text-[11px] font-medium text-[var(--accent)] hover:underline"
              >
                Clear all
              </button>
            </div>
          ) : null}
        </div>

        <PanelLoaderStage
          loading={showOverlay}
          loaderLabel="Loading orders…"
          stageKey={`${view}-${page}-${qDebounced}`}
          minHeight={420}
          dimContent={dimWhileLoading}
        >
          <div className="overflow-x-auto">
            <table className="console-table console-table--dense min-w-[960px]">
              <thead>
                <tr>
                  <th className="w-14" />
                  <th>Order</th>
                  <th>Customer</th>
                  <th>WH / Packs</th>
                  <th>Courier / AWB</th>
                  <th>Market</th>
                  <th>Payment</th>
                  <th>Status</th>
                  <th>Total</th>
                  <th>When</th>
                  <th className="w-24" />
                </tr>
              </thead>
              <tbody className="table-enter">
                {list.map((o) => {
                  const packInfo = orderPackSummary(o);
                  const status = o.status as OrderStatus;
                  const pay = paymentBadge(o);
                  const hours =
                    status === "PAID" ? ageHours(o.paidAt || o.createdAt) : 0;
                  const canDesk = DESK_ELIGIBLE_STATUSES.has(status);
                  return (
                    <tr
                      key={o.id}
                      className="cursor-pointer transition-colors hover:bg-[var(--paper-deep)]/50"
                      onClick={() => router.push(orderDetailPath(o.id))}
                    >
                      <td onClick={(e) => e.stopPropagation()}>
                        <OrderLineThumbs items={o.items} />
                      </td>
                      <td>
                        <Link
                          href={orderDetailPath(o.id)}
                          className="font-medium hover:text-[var(--accent)]"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {o.orderNumber}
                        </Link>
                        <p className="truncate text-[11px] leading-snug text-muted">
                          {o.items[0]?.productName || "—"}
                          {o.items.length > 1
                            ? ` +${o.items.length - 1}`
                            : ""}
                        </p>
                        {packInfo.packCount > 1 ? (
                          <p className="mt-0.5 text-[10px] uppercase tracking-wide text-muted">
                            {packInfo.packCount} packs
                          </p>
                        ) : null}
                        {status === "PAID" && hours > 0 ? (
                          <p className="mt-0.5 text-[10px] text-[var(--accent)]">
                            Waiting {hours}h
                          </p>
                        ) : null}
                      </td>
                      <td>
                        <p className="leading-snug">{o.shipping.name || o.email}</p>
                        <p className="text-[11px] leading-snug text-muted">
                          {o.shipping.city}
                          {o.shipping.state ? `, ${o.shipping.state}` : ""}
                        </p>
                      </td>
                      <td className="text-xs">{packInfo.whLabel}</td>
                      <td className="max-w-[140px] truncate text-xs">
                        {packInfo.awbLabel}
                      </td>
                      <td className="text-xs text-muted">
                        {o.marketName || o.presentmentCurrency || "—"}
                      </td>
                      <td>
                        <SoftBadge
                          tone={
                            pay.tone === "olive"
                              ? "olive"
                              : pay.tone === "danger"
                                ? "danger"
                                : "neutral"
                          }
                        >
                          {pay.label}
                        </SoftBadge>
                      </td>
                      <td>
                        <div className="flex flex-col items-start gap-1">
                          <StatusBadge
                            status={o.status}
                            label={STATUS_LABEL[status] || o.status}
                          />
                          {o.care?.returnOpen ? (
                            <SoftBadge>Return open</SoftBadge>
                          ) : null}
                          {o.care?.refundOpen ? (
                            <SoftBadge>Refund pending</SoftBadge>
                          ) : null}
                        </div>
                      </td>
                      <td className="font-medium tabular-nums">
                        {formatMoney(
                          o.totalPaise / 100,
                          o.presentmentCurrency || "INR",
                        )}
                      </td>
                      <td className="text-muted">{formatDate(o.createdAt)}</td>
                      <td onClick={(e) => e.stopPropagation()}>
                        {canDesk ? (
                          <Link
                            href={pickPackDeskHref(o)}
                            className="text-[12px] font-medium text-[var(--accent)] hover:underline"
                          >
                            Desk
                          </Link>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
                {!loading && list.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="!p-0">
                      <EmptyState
                        title={activeView.emptyTitle}
                        description={activeView.emptyDescription}
                        action={
                          view === "pick" ? (
                            <Link href={pickPackHref({ stage: "to_pick" })}>
                              <Button size="sm" variant="secondary">
                                Open Pick & pack
                              </Button>
                            </Link>
                          ) : view === "label" ? (
                            <Link href={pickPackHref({ stage: "waybill" })}>
                              <Button size="sm" variant="secondary">
                                Open label desk
                              </Button>
                            </Link>
                          ) : view === "confirm" ? (
                            <Link href={ROUTES.pickPack}>
                              <Button size="sm" variant="secondary">
                                Open Pick & pack
                              </Button>
                            </Link>
                          ) : undefined
                        }
                      />
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </PanelLoaderStage>

        <ListPagination
          page={page}
          totalPages={totalPages}
          total={total}
          pageSize={PAGE_SIZE}
          onPageChange={setPage}
        />
      </Panel>
    </div>
  );
}

export default function OrdersPage() {
  return (
    <RequireRole permission="orders.read">
      <Suspense
        fallback={
          <SectionLoader label="Loading orders…" minHeightClass="min-h-[480px]" />
        }
      >
        <OrdersInner />
      </Suspense>
    </RequireRole>
  );
}
