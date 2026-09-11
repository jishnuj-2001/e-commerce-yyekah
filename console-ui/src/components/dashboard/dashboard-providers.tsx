"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Button, Panel, SoftBadge } from "@/components/ui-kit";
import { useToast } from "@/components/toast";
import { consoleApi } from "@/lib/api";
import { ROUTES } from "@/lib/routes";
import Link from "next/link";
import {
  QuotaBar,
  UsageLine,
  connTone,
  sevLabel,
  sevTone,
  tickLabel,
} from "@/components/dashboard/dashboard-provider-charts";
import { formatINR } from "@/lib/mock-data";

function formatStorage(bytes?: number) {
  if (bytes == null || !Number.isFinite(bytes) || bytes < 0) return "—";
  if (bytes < 1_000) return `${Math.round(bytes)} B`;
  if (bytes < 1_000_000) return `${(bytes / 1_000).toFixed(1)} KB`;
  if (bytes < 1_000_000_000) return `${(bytes / 1_000_000).toFixed(2)} MB`;
  return `${(bytes / 1_000_000_000).toFixed(2)} GB`;
}

function DualBadges({
  connection,
  connKind,
  severity,
}: {
  connection: string;
  connKind: "ok" | "off" | "local" | "warn";
  severity?: string;
}) {
  return (
    <div className="flex flex-wrap items-center justify-end gap-1">
      <SoftBadge tone={connTone(connKind)}>{connection}</SoftBadge>
      <SoftBadge tone={sevTone(severity)}>{sevLabel(severity)}</SoftBadge>
    </div>
  );
}

