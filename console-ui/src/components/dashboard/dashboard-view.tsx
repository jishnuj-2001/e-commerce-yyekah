"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { DateRangePicker } from "@/components/date-range-picker";
import { DashboardAnalytics } from "@/components/dashboard/dashboard-analytics";
import {
  DashboardKpiCard,
  DashboardOpsQueue,
} from "@/components/dashboard/dashboard-metrics";
import {
  DashboardQuickLinks,
  DashboardStoreContext,
} from "@/components/dashboard/dashboard-quick-links";
import {
  DashboardAlerts,
  DashboardRecentOrders,
  DashboardTopProducts,
} from "@/components/dashboard/dashboard-recents";
import { DemandHighlightsPanel } from "@/components/dashboard/demand-highlights";
import { InfrastructureAlertBanner } from "@/components/infrastructure/infrastructure-alert-banner";
import { useToast } from "@/components/toast";
import { Button, DashboardSkeleton, PageHeader } from "@/components/ui-kit";
import { consoleApi } from "@/lib/api";
import { rangeForPreset, type DatePreset } from "@/lib/date-range";
import { formatINR } from "@/lib/mock-data";
import { ROUTES } from "@/lib/routes";

type Tab = "overview" | "analytics";

const TABS: { id: Tab; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "analytics", label: "Analytics" },
];

