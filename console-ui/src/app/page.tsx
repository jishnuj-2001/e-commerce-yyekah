"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip as ReTooltip,
  XAxis,
  YAxis,
} from "recharts";
import { DateRangePicker } from "@/components/date-range-picker";
import { RequireRole } from "@/components/require-role";
import { Thumb } from "@/components/thumb";
import { Button, StatusBadge, DashboardSkeleton, Panel, SoftBadge } from "@/components/ui-kit";
import { InfoTip } from "@/components/tooltip";
import { useTheme } from "@/components/theme-provider";
import { useToast } from "@/components/toast";
import { consoleApi } from "@/lib/api";
import { rangeForPreset, type DatePreset } from "@/lib/date-range";
import {
  STATUS_LABEL,
  OrderStatus,
  formatINR,
  formatDate,
} from "@/lib/mock-data";

function useChartTheme() {
  const { theme } = useTheme();
  const dark = theme === "dark";
  return {
    revenue: "#C45C3E",
    revenueFill: dark ? "rgba(196, 92, 62, 0.22)" : "rgba(196, 92, 62, 0.14)",
    expense: dark ? "#94A3B8" : "#64748B",
    orders: dark ? "#E2E8F0" : "#0F172A",
    users: "#3B82F6",
    growth: "#10B981",
    growthFill: dark ? "rgba(16, 185, 129, 0.18)" : "rgba(5, 150, 105, 0.12)",
    barSize: dark ? "#E2E8F0" : "#0F172A",
    barPrice: "#C45C3E",
    grid: dark ? "rgba(255,255,255,0.06)" : "rgba(15,23,42,0.06)",
    tick: dark ? "#94A3B8" : "#64748B",
  };
}

const PIE_COLORS_LIGHT = [
  "#0F172A",
  "#C45C3E",
  "#2563EB",
  "#059669",
  "#B08D57",
  "#64748B",
];
const PIE_COLORS_DARK = [
  "#E2E8F0",
  "#E07A5F",
  "#60A5FA",
  "#34D399",
  "#D4A574",
  "#94A3B8",
];

const tooltipWrap = {
  zIndex: 120,
  pointerEvents: "none" as const,
  outline: "none",
};
const CHART_MARGIN = { top: 8, right: 12, left: 4, bottom: 4 };

type MixRow = { name: string; revenuePaise?: number; units?: number };

function Spark({ values }: { values: number[] }) {
  if (values.length < 2) return null;
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const span = Math.max(1, max - min);
  const line = values
    .map((v, i) => {
      const x = (i / (values.length - 1)) * 72;
      const y = 22 - ((v - min) / span) * 18;
      return `${x},${y}`;
    })
    .join(" ");
  return (
    <svg viewBox="0 0 72 24" className="h-6 w-[4.5rem] text-ink" aria-hidden>
      <polygon
        fill="currentColor"
        opacity="0.1"
        points={`0,24 ${line} 72,24`}
      />
      <polyline
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
        strokeLinecap="round"
        points={line}
      />
    </svg>
  );
}

function ChartHead({ title, info }: { title: string; info: string }) {
  return (
    <div className="mb-3 flex items-center gap-1.5">
      <h2 className="text-sm font-semibold text-ink">{title}</h2>
      <InfoTip content={info} />
    </div>
  );
}

