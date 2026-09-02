"use client";

import { useMemo, useState } from "react";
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
import { useTheme } from "@/components/theme-provider";
import { Panel } from "@/components/ui-kit";
import { formatINR } from "@/lib/mock-data";
import { DashboardTopProducts } from "./dashboard-recents";

type MixRow = { name: string; revenuePaise?: number; units?: number };

type AnalyticsCharts = {
  revenueByDay: {
    date: string;
    revenuePaise: number;
    orders: number;
    expensePaise?: number;
  }[];
  usersByDay?: { date: string; newCustomers: number }[];
  byCategory?: MixRow[];
  byCollection?: MixRow[];
  byOccasion?: MixRow[];
  bySize?: { name: string; units: number }[];
  byPriceBand?: { name: string; units: number }[];
};

type TopProduct = {
  productId?: string | null;
  name: string;
  imageUrl?: string | null;
  units: number;
  revenuePaise: number;
};

const PIE_LIGHT = ["#0F172A", "#2563EB", "#059669", "#64748B", "#94A3B8", "#CBD5E1"];
const PIE_DARK = ["#E2E8F0", "#60A5FA", "#34D399", "#94A3B8", "#64748B", "#475569"];

function useChartTheme() {
  const { theme } = useTheme();
  const dark = theme === "dark";
  return {
    revenue: "#2563EB",
    revenueFill: dark ? "rgba(37, 99, 235, 0.22)" : "rgba(37, 99, 235, 0.14)",
    expense: dark ? "#94A3B8" : "#64748B",
    orders: dark ? "#E2E8F0" : "#0F172A",
    users: "#3B82F6",
    barSize: dark ? "#E2E8F0" : "#0F172A",
    barPrice: "#2563EB",
    grid: dark ? "rgba(255,255,255,0.06)" : "rgba(15,23,42,0.06)",
    tick: dark ? "#94A3B8" : "#64748B",
    tipStyle: {
      borderRadius: 12,
      border: "0",
      fontSize: 12,
      background: "var(--menu-bg)",
      color: "var(--ink)",
      boxShadow: "var(--glass-shadow-hover)",
      backdropFilter: "blur(18px)",
    },
    tipItem: { color: "var(--ink-soft)" },
    tipLabel: { color: "var(--ink)", fontWeight: 600 },
  };
}

const tooltipWrap = {
  zIndex: 120,
  pointerEvents: "none" as const,
  outline: "none",
};

const CHART_MARGIN = { top: 8, right: 12, left: 4, bottom: 4 };

type MixKey = "category" | "collection" | "occasion";

