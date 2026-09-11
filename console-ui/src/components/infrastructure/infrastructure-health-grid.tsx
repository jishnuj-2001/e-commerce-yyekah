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
  if (severity === "ok" || severity === "healthy" || severity === "info") return "olive";
  if (severity === "warn" || severity === "warning" || severity === "high") return "gold";
  if (severity === "critical" || severity === "error") return "danger";
  return undefined;
}

function joinBits(...parts: Array<string | null | undefined | false>): string {
  return parts.filter((p): p is string => Boolean(p)).join(" · ");
}

function fmtBytes(n?: number): string | null {
  if (n == null) return null;
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(1)} GB`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)} MB`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)} KB`;
  return `${n} B`;
}

export function buildHealthRows(
  providers: Awaited<ReturnType<typeof consoleApi.getProvidersStatus>>,
  payments: Awaited<ReturnType<typeof consoleApi.getPaymentsStatus>> | null,
  shipping: Awaited<ReturnType<typeof consoleApi.getShippingStatus>> | null,
): HealthRow[] {
  const next: HealthRow[] = [];

  const brevo = providers.brevo;
  next.push({
    id: "brevo",
    label: "Email (Brevo)",
    status: brevo?.configured
      ? brevo.relayEnabled === false
        ? "Relay off"
        : "Connected"
      : "Not configured",
    detail:
      joinBits(
        brevo?.creditsRemaining != null
          ? `${brevo.creditsRemaining} credits`
          : null,
        brevo?.planType ? brevo.planType : null,
        brevo?.sentLast24h != null ? `${brevo.sentLast24h} sent · 24h` : null,
        brevo?.sentLast30d != null ? `${brevo.sentLast30d} sent · 30d` : null,
        brevo?.delivered24h != null
          ? `${brevo.delivered24h} delivered · 24h`
          : null,
        brevo?.domainAuthenticated === true
          ? "domain ok"
          : brevo?.domainAuthenticated === false
            ? "domain unverified"
            : null,
        brevo?.configured
          ? brevo.helloSenderActive === false
            ? "hello@ inactive"
            : "hello@yyekah.com"
          : null,
        brevo?.transport === "mock" ? "Mock transport" : null,
      ) || "—",
    tone: brevo?.configured
      ? brevo.error
        ? "gold"
        : toneFromSeverity(brevo.severity)
      : "terracotta",
    href: ROUTES.settingsInfrastructure,
  });

  const neon = providers.neon;
  next.push({
    id: "neon",
    label: "Database (Neon)",
    status: neon?.configured ? "Connected" : "Not configured",
    detail:
      joinBits(
        neon
          ? `${neon.computeCuHours ?? 0} / ${neon.computeLimit ?? "—"} CU-h`
          : null,
        neon
          ? `${neon.storageGb?.toFixed(1) ?? "—"} / ${neon.storageLimit ?? "—"} GB`
          : null,
        neon
          ? `${neon.transferGb?.toFixed(2) ?? "—"} / ${neon.transferLimit ?? "—"} GB xfer`
          : null,
        neon?.dbLatencyMs != null ? `${neon.dbLatencyMs}ms` : null,
      ) || "—",
    tone: neon?.configured
      ? toneFromSeverity(neon.severity)
      : "terracotta",
  });

  const ecs = providers.aws?.ecs;
  next.push({
    id: "ecs",
    label: "API (ECS)",
    status: ecs?.configured ? "Running" : "Local",
    detail: ecs?.configured
      ? joinBits(
          `CPU ${ecs.cpuPct ?? "—"}%`,
          `mem ${ecs.memoryPct ?? "—"}%`,
          `${ecs.desiredCount} task${ecs.desiredCount === 1 ? "" : "s"}`,
          `${ecs.taskCpu} CPU · ${ecs.taskMemoryMiB} MiB`,
          ecs.p95LatencyMs != null ? `p95 ${ecs.p95LatencyMs}ms` : null,
          ecs.recommendation,
        )
      : "No ECS cluster in this environment",
    tone: ecs?.configured ? toneFromSeverity(ecs.severity) : undefined,
  });

  const alb = providers.aws?.alb;
  next.push({
    id: "alb",
    label: "Load balancer",
    status: alb?.configured ? "Healthy" : "Local",
    detail: alb?.configured
      ? joinBits(
          alb.p95LatencyMs != null ? `p95 ${alb.p95LatencyMs}ms` : null,
          alb.requestCount != null ? `${alb.requestCount} req · 1h` : null,
          `${alb.target5xx ?? 0} 5xx`,
        )
      : "No ALB in this environment",
    tone: alb?.configured ? toneFromSeverity(alb.severity) : undefined,
  });

  const s3 = providers.aws?.s3;
  next.push({
    id: "s3",
    label: "Media (S3)",
    status: s3?.configured ? "Connected" : "Local",
    detail: s3?.configured
      ? joinBits(
          fmtBytes(s3.sizeBytes),
          s3.objectCount != null ? `${s3.objectCount} objects` : null,
          s3.requests24h != null ? `${s3.requests24h} req · 24h` : null,
        ) || s3.bucket || "—"
      : "No media bucket in this environment",
    tone: s3?.configured ? toneFromSeverity(s3.severity) : undefined,
  });

  const cognito = providers.aws?.cognito;
  next.push({
    id: "cognito",
    label: "Staff auth (Cognito)",
    status: cognito?.configured ? "Connected" : "Local",
    detail: cognito?.configured
      ? joinBits(
          cognito.signInSuccesses != null
            ? `${cognito.signInSuccesses} sign-in · 24h`
            : null,
          cognito.signUpSuccesses != null
            ? `${cognito.signUpSuccesses} sign-up · 24h`
            : null,
          cognito.tokenRefreshSuccesses != null
            ? `${cognito.tokenRefreshSuccesses} refresh · 24h`
            : null,
        ) || "Pool wired"
      : "No user pool in this environment",
    tone: cognito?.configured ? toneFromSeverity(cognito.severity) : undefined,
  });

  for (const cf of providers.aws?.cloudfront ?? []) {
    if (!cf.configured) continue;
    const slug = (cf.label || cf.distributionId || "cdn")
      .toLowerCase()
      .replace(/\s+/g, "-");
    next.push({
      id: `cf-${slug}`,
      label: `CDN (${cf.label || "CloudFront"})`,
      status: cf.configured ? "Connected" : "Local",
      detail: cf.configured
        ? joinBits(
            cf.requests24h != null ? `${cf.requests24h} req · 24h` : null,
            fmtBytes(cf.bytesDownloaded),
            cf.errorRatePct != null ? `${cf.errorRatePct}% errors` : null,
          ) || cf.distributionId || "Wired"
        : "No distribution in this environment",
      tone: cf.configured ? toneFromSeverity(cf.severity) : undefined,
    });
  }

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
      ? activeRows.filter(
          (r) =>
            ["brevo", "neon", "ecs", "alb", "s3", "cognito", "outbound"].includes(
              r.id,
            ) || r.id.startsWith("cf-"),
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
