"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { SoftBadge } from "@/components/ui-kit";
import { consoleApi } from "@/lib/api";
import { ROUTES } from "@/lib/routes";

export type HealthRow = {
  id: string;
  label: string;
  status: string;
  detail: string;
  tone?: "olive" | "gold" | "danger" | "terracotta";
  href?: string;
};

function toneFromSeverity(severity?: string): HealthRow["tone"] {
  if (severity === "ok" || severity === "healthy") return "olive";
  if (severity === "warn" || severity === "warning") return "gold";
  if (severity === "critical" || severity === "error") return "danger";
  return undefined;
}

export function buildHealthRows(
  providers: Awaited<ReturnType<typeof consoleApi.getProvidersStatus>>,
  payments: Awaited<ReturnType<typeof consoleApi.getPaymentsStatus>> | null,
  shipping: Awaited<ReturnType<typeof consoleApi.getShippingStatus>> | null,
): HealthRow[] {
  const next: HealthRow[] = [];

  const ses = providers.aws?.ses;
  next.push({
    id: "ses",
    label: "Email (SES)",
    status: ses?.configured ? "Connected" : "Not configured",
    detail:
      ses?.sentLast24h != null
        ? `${ses.sentLast24h} sent · 24h`
        : ses?.transport === "mock"
          ? "Mock transport"
          : "—",
    tone: ses?.configured ? toneFromSeverity(ses.severity) : "terracotta",
  });

  const neon = providers.neon;
  next.push({
    id: "neon",
    label: "Database (Neon)",
    status: neon?.configured ? "Connected" : "Not configured",
    detail: neon?.configured
      ? `${neon.storageGb?.toFixed(1) ?? "—"} GB · ${neon.dbLatencyMs ?? "—"}ms`
      : "—",
    tone: toneFromSeverity(neon?.severity),
  });

  const ecs = providers.aws?.ecs;
  next.push({
    id: "ecs",
    label: "API (ECS)",
    status: ecs?.configured ? "Running" : "Not monitored",
    detail: ecs?.configured
      ? `CPU ${ecs.cpuPct ?? "—"}% · ${ecs.desiredCount} tasks`
      : "—",
    tone: toneFromSeverity(ecs?.severity),
  });

  const alb = providers.aws?.alb;
  next.push({
    id: "alb",
    label: "Load balancer",
    status: alb?.configured ? "Healthy" : "Not monitored",
    detail: alb?.configured
      ? `p95 ${alb.p95LatencyMs ?? "—"}ms · ${alb.target5xx ?? 0} 5xx`
      : "—",
    tone: toneFromSeverity(alb?.severity),
  });

  if (payments) {
    next.push({
      id: "razorpay",
      label: "Razorpay",
      status: payments.configured
        ? payments.paymentsDisabled
          ? "Disabled"
          : payments.mode === "test"
            ? "Test mode"
            : "Live"
        : "Not configured",
      detail: payments.keyIdPrefix
        ? `Key ${payments.keyIdPrefix}…`
        : "Checkout payments",
      tone: !payments.configured
        ? "danger"
        : payments.paymentsDisabled
          ? "gold"
          : "olive",
      href: ROUTES.settingsPayments,
    });
  }

  if (shipping) {
    next.push({
      id: "delhivery",
      label: "Delhivery",
      status: shipping.delhiveryTokenConfigured
        ? "Connected"
        : "Not configured",
      detail: (shipping.baseUrl || "").includes("staging")
        ? "Staging API"
        : "Production API",
      tone: shipping.delhiveryTokenConfigured ? "olive" : "danger",
      href: ROUTES.settingsShipping,
    });
  }

  if (providers.outboundPaused) {
    next.push({
      id: "outbound",
      label: "Outbound mail",
      status: "Paused",
      detail: "Transactional sends paused",
      tone: "gold",
    });
  }

  return next;
}

export function countAttentionItems(rows: HealthRow[]): number {
  return rows.filter(
    (r) =>
      r.tone === "gold" ||
      r.tone === "danger" ||
      r.tone === "terracotta" ||
      r.id === "outbound",
  ).length;
}

type Props = {
  title?: string;
  subtitle?: string;
  /** Increment to trigger reload from parent (standalone mode only) */
  refreshToken?: number;
  embedded?: boolean;
  filter?: "cloud" | "commerce" | "all";
  /** When provided, grid renders parent data and skips fetching */
  healthData?: { rows: HealthRow[]; polledAt: string | null };
  refreshing?: boolean;
  onRefresh?: () => void;
};