export function DashboardAnalytics({
  charts,
  topProducts,
  insights,
}: {
  charts: AnalyticsCharts;
  topProducts: TopProduct[];
  insights?: string[];
}) {
  const CHART = useChartTheme();
  const { theme } = useTheme();
  const pieColors = theme === "dark" ? PIE_DARK : PIE_LIGHT;
  const [mixKey, setMixKey] = useState<MixKey>("category");

  const revenueSeries = useMemo(
    () =>
      (charts.revenueByDay || []).map((d) => ({
        date: d.date.slice(5),
        revenue: d.revenuePaise / 100,
        orders: d.orders,
        expense: (d.expensePaise ?? 0) / 100,
      })),
    [charts.revenueByDay],
  );

  const userSeries = useMemo(
    () =>
      (charts.usersByDay || []).map((d) => ({
        date: d.date.slice(5),
        users: d.newCustomers,
      })),
    [charts.usersByDay],
  );

  const mixSource =
    mixKey === "category"
      ? charts.byCategory
      : mixKey === "collection"
        ? charts.byCollection
        : charts.byOccasion;

  const mixRows = (mixSource || []).slice(0, 6).map((r) => ({
    name: r.name,
    value: (r.revenuePaise ?? 0) / 100,
  }));

  const sizeRows = (charts.bySize || []).map((r) => ({
    name: r.name,
    units: r.units ?? 0,
  }));

  const priceRows = (charts.byPriceBand || []).map((r) => ({
    name: r.name,
    units: r.units ?? 0,
  }));

  return (
    <div className="space-y-4">
      {insights && insights.length > 0 ? (
        <Panel className="!py-3">
          <p className="mb-2 text-[11px] font-medium uppercase tracking-wider text-muted">
            Insights
          </p>
          <ul className="space-y-1">
            {insights.slice(0, 3).map((line) => (
              <li key={line} className="text-sm leading-relaxed text-ink-soft">
                {line}
              </li>
            ))}
          </ul>
        </Panel>
      ) : null}

      <Panel>
        <div className="mb-1 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-ink">Revenue vs expense</h2>
            <p className="text-[11px] text-muted">Paid GMV against ledger outflows</p>
          </div>
          <div className="flex items-center gap-4 text-[11px] text-muted">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-[#2563EB]" /> Revenue
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-[#64748B]" /> Expense
            </span>
          </div>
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
                contentStyle={CHART.tipStyle}
                itemStyle={CHART.tipItem}
                labelStyle={CHART.tipLabel}
                wrapperStyle={tooltipWrap}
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

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel>
          <h2 className="text-sm font-semibold text-ink">Orders per day</h2>
          <p className="text-[11px] text-muted">Paid order volume</p>
          <div className="chart-panel mt-3 h-44">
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
                  contentStyle={CHART.tipStyle}
                  itemStyle={CHART.tipItem}
                  labelStyle={CHART.tipLabel}
                  wrapperStyle={tooltipWrap}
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
          <h2 className="text-sm font-semibold text-ink">New customers</h2>
          <p className="text-[11px] text-muted">Accounts created in range</p>
          <div className="chart-panel mt-3 h-44">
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
                  contentStyle={CHART.tipStyle}
                  itemStyle={CHART.tipItem}
                  labelStyle={CHART.tipLabel}
                  wrapperStyle={tooltipWrap}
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
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-ink">Sales mix</h2>
            <p className="text-[11px] text-muted">Share of paid GMV</p>
          </div>
          <div className="flex rounded-[8px] border border-line p-0.5">
            {(
              [
                ["category", "Category"],
                ["collection", "Collection"],
                ["occasion", "Occasion"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={`interactive rounded-[6px] px-2.5 py-1 text-xs font-medium transition ${
                  mixKey === key
                    ? "bg-paper-deep text-ink"
                    : "text-muted hover:text-ink"
                }`}
                onClick={() => setMixKey(key)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        {mixRows.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted">No mix data yet</p>
        ) : (
          <div className="flex flex-col items-start gap-6 sm:flex-row sm:items-center">
            <div className="chart-panel h-[8.5rem] w-[8.5rem] shrink-0">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={mixRows}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={30}
                    outerRadius={48}
                    strokeWidth={0}
                    paddingAngle={1.5}
                  >
                    {mixRows.map((_, i) => (
                      <Cell key={i} fill={pieColors[i % pieColors.length]} />
                    ))}
                  </Pie>
                  <ReTooltip
                    formatter={(v) => formatINR(Number(v))}
                    wrapperStyle={tooltipWrap}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <ul className="min-w-0 flex-1 space-y-2">
              {mixRows.map((r, i) => {
                const total = mixRows.reduce((s, x) => s + x.value, 0) || 1;
                return (
                  <li key={r.name} className="flex items-center gap-2 text-sm">
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ background: pieColors[i % pieColors.length] }}
                    />
                    <span className="min-w-0 flex-1 truncate text-ink">{r.name}</span>
                    <span className="font-mono text-xs text-muted">
                      {Math.round((r.value / total) * 100)}%
                    </span>
                    <span className="font-mono text-xs text-ink">
                      {formatINR(r.value)}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </Panel>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel>
          <h2 className="text-sm font-semibold text-ink">Units by size</h2>
          <p className="text-[11px] text-muted">Restock signal by variant</p>
          <div
            className="mt-3"
            style={{
              height: Math.max(140, Math.min(260, sizeRows.length * 32 + 20)),
            }}
          >
            <ResponsiveContainer width="100%" height="100%">
              <BarChart layout="vertical" data={sizeRows} margin={CHART_MARGIN}>
                <CartesianGrid stroke={CHART.grid} horizontal={false} />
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
                <ReTooltip wrapperStyle={tooltipWrap} />
                <Bar
                  dataKey="units"
                  fill={CHART.barSize}
                  radius={[0, 4, 4, 0]}
                  barSize={12}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>
        <Panel>
          <h2 className="text-sm font-semibold text-ink">Units by price band</h2>
          <p className="text-[11px] text-muted">Demand across price tiers</p>
          <div
            className="mt-3"
            style={{
              height: Math.max(140, Math.min(260, priceRows.length * 32 + 20)),
            }}
          >
            <ResponsiveContainer width="100%" height="100%">
              <BarChart layout="vertical" data={priceRows} margin={CHART_MARGIN}>
                <CartesianGrid stroke={CHART.grid} horizontal={false} />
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
                <ReTooltip wrapperStyle={tooltipWrap} />
                <Bar
                  dataKey="units"
                  fill={CHART.barPrice}
                  radius={[0, 4, 4, 0]}
                  barSize={12}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      </div>

      <div className="rounded-[10px] border border-line bg-surface-solid">
        <div className="border-b border-line px-4 py-3">
          <h2 className="text-sm font-semibold text-ink">Top products</h2>
          <p className="text-[11px] text-muted">By paid revenue in range</p>
        </div>
        <DashboardTopProducts products={topProducts} />
      </div>
    </div>
  );
}
