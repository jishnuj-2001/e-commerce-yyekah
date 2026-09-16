"use client";

import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip as ReTooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useTheme } from "@/components/theme-provider";

export function useProviderChartTheme() {
  const { theme } = useTheme();
  const dark = theme === "dark";
  return {
    ink: dark ? "#E2E8F0" : "#0F172A",
    accent: "#2563EB",
    mute: dark ? "#94A3B8" : "#64748B",
    warn: "#d97706",
    high: "#ea580c",
    crit: "#dc2626",
    grid: dark ? "rgba(255,255,255,0.06)" : "rgba(15,23,42,0.06)",
    tick: dark ? "#94A3B8" : "#64748B",
    lines: dark
      ? ["#60A5FA", "#2DD4BF", "#FBBF24", "#C4B5FD", "#FB7185", "#E2E8F0"]
      : ["#2563EB", "#0D9488", "#D97706", "#7C3AED", "#E11D48", "#0F172A"],
    tipStyle: {
      borderRadius: 12,
      border: "0",
      fontSize: 12,
      background: "var(--menu-bg)",
      color: "var(--ink)",
      boxShadow: "var(--glass-shadow-hover)",
      backdropFilter: "blur(18px)",
    },
  };
}

export function QuotaBar({
  used,
  max,
  label,
  unit,
  warnPct = 80,
  highPct = 95,
  criticalPct = 100,
}: {
  used: number;
  max: number;
  label: string;
  unit?: string;
  warnPct?: number;
  highPct?: number;
  criticalPct?: number;
}) {
  const cap = max > 0 ? max : 1;
  const pct = Math.min(100, (used / cap) * 100);
  const fmt = (n: number) =>
    Number.isInteger(n) ? String(n) : n.toFixed(n >= 10 ? 1 : 2);
  return (
    <div>
      <div className="flex justify-between gap-2 text-[11px] text-muted">
        <span>{label}</span>
        <span className="tabular-nums">
          {fmt(used)} / {fmt(max)}
          {unit ? ` ${unit}` : ""}
        </span>
      </div>
      <div className="relative mt-1 h-2 overflow-hidden rounded-full bg-line">
        <div
          className="h-full rounded-full bg-[var(--accent)]"
          style={{ width: `${pct}%` }}
        />
        <span
          className="absolute top-0 h-full w-px bg-amber-500/80"
          style={{ left: `${Math.min(100, warnPct)}%` }}
        />
        <span
          className="absolute top-0 h-full w-px bg-orange-500/80"
          style={{ left: `${Math.min(100, highPct)}%` }}
        />
        <span
          className="absolute top-0 h-full w-px bg-red-500/80"
          style={{ left: `${Math.min(100, criticalPct)}%` }}
        />
      </div>
    </div>
  );
}

function prettyNum(n: number) {
  if (!Number.isFinite(n)) return "—";
  return Number.isInteger(n)
    ? n.toLocaleString("en-IN")
    : n.toFixed(n >= 10 ? 1 : n >= 1 ? 2 : 3);
}

export function UsageLine({
  rows,
  series,
  inspect,
  empty = "No history yet",
  caption = "Last 24 hours",
}: {
  rows: Record<string, string | number | undefined>[];
  series: { key: string; label: string; color?: string }[];
  inspect?: { key: string; label: string }[];
  empty?: string;
  caption?: string;
}) {
  const CHART = useProviderChartTheme();
  if (rows.length < 2) {
    return <p className="mt-3 text-[11px] text-muted">{empty}</p>;
  }
  const yMax = Math.max(
    1,
    ...rows.flatMap((r) =>
      series.map((s) => Number(r[s.key]) || 0),
    ),
  );
  const colors = series.map(
    (s, i) => s.color || CHART.lines[i % CHART.lines.length],
  );
  return (
    <div className="mt-3">
      {series.length > 1 ? (
        <div className="mb-1.5 flex flex-wrap gap-x-3 gap-y-1">
          {series.map((s, i) => (
            <span
              key={s.key}
              className="inline-flex items-center gap-1.5 text-[10px] text-muted"
            >
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{ background: colors[i] }}
              />
              {s.label}
            </span>
          ))}
        </div>
      ) : null}
      <div className="chart-panel h-28">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={rows} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
          <CartesianGrid stroke={CHART.grid} vertical={false} />
          <XAxis dataKey="t" hide />
          <YAxis
            hide
            domain={[0, Math.ceil(yMax * 1.15) || 1]}
          />
          <ReTooltip
            contentStyle={CHART.tipStyle}
            formatter={(v, name) => [prettyNum(Number(v)), String(name)]}
            content={
              inspect?.length
                ? ({ active, payload, label }) => {
                    if (!active || !payload?.length) return null;
                    const row = payload[0]?.payload as
                      | Record<string, string | number | undefined>
                      | undefined;
                    return (
                      <div
                        className="rounded-xl px-3 py-2 text-[11px] shadow-[var(--glass-shadow-hover)]"
                        style={CHART.tipStyle}
                      >
                        <p className="mb-1 text-[10px] text-muted">{label}</p>
                        {payload.map((p) => (
                          <p key={String(p.dataKey)} className="tabular-nums">
                            <span className="text-muted">{p.name}</span>
                            {"  "}
                            {prettyNum(Number(p.value))}
                          </p>
                        ))}
                        <div className="mt-1.5 border-t border-line pt-1.5">
                          {inspect.map((item) => (
                            <p key={item.key} className="tabular-nums">
                              <span className="text-muted">{item.label}</span>
                              {"  "}
                              {prettyNum(Number(row?.[item.key] ?? 0))}
                            </p>
                          ))}
                        </div>
                      </div>
                    );
                  }
                : undefined
            }
          />
          {series.map((s, i) => (
            <Line
              key={s.key}
              type="monotone"
              dataKey={s.key}
              name={s.label}
              stroke={colors[i]}
              strokeWidth={1.75}
              dot={false}
              isAnimationActive={false}
            />
          ))}
          <ReferenceLine y={0} stroke="transparent" />
        </LineChart>
      </ResponsiveContainer>
      </div>
      {caption ? (
        <p className="mt-1 text-[10px] text-muted">{caption}</p>
      ) : null}
    </div>
  );
}

export function connTone(
  kind: "ok" | "off" | "local" | "warn",
): "olive" | "danger" | "gold" | undefined {
  if (kind === "ok") return "olive";
  if (kind === "off") return "danger";
  if (kind === "warn") return "gold";
  return undefined;
}

export function sevTone(
  severity?: string,
): "olive" | "gold" | "danger" | undefined {
  if (severity === "ok" || severity === "healthy" || severity === "info") {
    return "olive";
  }
  if (severity === "warn" || severity === "warning" || severity === "high") {
    return "gold";
  }
  if (severity === "critical" || severity === "error") return "danger";
  return undefined;
}

export function sevLabel(severity?: string) {
  if (!severity) return "Info";
  if (severity === "warning" || severity === "warn") return "Warning";
  if (severity === "high") return "High";
  if (severity === "critical" || severity === "error") return "Critical";
  return "Info";
}

export function tickLabel(iso: string) {
  try {
    return new Date(iso).toLocaleTimeString("en-IN", {
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso.slice(11, 16);
  }
}