export function DashboardView() {
  const toast = useToast();
  const [tab, setTab] = useState<Tab>("overview");
  const [preset, setPreset] = useState<DatePreset>("30");
  const [applied, setApplied] = useState(() => rangeForPreset("30"));
  const [ops, setOps] = useState<Awaited<
    ReturnType<typeof consoleApi.dashboard>
  > | null>(null);
  const [pendingStuck, setPendingStuck] = useState(0);
  const [data, setData] = useState<Awaited<
    ReturnType<typeof consoleApi.analytics>
  > | null>(null);
  const [alerts, setAlerts] = useState<
    { id: string; title: string; href?: string | null }[]
  >([]);
  const [chartsLoading, setChartsLoading] = useState(true);
  const [opsStrip, setOpsStrip] = useState<{
    collectionTitle: string | null;
    periodCode: string | null;
    maintenanceMode: boolean;
    checkoutPaused: boolean;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      consoleApi.dashboard(),
      consoleApi.orderCounts().catch(() => null),
      consoleApi.listAlerts().catch(() => null),
      consoleApi.getSettings().catch(() => null),
      consoleApi.listCollections().catch(() => null),
    ])
      .then(([dash, counts, alertRes, settings, collections]) => {
        if (cancelled) return;
        setOps(dash);
        if (counts && typeof counts.pendingStuck === "number") {
          setPendingStuck(counts.pendingStuck);
        }
        if (alertRes?.items) {
          setAlerts(
            alertRes.items.slice(0, 6).map((a) => ({
              id: a.id,
              title: a.title,
              href: a.href,
            })),
          );
        }
        const featured =
          collections?.find((c) => c.featuredOnHome && c.status === "LIVE") ||
          collections?.find((c) => c.status === "LIVE") ||
          collections?.[0] ||
          null;
        setOpsStrip({
          collectionTitle: featured?.title ?? null,
          periodCode: featured?.periodCode ?? null,
          maintenanceMode: Boolean(settings?.maintenanceMode),
          checkoutPaused: Boolean(settings?.checkoutPaused),
        });
      })
      .catch((e) => {
        if (!cancelled) toast.error((e as Error).message);
      });
    return () => {
      cancelled = true;
    };
  }, [toast]);

  useEffect(() => {
    let cancelled = false;
    setChartsLoading(true);
    consoleApi
      .analytics({ from: applied.from, to: applied.to })
      .then((analytics) => {
        if (!cancelled) setData(analytics);
      })
      .catch((e) => {
        if (!cancelled) toast.error((e as Error).message);
      })
      .finally(() => {
        if (!cancelled) setChartsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [applied.from, applied.to, toast]);

  const k = data?.kpis;
  const charts = data?.charts;
  const deltas = data?.deltas;

  const revenueSeries = useMemo(
    () =>
      (charts?.revenueByDay || []).map((d) => ({
        revenue: d.revenuePaise / 100,
        orders: d.orders,
      })),
    [charts?.revenueByDay],
  );

  const userSeries = useMemo(
    () => (charts?.usersByDay || []).map((d) => d.newCustomers),
    [charts?.usersByDay],
  );

  const opsItems = useMemo(
    () => [
      {
        label: "To pack",
        value: ops?.toPack ?? 0,
        href: ROUTES.pickPack,
        hint: "Paid, waiting on desk",
        urgent: (ops?.toPack ?? 0) > 0,
      },
      {
        label: "Low stock",
        value: ops?.lowStock ?? 0,
        href: ROUTES.inventory,
        hint: "At or below reorder",
        urgent: (ops?.lowStock ?? 0) > 0,
      },
      {
        label: "Returns",
        value: ops?.openReturns ?? 0,
        href: ROUTES.support,
        hint: "Open support tickets",
        urgent: (ops?.openReturns ?? 0) > 0,
      },
      {
        label: "Stuck payments",
        value: pendingStuck || k?.pendingStuck || 0,
        href: `${ROUTES.orders}?view=payment`,
        hint: "Pending over 30 min",
        urgent: (pendingStuck || k?.pendingStuck || 0) > 0,
      },
    ],
    [ops, pendingStuck, k?.pendingStuck],
  );

  const showSkeleton = !ops || chartsLoading || !data || !k;

  return (
    <>
      <PageHeader
        eyebrow="Console"
        title="Dashboard"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <DateRangePicker
              from={applied.from}
              to={applied.to}
              preset={preset}
              onPreset={(p, next) => {
                setPreset(p);
                setApplied(next);
              }}
              onApply={(next) => {
                setPreset("custom");
                setApplied(next);
              }}
            />
            <Link href={ROUTES.pickPack}>
              <Button size="sm">Pick & pack</Button>
            </Link>
          </div>
        }
      />

      <nav className="mb-4 flex flex-wrap gap-1 border-b border-line">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`interactive border-b-2 px-3 py-2 text-sm font-medium transition-colors ${
              tab === t.id
                ? "border-[var(--accent)] text-ink"
                : "border-transparent text-muted hover:text-ink"
            }`}
          >
            {t.label}
          </button>
        ))}
      </nav>

      {showSkeleton ? (
        <DashboardSkeleton />
      ) : tab === "overview" ? (
        <div className="space-y-4">
          {opsStrip ? (
            <DashboardStoreContext
              periodCode={opsStrip.periodCode}
              collectionTitle={opsStrip.collectionTitle}
              maintenanceMode={opsStrip.maintenanceMode}
              checkoutPaused={opsStrip.checkoutPaused}
            />
          ) : null}

          <DashboardOpsQueue items={opsItems} />

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <DashboardKpiCard
              label="Revenue"
              value={formatINR(k.revenuePaise / 100)}
              deltaPct={deltas?.revenuePct}
              spark={revenueSeries.map((d) => d.revenue)}
            />
            <DashboardKpiCard
              label="Orders"
              value={String(k.orderCount)}
              deltaPct={deltas?.ordersPct}
              spark={revenueSeries.map((d) => d.orders)}
            />
            <DashboardKpiCard
              label="AOV"
              value={formatINR(k.aovPaise / 100)}
              deltaPct={deltas?.aovPct}
            />
            <DashboardKpiCard
              label="New customers"
              value={String(k.newCustomers)}
              deltaPct={deltas?.customersPct}
              spark={userSeries}
            />
          </div>

          <div className="grid gap-4 xl:grid-cols-3">
            <div className="space-y-4 xl:col-span-2">
              <div className="rounded-[10px] border border-line bg-surface-solid">
                <div className="flex items-center justify-between border-b border-line px-4 py-3">
                  <div>
                    <p className="text-sm font-semibold text-ink">Recent orders</p>
                    <p className="text-[11px] text-muted">Latest activity on demand</p>
                  </div>
                  <Link
                    href={ROUTES.orders}
                    className="text-xs font-medium text-[var(--accent)] hover:underline"
                  >
                    View all →
                  </Link>
                </div>
                <DashboardRecentOrders orders={ops.recent} />
              </div>

              <div className="rounded-[10px] border border-line bg-surface-solid">
                <div className="flex items-center justify-between border-b border-line px-4 py-3">
                  <div>
                    <p className="text-sm font-semibold text-ink">Top products</p>
                    <p className="text-[11px] text-muted">Paid revenue in selected range</p>
                  </div>
                  <Link
                    href={ROUTES.catalog}
                    className="text-xs font-medium text-[var(--accent)] hover:underline"
                  >
                    Catalog →
                  </Link>
                </div>
                <DashboardTopProducts products={data.tables.topProducts} />
              </div>
            </div>

            <div className="space-y-4">
              <DashboardAlerts alerts={alerts} />
              <InfrastructureAlertBanner />
              <DemandHighlightsPanel />
              <DashboardQuickLinks />
            </div>
          </div>
        </div>
      ) : charts ? (
        <DashboardAnalytics
          charts={charts}
          topProducts={data.tables.topProducts}
          insights={data.insights}
        />
      ) : null}
    </>
  );
}