function MixList({
  title,
  info,
  rows,
  colors,
}: {
  title: string;
  info: string;
  rows: { name: string; value: number }[];
  colors: string[];
}) {
  const total = rows.reduce((s, r) => s + r.value, 0) || 1;
  return (
    <div className="min-w-0">
      <ChartHead title={title} info={info} />
      {rows.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted">No mix yet</p>
      ) : (
        <div className="flex items-center gap-4">
          <div className="chart-panel h-[7.5rem] w-[7.5rem] shrink-0">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={rows}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={28}
                  outerRadius={46}
                  strokeWidth={0}
                  paddingAngle={1.5}
                >
                  {rows.map((_, i) => (
                    <Cell key={i} fill={colors[i % colors.length]} />
                  ))}
                </Pie>
                <ReTooltip
                  formatter={(v) => formatINR(Number(v))}
                  contentStyle={undefined}
                  wrapperClassName="chart-tooltip-wrap"
                  wrapperStyle={tooltipWrap}
                  allowEscapeViewBox={{ x: false, y: false }}
                  content={({ active, payload, label }) => {
                    if (!active || !payload?.length) return null;
                    return (
                      <div className="chart-tooltip">
                        {label ? <p className="recharts-tooltip-label">{label}</p> : null}
                        {payload.map((p, i) => (
                          <p key={i} className="recharts-tooltip-item">
                            {p.name}: {formatINR(Number(p.value))}
                          </p>
                        ))}
                      </div>
                    );
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <ul className="min-w-0 flex-1 space-y-2">
            {rows.slice(0, 4).map((r, i) => (
              <li key={r.name} className="flex items-center gap-2 text-xs">
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ background: colors[i % colors.length] }}
                />
                <span className="min-w-0 flex-1 truncate text-ink">{r.name}</span>
                <span className="font-mono text-muted">
                  {Math.round((r.value / total) * 100)}%
                </span>
          </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function Delta({ pct }: { pct?: number }) {
  if (pct === undefined || Number.isNaN(pct)) return null;
  const up = pct >= 0;
  return (
    <p
      className={`mt-1 text-[11px] ${up ? "text-olive" : "text-[var(--danger)]"}`}
    >
      {up ? "▲" : "▼"} {Math.abs(pct).toFixed(1)}% vs prior
    </p>
  );
}

export default function DashboardPage() {
  const toast = useToast();
  const CHART = useChartTheme();
  const { theme } = useTheme();
  const PIE_COLORS = theme === "dark" ? PIE_COLORS_DARK : PIE_COLORS_LIGHT;
  const tipStyle = {
    borderRadius: 12,
    border: "0",
    fontSize: 12,
    background: "var(--menu-bg)",
    color: "var(--ink)",
    boxShadow: "var(--glass-shadow-hover)",
    backdropFilter: "blur(18px)",
  };
  const tipItem = { color: "var(--ink-soft)" };
  const tipLabel = { color: "var(--ink)", fontWeight: 600 };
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
  const insights = data?.insights || [];

  const revenueSeries = useMemo(
    () =>
      (charts?.revenueByDay || []).map((d) => ({
        date: d.date.slice(5),
        revenue: d.revenuePaise / 100,
        orders: d.orders,
        expense: (d.expensePaise ?? 0) / 100,
      })),
    [charts],
  );
  const growthSeries = useMemo(() => {
    let cumulative = 0;
    return revenueSeries.map((d, i) => {
      cumulative += d.revenue;
      const prev = i > 0 ? revenueSeries[i - 1].revenue : null;
      const dayGrowthPct =
        prev !== null && prev > 0
          ? Math.round(((d.revenue - prev) / prev) * 1000) / 10
          : 0;
      return {
        date: d.date,
        cumulative,
        dayGrowthPct,
        revenue: d.revenue,
      };
    });
  }, [revenueSeries]);
  const userSeries = useMemo(
    () =>
      (charts?.usersByDay || []).map((d) => ({
        date: d.date.slice(5),
        users: d.newCustomers,
      })),
    [charts],
  );
  const sizeRows = useMemo(
    () =>
      (charts?.bySize || []).map((r) => ({
        name: r.name,
        units: r.units ?? 0,
      })),
    [charts],
  );
  const priceRows = useMemo(
    () =>
      (charts?.byPriceBand || []).map((r) => ({
        name: r.name,
        units: r.units ?? 0,
      })),
    [charts],
  );

  const mix = (rows?: MixRow[]) =>
    (rows || []).slice(0, 6).map((r) => ({
      name: r.name,
      value: (r.revenuePaise ?? 0) / 100,
    }));

  const showSkeleton = !ops || chartsLoading || !data || !k;

  const live = [
    {
      label: "To pack",
      value: String(ops?.toPack ?? 0),
      href: "/pick-pack",
      hint: "Paid, waiting on the desk",
    },
    {
      label: "Low SKUs",
      value: String(ops?.lowStock ?? 0),
      href: "/inventory",
      hint: "At or below reorder",
    },
    {
      label: "Returns",
      value: String(ops?.openReturns ?? 0),
      href: "/support",
      hint: "Open tickets",
    },
    {
      label: "Stuck pay",
      value: String(pendingStuck || k?.pendingStuck || 0),
      href: "/orders?status=PENDING_PAYMENT",
      hint: "Pending over 30 min",
    },
  ];

  return (
    <RequireRole roles="staff">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted">
            Overview
          </p>
          <h1 className="mt-0.5 text-xl font-semibold tracking-tight text-ink">
            How the shop is doing
          </h1>
        </div>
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
          <Link href="/pick-pack">
            <Button size="sm">Pick & pack</Button>
          </Link>
        </div>
      </div>

      {showSkeleton || !ops || !k || !data ? (
        <DashboardSkeleton />
      ) : (
        <div className="space-y-4">
          <Panel className="!p-4 lg:!p-5">
            <div className="flex flex-wrap items-end gap-x-8 gap-y-3">
              {live.map((item) => (
                <Link
                  key={item.label}
                  href={item.href}
                  className="interactive group min-w-[5.5rem] rounded-xl p-1"
                >
                  <p className="text-[11px] font-medium text-muted">{item.label}</p>
                  <p className="mt-0.5 font-mono text-2xl font-semibold tracking-tight text-ink group-hover:text-terracotta">
                    {item.value}
                  </p>
                  <p className="mt-0.5 text-[11px] text-muted">{item.hint}</p>
                </Link>
              ))}
              <div className="min-w-[12rem] flex-1 border-l border-line/70 pl-6">
                <p className="text-[11px] font-medium text-muted">Needs action</p>
                {alerts.length === 0 ? (
                  <p className="mt-1.5 text-xs text-muted">All quiet.</p>
                ) : (
                  <ul className="mt-1.5 space-y-1">
                    {alerts.slice(0, 3).map((a) => (
                      <li key={a.id}>
                        <Link
                          href={a.href || "/"}
                          className="interactive line-clamp-1 text-xs text-ink hover:text-terracotta"
                        >
                          {a.title}
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </Panel>

          <Panel className="!py-3 !px-4">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
              <Link
                href="/collections"
                className="interactive text-ink-soft hover:text-terracotta"
              >
                <span className="text-muted">Collection</span>
                <span className="ml-1.5 font-medium text-ink">
                  {opsStrip?.periodCode
                    ? `${opsStrip.periodCode} · ${opsStrip.collectionTitle}`
                    : opsStrip?.collectionTitle || "Manage"}
                </span>
              </Link>
              <span className="hidden text-line sm:inline" aria-hidden>
                ·
              </span>
              <Link
                href="/demand"
                className="interactive font-medium text-ink-soft hover:text-terracotta"
              >
                Demand
              </Link>
              {opsStrip?.maintenanceMode || opsStrip?.checkoutPaused ? (
                <>
                  <span className="hidden text-line sm:inline" aria-hidden>
                    ·
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    {opsStrip.maintenanceMode ? (
                      <SoftBadge tone="danger">Maintenance</SoftBadge>
                    ) : null}
                    {opsStrip.checkoutPaused ? (
                      <SoftBadge tone="gold">Checkout paused</SoftBadge>
                    ) : null}
                  </div>
                </>
              ) : null}
            </div>
          </Panel>

          <Panel className="!p-0 overflow-hidden">
            <div className="grid grid-cols-2 md:grid-cols-4">
              {(
                [
                  [
                    "Revenue",
                    formatINR(k.revenuePaise / 100),
                    deltas?.revenuePct,
                    revenueSeries.map((d) => d.revenue),
                    "Paid GMV in this window vs the previous window of the same length.",
                  ],
                  [
                    "Orders",
                    String(k.orderCount),
                    deltas?.ordersPct,
                    revenueSeries.map((d) => d.orders),
                    "Paid orders in range.",
                  ],
                  [
                    "AOV",
                    formatINR(k.aovPaise / 100),
                    deltas?.aovPct,
                    [] as number[],
                    "Average paid order value.",
                  ],
                  [
                    "New customers",
                    String(k.newCustomers),
                    deltas?.customersPct,
                    userSeries.map((d) => d.users),
                    "Customer accounts created in range.",
                  ],
                ] as const
              ).map(([label, value, pct, spark, info], i) => (
                <div
                  key={label}
                  className={`interactive py-5 ${
                    i % 2 === 0 ? "pr-4 pl-4 lg:pl-5" : "px-4 lg:px-5"
                  } md:px-6 ${
                    i < 3 ? "md:border-r md:border-line/60" : ""
                  } ${i < 2 ? "border-b border-line/60 md:border-b-0" : ""}`}
                >
                  <p className="flex items-center gap-1 text-[11px] font-medium text-muted">
                    {label}
                    <InfoTip content={info} />
                  </p>
                  <div className="mt-1 flex items-end justify-between gap-2">
                    <p className="font-mono text-2xl font-semibold tracking-tight text-ink">
                      {value}
                    </p>
                    <Spark values={[...spark]} />
                  </div>
                  <Delta pct={pct} />
                </div>
              ))}
            </div>
          </Panel>

          {insights.length ? (
            <Panel className="!py-3">
              <div className="space-y-1">
                {insights.slice(0, 3).map((line) => (
                  <p
                    key={line}
                    className="text-[12px] leading-relaxed text-ink-soft"
                  >
                    {line}
                  </p>
                ))}
              </div>
            </Panel>
          ) : null}

          <Panel>
            <ChartHead
              title="Revenue vs expense"
              info="Paid GMV (area) against ledger OUT (line). Hover a day for exact rupees."
            />
            <div className="mt-1 flex items-center gap-4 text-[11px] text-muted">
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ background: CHART.revenue }}
                />{" "}
                Revenue
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ background: CHART.expense }}
                />{" "}
                Expense
              </span>
            </div>
            <div className="chart-panel mt-3 h-64">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={revenueSeries}>
                  <CartesianGrid stroke={CHART.grid} vertical={false} />
                  <XAxis
                    dataKey="date"
                    tick={{ fontSize: 11, fill: CHART.tick }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: CHART.tick }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) =>
                      v >= 1000 ? `${Math.round(v / 1000)}k` : String(v)
                    }
                  />
                  <ReTooltip
                    formatter={(v, name) =>
                      name === "orders" ? String(v) : formatINR(Number(v))
                    }
                    contentStyle={tipStyle}
                    itemStyle={tipItem}
                    labelStyle={tipLabel}
                    wrapperStyle={tooltipWrap}
                    allowEscapeViewBox={{ x: false, y: false }}
                  />
                  <Area
                    type="monotone"
                    dataKey="revenue"
                    stroke={CHART.revenue}
                    fill={CHART.revenueFill}
                    strokeWidth={2.2}
                  />
                  <Line
                    type="monotone"
                    dataKey="expense"
                    stroke={CHART.expense}
                    strokeWidth={2}
                    strokeDasharray="4 4"
                    dot={false}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </Panel>

          <Panel>
            <ChartHead
              title="Revenue growth"
              info="Cumulative paid GMV across the window (area) and day-over-day % change (line)."
            />
            <div className="mt-1 flex items-center gap-4 text-[11px] text-muted">
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ background: CHART.growth }}
                />{" "}
                Cumulative GMV
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-0.5 w-3 bg-[#0F172A]" /> Day growth %
              </span>
            </div>
            <div className="chart-panel mt-3 h-56">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={growthSeries}>
                  <CartesianGrid stroke={CHART.grid} vertical={false} />
                  <XAxis
                    dataKey="date"
                    tick={{ fontSize: 11, fill: CHART.tick }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    yAxisId="cum"
                    tick={{ fontSize: 11, fill: CHART.tick }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) =>
                      v >= 1000 ? `${Math.round(v / 1000)}k` : String(v)
                    }
                  />
                  <YAxis
                    yAxisId="pct"
                    orientation="right"
                    tick={{ fontSize: 11, fill: CHART.tick }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => `${v}%`}
                  />
                  <ReTooltip
                    formatter={(v, name) =>
                      name === "dayGrowthPct"
                        ? `${Number(v).toFixed(1)}%`
                        : formatINR(Number(v))
                    }
                    contentStyle={tipStyle}
                    itemStyle={tipItem}
                    labelStyle={tipLabel}
                    wrapperStyle={tooltipWrap}
                    allowEscapeViewBox={{ x: false, y: false }}
                  />
                  <Area
                    yAxisId="cum"
                    type="monotone"
                    dataKey="cumulative"
                    name="Cumulative"
                    stroke={CHART.growth}
                    fill={CHART.growthFill}
                    strokeWidth={2.2}
                  />
                  <Line
                    yAxisId="pct"
                    type="monotone"
                    dataKey="dayGrowthPct"
                    name="dayGrowthPct"
                    stroke={CHART.orders}
                    strokeWidth={1.8}
                    dot={false}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </Panel>

          <div className="grid gap-4 lg:grid-cols-2">
            <Panel>
              <ChartHead
                title="Orders / day"
                info="Paid order count by day — kept separate from rupees so volume is readable."
              />
              <div className="chart-panel h-44">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={revenueSeries}>
                    <CartesianGrid stroke={CHART.grid} vertical={false} />
                    <XAxis
                      dataKey="date"
                      tick={{ fontSize: 11, fill: CHART.tick }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fontSize: 11, fill: CHART.tick }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <ReTooltip
                      contentStyle={tipStyle}
                    itemStyle={tipItem}
                    labelStyle={tipLabel}
                    wrapperStyle={tooltipWrap}
                    allowEscapeViewBox={{ x: false, y: false }}
                    />
                    <Line
                      type="monotone"
                      dataKey="orders"
                      stroke={CHART.orders}
                      strokeWidth={2.2}
                      dot={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </Panel>
            <Panel>
              <ChartHead
                title="New customers"
                info="New customer accounts created per day in the selected window."
              />
              <div className="chart-panel h-44">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={
                      userSeries.length
                        ? userSeries
                        : revenueSeries.map((d) => ({ date: d.date, users: 0 }))
                    }
                  >
                    <CartesianGrid stroke={CHART.grid} vertical={false} />
                    <XAxis
                      dataKey="date"
                      tick={{ fontSize: 11, fill: CHART.tick }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fontSize: 11, fill: CHART.tick }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <ReTooltip
                      contentStyle={tipStyle}
                    itemStyle={tipItem}
                    labelStyle={tipLabel}
                    wrapperStyle={tooltipWrap}
                    allowEscapeViewBox={{ x: false, y: false }}
                    />
                    <Line
                      type="monotone"
                      dataKey="users"
                      stroke={CHART.users}
                      strokeWidth={2.2}
                      dot={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </Panel>
          </div>

          <Panel>
            <div className="grid gap-8 lg:grid-cols-3">
              <MixList
                title="Category"
                info="Share of paid GMV by current product category."
                rows={mix(charts?.byCategory)}
                colors={PIE_COLORS}
              />
              <MixList
                title="Collection"
                info="Share of paid GMV by current collection."
                rows={mix(charts?.byCollection)}
                colors={PIE_COLORS}
              />
              <MixList
                title="Occasion"
                info="Share of paid GMV by occasion. Small slices are a restock or merchandising cue."
                rows={mix(charts?.byOccasion)}
                colors={PIE_COLORS}
              />
            </div>
          </Panel>

          <div className="grid gap-4 lg:grid-cols-2">
            <Panel>
              <ChartHead
                title="Sizes"
                info="Units sold by size on the order line — S vs L restock signal."
              />
              <div
                className="mt-1"
                style={{
                  height: Math.max(160, Math.min(280, sizeRows.length * 36 + 24)),
                }}
              >
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    layout="vertical"
                    data={sizeRows}
                    margin={CHART_MARGIN}
                  >
                    <CartesianGrid
                      stroke={CHART.grid}
                      horizontal={false}
                    />
                    <XAxis
                      type="number"
                      allowDecimals={false}
                      tick={{ fontSize: 11, fill: CHART.tick }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      type="category"
                      dataKey="name"
                      width={48}
                      tick={{ fontSize: 11, fill: CHART.tick }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <ReTooltip
                      contentStyle={tipStyle}
                    itemStyle={tipItem}
                    labelStyle={tipLabel}
                    wrapperStyle={tooltipWrap}
                    allowEscapeViewBox={{ x: false, y: false }}
                    />
                    <Bar
                      dataKey="units"
                      fill={CHART.barSize}
                      radius={[0, 4, 4, 0]}
                      barSize={14}
                    />
                  </BarChart>
                </ResponsiveContainer>
        </div>
            </Panel>
            <Panel>
              <ChartHead
                title="Price bands"
                info="Paid units by price bucket on the order line."
              />
              <div
                className="mt-1"
                style={{
                  height: Math.max(
                    160,
                    Math.min(280, priceRows.length * 36 + 24),
                  ),
                }}
              >
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    layout="vertical"
                    data={priceRows}
                    margin={CHART_MARGIN}
                  >
                    <CartesianGrid
                      stroke={CHART.grid}
                      horizontal={false}
                    />
                    <XAxis
                      type="number"
                      allowDecimals={false}
                      tick={{ fontSize: 11, fill: CHART.tick }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      type="category"
                      dataKey="name"
                      width={72}
                      tick={{ fontSize: 10, fill: CHART.tick }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <ReTooltip
                      contentStyle={tipStyle}
                    itemStyle={tipItem}
                    labelStyle={tipLabel}
                    wrapperStyle={tooltipWrap}
                    allowEscapeViewBox={{ x: false, y: false }}
                    />
                    <Bar
                      dataKey="units"
                      fill={CHART.barPrice}
                      radius={[0, 4, 4, 0]}
                      barSize={14}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Panel>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Panel>
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-sm font-semibold">Top products</h2>
                <Link
                  href="/catalog"
                  className="interactive text-xs font-medium text-ink-soft hover:text-ink"
                >
                  Catalog
                </Link>
              </div>
              <table className="console-table">
                <tbody>
                  {data.tables.topProducts.slice(0, 6).map((p) => (
                    <tr key={p.productId || p.name}>
                      <td className="w-12">
                        <Thumb src={p.imageUrl} alt="" />
                      </td>
                      <td className="font-medium">{p.name}</td>
                      <td className="font-mono text-xs">{p.units}</td>
                      <td className="text-right font-mono text-xs">
                        {formatINR(p.revenuePaise / 100)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Panel>
            <Panel>
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-sm font-semibold">Recent orders</h2>
                <Link
                  href="/orders"
                  className="interactive text-xs font-medium text-ink-soft hover:text-ink"
                >
                  View all
                </Link>
              </div>
              <table className="console-table">
                <tbody>
                  {ops.recent.map((o) => {
                    const images =
                      o.productImages?.length
                        ? o.productImages
                        : o.imageUrl
                          ? [o.imageUrl]
                          : [];
                    return (
                    <tr key={o.id}>
                      <td className="w-[4.5rem]">
                        <div className="flex items-center -space-x-2">
                          {images.length === 0 ? (
                            <Thumb src={null} alt="" />
                          ) : (
                            images.slice(0, 4).map((src, i) => (
                              <Thumb
                                key={`${o.id}-${i}`}
                                src={src}
                                alt=""
                                className="ring-2 ring-[var(--glass-strong)]"
                              />
                            ))
                          )}
                          {images.length > 4 ? (
                            <span className="relative z-[1] flex h-11 w-9 shrink-0 items-center justify-center rounded-md bg-[rgba(148,163,184,0.16)] text-[10px] font-medium text-muted ring-2 ring-[var(--glass-strong)]">
                              +{images.length - 4}
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td>
                        <Link
                          href={`/orders/${o.id}`}
                          className="font-mono text-xs font-medium hover:text-terracotta"
                        >
                          {o.orderNumber}
                        </Link>
                        <p className="text-[11px] text-muted">
                          {formatDate(o.createdAt)}
                        </p>
                      </td>
                      <td>{o.name || o.email}</td>
                      <td>
                        <StatusBadge
                          status={o.status}
                          label={
                            STATUS_LABEL[o.status as OrderStatus] || o.status
                          }
                        />
                      </td>
                      <td className="text-right font-mono text-xs">
                        {formatINR(o.totalPaise / 100)}
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </Panel>
          </div>
    </div>
      )}
    </RequireRole>
  );
}