export function DashboardProviders() {
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [providers, setProviders] = useState<Awaited<
    ReturnType<typeof consoleApi.getProvidersStatus>
  > | null>(null);
  const [payments, setPayments] = useState<Awaited<
    ReturnType<typeof consoleApi.getPaymentsStatus>
  > | null>(null);
  const [shipping, setShipping] = useState<Awaited<
    ReturnType<typeof consoleApi.getShippingStatus>
  > | null>(null);
  const [history, setHistory] = useState<Awaited<
    ReturnType<typeof consoleApi.getProvidersHistory>
  > | null>(null);

  const load = useCallback(
    async (refresh = false) => {
      if (refresh) setRefreshing(true);
      else setLoading(true);
      try {
        const [p, pay, ship, hist] = await Promise.all([
          refresh
            ? consoleApi.refreshProviders("7d")
            : consoleApi.getProvidersStatus("7d"),
          consoleApi.getPaymentsStatus().catch(() => null),
          consoleApi.getShippingStatus().catch(() => null),
          consoleApi.getProvidersHistory(24).catch(() => null),
        ]);
        setProviders(p);
        setPayments(pay);
        setShipping(ship);
        setHistory(hist);
      } catch (e) {
        toast.error((e as Error).message);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [toast],
  );

  useEffect(() => {
    void load(false);
  }, [load]);

  const points = history?.points ?? [];
  const t = providers?.thresholds;
  const lineRows = useMemo(
    () =>
      points.map((p) => ({
        t: tickLabel(p.polledAt),
        sent: p.brevoSent24h ?? 0,
        credits: p.brevoCredits ?? 0,
        bounces: p.brevoBounces24h ?? 0,
        latency: p.neonLatencyMs ?? 0,
        albReq: p.albRequests ?? 0,
        alb5: p.alb5xx ?? 0,
        albP95: p.albP95 ?? 0,
        s3req: p.s3Requests ?? 0,
        s3sizeGb:
          Math.round(((p.s3SizeBytes ?? 0) / 1_000_000_000) * 1000) / 1000,
        cognito: p.cognitoSignIn ?? 0,
        cfReq: p.cfRequests ?? 0,
        ecsP95: p.ecsP95 ?? 0,
      })),
    [points],
  );

  if (loading && !providers) {
    return <p className="px-1 py-6 text-sm text-muted">Loading providers…</p>;
  }
  if (!providers) {
    return <p className="px-1 py-6 text-sm text-muted">Status unavailable.</p>;
  }

  const brevo = providers.brevo;
  const neon = providers.neon;
  const ecs = providers.aws?.ecs;
  const alb = providers.aws?.alb;
  const s3 = providers.aws?.s3;
  const cognito = providers.aws?.cognito;
  const cf = providers.aws?.cloudfront?.[0];
  const commerce = providers.commerce;
  const polled = providers.polledAt
    ? new Date(providers.polledAt).toLocaleTimeString("en-IN", {
        hour: "2-digit",
        minute: "2-digit",
      })
    : "—";
  const creditsUsed =
    brevo?.creditsLimit && brevo.creditsLimit > 0
      ? Math.max(0, brevo.creditsLimit - (brevo.creditsRemaining ?? 0))
      : null;
  const rzpSeries = (commerce?.razorpay.series ?? history?.commerce.razorpay ?? []).map(
    (d) => ({
      t: d.date.slice(5),
      payments: d.payments ?? 0,
      failed: d.failed ?? 0,
      refunds: d.refunds ?? 0,
    }),
  );
  const delSeries = (
    commerce?.delhivery.series ?? history?.commerce.delhivery ?? []
  ).map((d) => ({
    t: d.date.slice(5),
    shipments: d.shipments ?? 0,
    delivered: d.delivered ?? 0,
  }));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] text-muted">Polled {polled}</p>
        <div className="flex items-center gap-2">
          <Link
            href={ROUTES.settingsInfrastructure}
            className="text-xs font-medium text-[var(--accent)] hover:underline"
          >
            Thresholds
          </Link>
          <Button
            size="sm"
            variant="secondary"
            loading={refreshing}
            onClick={() => void load(true)}
          >
            Refresh
          </Button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <Panel className="!p-4">
          <div className="flex items-start justify-between gap-2">
            <p className="text-[11px] font-medium uppercase tracking-wider text-muted">
              Email (Brevo)
            </p>
            <DualBadges
              connection={
                brevo?.configured
                  ? brevo.relayEnabled === false
                    ? "Relay off"
                    : "Connected"
                  : "Not configured"
              }
              connKind={
                !brevo?.configured
                  ? "off"
                  : brevo.relayEnabled === false
                    ? "warn"
                    : "ok"
              }
              severity={brevo?.severity}
            />
          </div>
          {creditsUsed != null && brevo?.creditsLimit ? (
            <div className="mt-3">
              <QuotaBar
                used={creditsUsed}
                max={brevo.creditsLimit}
                label={`${brevo.planType || "plan"} credits`}
                warnPct={t?.ratioWarnPct}
                highPct={t?.ratioHighPct}
                criticalPct={t?.ratioCriticalPct}
              />
            </div>
          ) : (
            <p className="mt-3 font-mono text-2xl font-semibold tabular-nums">
              {brevo?.creditsRemaining ?? "—"}
              <span className="ml-1 text-[11px] font-medium text-muted">
                credits left
              </span>
            </p>
          )}
          <UsageLine
            rows={lineRows}
            series={[
              { key: "sent", label: "Sent 24h" },
              { key: "bounces", label: "Bounces", color: "#dc2626" },
            ]}
          />
        </Panel>

        <Panel className="!p-4">
          <div className="flex items-start justify-between gap-2">
            <p className="text-[11px] font-medium uppercase tracking-wider text-muted">
              Database (Neon)
            </p>
            <DualBadges
              connection={neon?.configured ? "Connected" : "Not configured"}
              connKind={neon?.configured ? "ok" : "off"}
              severity={neon?.severity}
            />
          </div>
          {neon?.planId ? (
            <p className="mt-1 text-[11px] text-muted">Plan {neon.planId}</p>
          ) : null}
          {neon?.configured ? (
            <div className="mt-3 space-y-2">
              <QuotaBar
                used={neon.computeCuHours ?? 0}
                max={neon.computeLimit || 1}
                label="Compute"
                unit="CU-h"
                warnPct={t?.ratioWarnPct}
                highPct={t?.ratioHighPct}
                criticalPct={t?.ratioCriticalPct}
              />
              <QuotaBar
                used={neon.storageGb ?? 0}
                max={neon.storageLimit || 1}
                label="Storage"
                unit="GB"
                warnPct={t?.ratioWarnPct}
                highPct={t?.ratioHighPct}
                criticalPct={t?.ratioCriticalPct}
              />
              <QuotaBar
                used={neon.transferGb ?? 0}
                max={neon.transferLimit || 1}
                label="Transfer"
                unit="GB"
                warnPct={t?.ratioWarnPct}
                highPct={t?.ratioHighPct}
                criticalPct={t?.ratioCriticalPct}
              />
            </div>
          ) : (
            <p className="mt-3 text-[11px] text-muted">
              Management API key not loaded.
            </p>
          )}
          <UsageLine
            rows={lineRows}
            series={[{ key: "latency", label: "Query ms" }]}
          />
        </Panel>

        <Panel className="!p-4">
          <div className="flex items-start justify-between gap-2">
            <p className="text-[11px] font-medium uppercase tracking-wider text-muted">
              API (ECS)
            </p>
            <DualBadges
              connection={ecs?.configured ? "Running" : "Local"}
              connKind={ecs?.configured ? "ok" : "local"}
              severity={ecs?.severity}
            />
          </div>
          {ecs?.configured ? (
            <div className="mt-3 space-y-2">
              <QuotaBar
                used={ecs.cpuPct ?? 0}
                max={100}
                label="CPU"
                unit="%"
                warnPct={t?.ecs.cpuWarn}
                highPct={t?.ecs.cpuHigh}
                criticalPct={t?.ecs.cpuCritical}
              />
              <QuotaBar
                used={ecs.memoryPct ?? 0}
                max={100}
                label="Memory"
                unit="%"
                warnPct={t?.ecs.cpuWarn}
                highPct={t?.ecs.cpuHigh}
                criticalPct={t?.ecs.cpuCritical}
              />
            </div>
          ) : (
            <p className="mt-3 text-[11px] text-muted">
              No ECS cluster in this environment
            </p>
          )}
          <UsageLine
            rows={lineRows}
            series={[{ key: "ecsP95", label: "p95 ms" }]}
          />
        </Panel>

        <Panel className="!p-4">
          <div className="flex items-start justify-between gap-2">
            <p className="text-[11px] font-medium uppercase tracking-wider text-muted">
              Load balancer
            </p>
            <DualBadges
              connection={alb?.configured ? "Healthy" : "Local"}
              connKind={alb?.configured ? "ok" : "local"}
              severity={alb?.severity}
            />
          </div>
          <UsageLine
            rows={lineRows}
            series={[
              { key: "albReq", label: "Requests" },
              { key: "alb5", label: "5xx", color: "#dc2626" },
              { key: "albP95", label: "p95 ms" },
            ]}
          />
        </Panel>

        <Panel className="!p-4">
          <div className="flex items-start justify-between gap-2">
            <p className="text-[11px] font-medium uppercase tracking-wider text-muted">
              Media (S3)
            </p>
            <DualBadges
              connection={s3?.configured ? "Connected" : "Local"}
              connKind={s3?.configured ? "ok" : "local"}
              severity={s3?.severity}
            />
          </div>
          <p className="mt-3 font-mono text-2xl font-semibold tabular-nums">
            {formatStorage(s3?.sizeBytes)}
            <span className="ml-1 text-[11px] font-medium text-muted">
              storage used
            </span>
          </p>
          <p className="mt-0.5 text-[11px] text-muted">
            {s3?.objectCount != null
              ? `${s3.objectCount.toLocaleString("en-IN")} objects`
              : "— objects"}
            {s3?.requests24h != null
              ? ` · ${s3.requests24h.toLocaleString("en-IN")} requests · 24h`
              : ""}
          </p>
          <UsageLine
            rows={lineRows}
            series={[{ key: "s3sizeGb", label: "Storage GB", color: "#0D9488" }]}
          />
          <UsageLine
            rows={lineRows}
            series={[{ key: "s3req", label: "Requests" }]}
          />
        </Panel>

        <Panel className="!p-4">
          <div className="flex items-start justify-between gap-2">
            <p className="text-[11px] font-medium uppercase tracking-wider text-muted">
              Staff auth (Cognito)
            </p>
            <DualBadges
              connection={cognito?.configured ? "Connected" : "Local"}
              connKind={cognito?.configured ? "ok" : "local"}
              severity={cognito?.severity}
            />
          </div>
          <UsageLine
            rows={lineRows}
            series={[{ key: "cognito", label: "Sign-in 24h" }]}
          />
        </Panel>

        {cf ? (
          <Panel className="!p-4">
            <div className="flex items-start justify-between gap-2">
              <p className="text-[11px] font-medium uppercase tracking-wider text-muted">
                CDN ({cf.label || "CloudFront"})
              </p>
              <DualBadges
                connection={cf.configured ? "Connected" : "Local"}
                connKind={cf.configured ? "ok" : "local"}
                severity={cf.severity}
              />
            </div>
            {cf.configured ? (
              <div className="mt-3">
                <QuotaBar
                  used={cf.errorRatePct ?? 0}
                  max={100}
                  label="Error rate"
                  unit="%"
                  warnPct={t?.cloudfront.errorWarnPct}
                  highPct={t?.cloudfront.errorCriticalPct}
                  criticalPct={t?.cloudfront.errorCriticalPct}
                />
              </div>
            ) : null}
            <UsageLine
              rows={lineRows}
              series={[{ key: "cfReq", label: "Requests" }]}
            />
          </Panel>
        ) : null}

        <Panel className="!p-4">
          <div className="flex items-start justify-between gap-2">
            <p className="text-[11px] font-medium uppercase tracking-wider text-muted">
              Razorpay
            </p>
            <DualBadges
              connection={
                !payments?.configured
                  ? "Not configured"
                  : payments.paymentsDisabled
                    ? "Disabled"
                    : payments.mode === "test"
                      ? "Test mode"
                      : "Live"
              }
              connKind={
                !payments?.configured
                  ? "off"
                  : payments.paymentsDisabled
                    ? "warn"
                    : "ok"
              }
              severity={
                !payments?.configured
                  ? "critical"
                  : payments.paymentsDisabled
                    ? "warning"
                    : "info"
              }
            />
          </div>
          <p className="mt-3 font-mono text-2xl font-semibold tabular-nums">
            {commerce?.razorpay.payments24h ?? 0}
            <span className="ml-1 text-[11px] font-medium text-muted">
              captures · 24h
            </span>
          </p>
          <p className="mt-0.5 text-[11px] text-muted">
            {formatINR((commerce?.razorpay.capturedPaise24h ?? 0) / 100)}
            {(commerce?.razorpay.failed24h ?? 0) > 0
              ? ` · ${commerce?.razorpay.failed24h} failed`
              : ""}
            {(commerce?.razorpay.refunds24h ?? 0) > 0
              ? ` · ${commerce?.razorpay.refunds24h} refunds`
              : ""}
          </p>
          <UsageLine
            rows={rzpSeries}
            series={[
              { key: "payments", label: "Paid" },
              { key: "failed", label: "Failed", color: "#dc2626" },
              { key: "refunds", label: "Refunds" },
            ]}
          />
        </Panel>

        <Panel className="!p-4">
          <div className="flex items-start justify-between gap-2">
            <p className="text-[11px] font-medium uppercase tracking-wider text-muted">
              Delhivery
            </p>
            <DualBadges
              connection={
                shipping?.delhiveryTokenConfigured
                  ? "Connected"
                  : "Not configured"
              }
              connKind={shipping?.delhiveryTokenConfigured ? "ok" : "off"}
              severity={
                shipping?.delhiveryTokenConfigured ? "info" : "critical"
              }
            />
          </div>
          <p className="mt-3 font-mono text-2xl font-semibold tabular-nums">
            {commerce?.delhivery.created24h ?? 0}
            <span className="ml-1 text-[11px] font-medium text-muted">
              waybills · 24h
            </span>
          </p>
          <p className="mt-0.5 text-[11px] text-muted">
            {commerce?.delhivery.labelledOpen ?? 0} labelled
            {" · "}
            {commerce?.delhivery.inTransit ?? 0} in transit
            {" · "}
            {commerce?.delhivery.delivered24h ?? 0} delivered
          </p>
          <UsageLine
            rows={delSeries}
            series={[
              { key: "shipments", label: "Created" },
              { key: "delivered", label: "Delivered" },
            ]}
          />
        </Panel>
      </div>
    </div>
  );
}