export function InfrastructureHealthGrid({
  title = "Platform health",
  subtitle,
  refreshToken = 0,
  embedded = false,
  filter = "all",
  healthData,
  refreshing: externalRefreshing,
  onRefresh,
}: Props) {
  const controlled = healthData != null;
  const [loading, setLoading] = useState(!controlled);
  const [refreshing, setRefreshing] = useState(false);
  const [rows, setRows] = useState<HealthRow[]>(healthData?.rows ?? []);
  const [polledAt, setPolledAt] = useState<string | null>(
    healthData?.polledAt ?? null,
  );

  const load = useCallback(async (refresh = false) => {
    if (refresh) setRefreshing(true);
    else setLoading(true);
    try {
      const [providers, payments, shipping] = await Promise.all([
        refresh
          ? consoleApi.refreshProviders("7d")
          : consoleApi.getProvidersStatus("7d"),
        consoleApi.getPaymentsStatus().catch(() => null),
        consoleApi.getShippingStatus().catch(() => null),
      ]);

      setPolledAt(providers.polledAt);
      setRows(buildHealthRows(providers, payments, shipping));
    } catch {
      setRows([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (controlled) return;
    void load(refreshToken > 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshToken, controlled]);

  useEffect(() => {
    if (!controlled || !healthData) return;
    setRows(healthData.rows);
    setPolledAt(healthData.polledAt);
    setLoading(false);
  }, [controlled, healthData]);

  const activeRows = controlled ? healthData.rows : rows;
  const activePolledAt = controlled ? healthData.polledAt : polledAt;
  const isRefreshing = externalRefreshing ?? refreshing;
  const filtered =
    filter === "cloud"
      ? activeRows.filter((r) =>
          ["ses", "neon", "ecs", "alb", "outbound"].includes(r.id),
        )
      : filter === "commerce"
        ? activeRows.filter((r) => ["razorpay", "delhivery"].includes(r.id))
        : activeRows;

  const timeLabel = activePolledAt
    ? `Updated ${new Date(activePolledAt).toLocaleTimeString("en-IN", {
        hour: "2-digit",
        minute: "2-digit",
      })}`
    : subtitle ?? "Infrastructure & commerce providers";

  const handleRefresh = () => {
    if (onRefresh) onRefresh();
    else void load(true);
  };

  const list = loading && !controlled ? (
    <p className="px-4 py-6 text-sm text-muted">Loading status…</p>
  ) : filtered.length === 0 ? (
    <p className="px-4 py-6 text-sm text-muted">Status unavailable.</p>
  ) : (
    <ul className="divide-y divide-line">
      {filtered.map((row) => {
        const inner = (
          <>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-ink">{row.label}</p>
              <p className="mt-0.5 text-[11px] text-muted">{row.detail}</p>
            </div>
            <SoftBadge tone={row.tone}>{row.status}</SoftBadge>
          </>
        );
        return (
          <li key={row.id}>
            {row.href ? (
              <Link
                href={row.href}
                className="interactive flex items-center gap-3 px-4 py-3 hover:bg-paper-deep"
              >
                {inner}
              </Link>
            ) : (
              <div className="flex items-center gap-3 px-4 py-3">{inner}</div>
            )}
          </li>
        );
      })}
    </ul>
  );

  if (embedded) {
    return (
      <div>
        <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
          <div>
            <p className="text-sm font-semibold text-ink">{title}</p>
            <p className="text-[11px] text-muted">{timeLabel}</p>
          </div>
          <button
            type="button"
            className="interactive text-xs font-medium text-[var(--accent)] hover:underline disabled:opacity-50"
            disabled={isRefreshing}
            onClick={handleRefresh}
          >
            {isRefreshing ? "Refreshing…" : "Refresh"}
          </button>
        </div>
        {list}
      </div>
    );
  }

  return (
    <div className="rounded-[10px] border border-line bg-surface-solid">
      <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
        <div>
          <p className="text-sm font-semibold text-ink">{title}</p>
          <p className="text-[11px] text-muted">{timeLabel}</p>
        </div>
        <button
          type="button"
          className="interactive text-xs font-medium text-[var(--accent)] hover:underline disabled:opacity-50"
          disabled={isRefreshing}
          onClick={handleRefresh}
        >
          {isRefreshing ? "Refreshing…" : "Refresh"}
        </button>
      </div>
      {list}
    </div>
  );
}
