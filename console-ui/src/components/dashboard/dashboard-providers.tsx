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

function deltaLabel(curr?: number, prev?: number) {
  if (curr == null || prev == null) return null;
  const d = curr - prev;
  if (d === 0) return null;
  return d > 0
    ? `↑ ${d.toLocaleString("en-IN")}`
    : `↓ ${Math.abs(d).toLocaleString("en-IN")}`;
}

const OVERVIEW_TONE: Record<
  string,
  "olive" | "gold" | "terracotta" | "danger"
> = {
  healthy: "olive",
  watch: "gold",
  strained: "terracotta",
  action: "danger",
};

const OVERVIEW_LABEL: Record<string, string> = {
  healthy: "Healthy",
  watch: "Watch",
  strained: "Strained",
  action: "Action needed",
};

const RUNTIME_MODES = {
  payments: ["disabled", "test", "live"],
  shipping: ["simulator", "staging", "live"],
  email: ["paused", "sandbox", "live"],
  auth: ["test", "live"],
} as const;

export function DashboardProviders() {
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [runtimeSaving, setRuntimeSaving] = useState<string | null>(null);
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
            ? consoleApi.refreshProviders("24h")
            : consoleApi.getProvidersStatus("24h"),
          consoleApi.getPaymentsStatus().catch(() => null),
          consoleApi.getShippingStatus().catch(() => null),
          consoleApi.getProvidersHistory(96).catch(() => null),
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
  const prev = points.length >= 2 ? points[points.length - 2] : undefined;
  const last = points.length ? points[points.length - 1] : undefined;
  const lineRows = useMemo(
    () =>
      points.map((p) => ({
        t: tickLabel(p.polledAt),
        sent: p.brevoSent24h ?? 0,
        credits: p.brevoCredits ?? 0,
        bounces: p.brevoBounces24h ?? 0,
        emailOrders: p.emailCatOrders ?? 0,
        emailAuth: p.emailCatAuth ?? 0,
        emailSupport: p.emailCatSupport ?? 0,
        emailAnnouncements: p.emailCatAnnouncements ?? 0,
        emailCatalog: p.emailCatCatalog ?? 0,
        latency: p.neonLatencyMs ?? 0,
        albReq: p.albRequests ?? 0,
        alb5: p.alb5xx ?? 0,
        albP95: p.albP95 ?? 0,
        s3req: p.s3Requests ?? 0,
        s3sizeGb:
          Math.round(((p.s3SizeBytes ?? 0) / 1_000_000_000) * 1000) / 1000,
        cognitoStaff: p.cognitoStaffSignIn ?? p.cognitoSignIn ?? 0,
        cognitoCustomer: p.cognitoCustomerSignIn ?? 0,
        cfApi: p.cfApiRequests ?? p.cfRequests ?? 0,
        cfMedia: p.cfMediaRequests ?? 0,
        ecsP95: p.ecsP95 ?? 0,
        apiStaff: p.apiStaffReq ?? 0,
        apiCustomer: p.apiCustomerReq ?? 0,
        ...Object.fromEntries(
          (p.s3ByPrefix ?? []).map((row) => [
            `s3p_${row.prefix}`,
            Math.round((row.bytes / 1_000_000_000) * 1000) / 1000,
          ]),
        ),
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
  const staffAuth = providers.aws?.cognitoStaff ?? providers.aws?.cognito;
  const customerAuth = providers.aws?.cognitoCustomer;
  const cfApi =
    (providers.aws?.cloudfront ?? []).find(
      (c) => (c.label || "").toLowerCase() === "api",
    ) ?? providers.aws?.cloudfront?.[0];
  const cfMedia = (providers.aws?.cloudfront ?? []).find((c) =>
    (c.label || "").toLowerCase().includes("media"),
  );
  const vol = providers.aws?.requestVolume;
  const commerce = providers.commerce;
  const overview = providers.overview;
  const polled = providers.polledAt
    ? new Date(providers.polledAt).toLocaleTimeString("en-IN", {
        hour: "2-digit",
        minute: "2-digit",
      })
    : "—";
  const rzpSeries = (
    commerce?.razorpay.series ??
    history?.commerce.razorpay ??
    []
  ).map((d) => ({
    t: tickLabel(d.date),
    payments: d.payments ?? 0,
    failed: d.failed ?? 0,
    refunds: d.refunds ?? 0,
  }));
  const delSeries = (
    commerce?.delhivery.series ??
    history?.commerce.delhivery ??
    []
  ).map((d) => ({
    t: tickLabel(d.date),
    shipments: d.shipments ?? 0,
    delivered: d.delivered ?? 0,
  }));
  const s3Inspect = (s3?.byPrefix ?? last?.s3ByPrefix ?? []).map((row) => ({
    key: `s3p_${row.prefix}`,
    label: `${row.prefix} GB`,
  }));
  const runtime = providers.runtime;
  const updateRuntime = async (
    provider: keyof typeof RUNTIME_MODES,
    patch: { mode?: string; enabled?: boolean },
  ) => {
    let reason: string | undefined;
    if (
      runtime.envClass !== "prod" &&
      (patch.mode === "live" ||
        Object.values(runtime).some(
          (value) =>
            typeof value === "object" &&
            value !== null &&
            "mode" in value &&
            value.mode === "live",
        ))
    ) {
      reason = window
        .prompt("Break-glass reason for live provider access")
        ?.trim();
      if (!reason) return;
    }
    setRuntimeSaving(provider);
    try {
      if (provider === "payments") {
        await consoleApi.updateProviderRuntime({
          payments: {
            ...patch,
            mode: patch.mode as "disabled" | "test" | "live" | undefined,
          },
          reason,
        });
      } else if (provider === "shipping") {
        await consoleApi.updateProviderRuntime({
          shipping: {
            ...patch,
            mode: patch.mode as "simulator" | "staging" | "live" | undefined,
          },
          reason,
        });
      } else if (provider === "email") {
        await consoleApi.updateProviderRuntime({
          email: {
            ...patch,
            mode: patch.mode as "paused" | "sandbox" | "live" | undefined,
          },
          reason,
        });
      } else {
        await consoleApi.updateProviderRuntime({
          auth: {
            ...patch,
            mode: patch.mode as "test" | "live" | undefined,
          },
          reason,
        });
      }
      await load(false);
      toast.success("Provider runtime updated");
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setRuntimeSaving(null);
    }
  };

  return (
    <div className="space-y-4">
      <Panel className="!border-[var(--accent)] !p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="text-[11px] font-medium uppercase tracking-wider text-muted">
              Isolated provider environment
            </p>
            <p className="mt-1 text-sm font-semibold uppercase text-ink">
              {runtime.envClass}
            </p>
            <p className="mt-1 text-[12px] text-muted">
              Environment class is immutable. Mode changes are owner-only and
              audited.
            </p>
          </div>
          <SoftBadge tone={runtime.envClass === "prod" ? "terracotta" : "gold"}>
            {runtime.envClass === "prod" ? "Production" : "Non-production"}
          </SoftBadge>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {(
            Object.keys(RUNTIME_MODES) as Array<keyof typeof RUNTIME_MODES>
          ).map((provider) => {
            const value = runtime[provider];
            return (
              <div key={provider} className="rounded-lg border border-line p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium capitalize text-ink">
                    {provider}
                  </span>
                  <button
                    type="button"
                    disabled={runtimeSaving !== null}
                    className="text-[11px] font-medium text-[var(--accent)] disabled:opacity-50"
                    onClick={() =>
                      void updateRuntime(provider, { enabled: !value.enabled })
                    }
                  >
                    {value.enabled ? "Pause" : "Enable"}
                  </button>
                </div>
                <select
                  aria-label={`${provider} mode`}
                  value={value.mode}
                  disabled={runtimeSaving !== null}
                  className="mt-2 w-full rounded-md border border-line bg-white px-2 py-1.5 text-xs text-ink disabled:opacity-50"
                  onChange={(event) =>
                    void updateRuntime(provider, { mode: event.target.value })
                  }
                >
                  {RUNTIME_MODES[provider].map((mode) => (
                    <option key={mode} value={mode}>
                      {mode}
                    </option>
                  ))}
                </select>
              </div>
            );
          })}
        </div>
        {runtime.updatedAt ? (
          <p className="mt-3 text-[11px] text-muted">
            Last changed {new Date(runtime.updatedAt).toLocaleString("en-IN")}
            {runtime.updatedBy ? ` by ${runtime.updatedBy}` : ""}
          </p>
        ) : null}
      </Panel>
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

      {overview ? (
        <Panel className="!p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[11px] font-medium uppercase tracking-wider text-muted">
                Overview
              </p>
              <p className="mt-1 text-sm font-medium text-ink">
                {overview.headline}
              </p>
              <p className="mt-1 text-[12px] leading-relaxed text-muted">
                {overview.summary}
              </p>
            </div>
            <SoftBadge tone={OVERVIEW_TONE[overview.status] ?? "olive"}>
              {OVERVIEW_LABEL[overview.status] ?? overview.status}
            </SoftBadge>
          </div>
          {overview.findings.length > 0 ? (
            <ul className="mt-3 space-y-2">
              {overview.findings.map((f, i) => (
                <li
                  key={`${f.provider}-${f.kind}-${i}`}
                  className="border-t border-line pt-2 text-[12px]"
                >
                  <p className="text-ink">
                    <span className="uppercase tracking-wider text-muted">
                      {f.provider} · {f.kind}
                    </span>
                    <span className="ml-2">{f.text}</span>
                  </p>
                  <p className="mt-0.5 text-muted">{f.recommendation}</p>
                </li>
              ))}
            </ul>
          ) : null}
        </Panel>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
        <Panel className="!p-4 sm:col-span-2 xl:col-span-4">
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
          <p className="mt-3 font-mono text-2xl font-semibold tabular-nums">
            {brevo?.creditsRemaining ?? "—"}
            <span className="ml-1 text-[11px] font-medium text-muted">
              credits left
            </span>
          </p>
          <p className="mt-0.5 text-[11px] text-muted">
            {brevo?.sentLast24h ?? 0} sent · 24h
            {(brevo?.bounces24h ?? 0) > 0
              ? ` · ${brevo?.bounces24h} bounces`
              : ""}
            {providers.otpSendsLast24h
              ? ` · ${providers.otpSendsLast24h} OTP`
              : ""}
            {deltaLabel(last?.brevoSent24h, prev?.brevoSent24h)
              ? ` · ${deltaLabel(last?.brevoSent24h, prev?.brevoSent24h)} vs last poll`
              : ""}
          </p>
          <UsageLine
            rows={lineRows}
            caption="Last 24 hours"
            series={[
              { key: "sent", label: "Sent (rolling 24h)" },
              { key: "bounces", label: "Bounces", color: "#dc2626" },
            ]}
            inspect={[
              { key: "emailOrders", label: "Orders" },
              { key: "emailAuth", label: "Auth" },
              { key: "emailSupport", label: "Support" },
              { key: "emailAnnouncements", label: "Announcements" },
              { key: "emailCatalog", label: "Catalog" },
            ]}
          />
        </Panel>

        <Panel className="!p-4 sm:col-span-2 xl:col-span-2">
          <div className="flex items-start justify-between gap-2">
            <p className="text-[11px] font-medium uppercase tracking-wider text-muted">
              Auth
            </p>
            <DualBadges
              connection={
                staffAuth?.configured || customerAuth?.configured
                  ? "Connected"
                  : "Local"
              }
              connKind={
                staffAuth?.configured || customerAuth?.configured
                  ? "ok"
                  : "local"
              }
              severity={staffAuth?.severity}
            />
          </div>
          <div className="mt-3 space-y-2 text-[12px]">
            <p>
              <span className="text-muted">Staff</span>
              {" · "}
              {staffAuth?.signInSuccesses ?? 0} sign-in
              {" · "}
              {staffAuth?.tokenRefreshSuccesses ?? 0} refresh
              <span className="text-muted"> · 24h</span>
            </p>
            <p>
              <span className="text-muted">Customer</span>
              {" · "}
              {customerAuth?.signInSuccesses ?? 0} sign-in
              {" · "}
              {customerAuth?.tokenRefreshSuccesses ?? 0} refresh
              <span className="text-muted"> · 24h</span>
            </p>
          </div>
          <UsageLine
            rows={lineRows}
            series={[
              { key: "cognitoStaff", label: "Staff sign-in" },
              { key: "cognitoCustomer", label: "Customer sign-in" },
            ]}
          />
        </Panel>

        <Panel className="!p-4 sm:col-span-2 xl:col-span-4">
          <div className="flex items-start justify-between gap-2">
            <p className="text-[11px] font-medium uppercase tracking-wider text-muted">
              API
            </p>
            <DualBadges
              connection={ecs?.configured ? "Running" : "Local"}
              connKind={ecs?.configured ? "ok" : "local"}
              severity={ecs?.severity}
            />
          </div>
          {ecs?.configured ? (
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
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
          <p className="mt-2 text-[11px] text-muted">
            Staff {vol?.last24h.staff ?? 0} · customer{" "}
            {vol?.last24h.customer ?? 0}
            {" · "}
            public {vol?.last24h.public ?? 0} req · 24h
            {alb?.target5xx ? ` · ${alb.target5xx} 5xx` : ""}
            {deltaLabel(last?.alb5xx, prev?.alb5xx)
              ? ` · ${deltaLabel(last?.alb5xx, prev?.alb5xx)} 5xx vs last poll`
              : ""}
          </p>
          <UsageLine
            rows={lineRows}
            series={[
              { key: "apiStaff", label: "Staff req · 15m" },
              { key: "apiCustomer", label: "Customer req · 15m" },
              { key: "alb5", label: "5xx", color: "#dc2626" },
              { key: "ecsP95", label: "p95 ms" },
            ]}
          />
        </Panel>

        <Panel className="!p-4 sm:col-span-2 xl:col-span-2">
          <div className="flex items-start justify-between gap-2">
            <p className="text-[11px] font-medium uppercase tracking-wider text-muted">
              CDN
            </p>
            <DualBadges
              connection={
                cfApi?.configured || cfMedia?.configured ? "Connected" : "Local"
              }
              connKind={
                cfApi?.configured || cfMedia?.configured ? "ok" : "local"
              }
              severity={cfApi?.severity}
            />
          </div>
          <div className="mt-3 space-y-2 text-[12px]">
            <p>
              <span className="text-muted">API edge</span>
              {" · "}
              {(cfApi?.requests24h ?? 0).toLocaleString("en-IN")} req
              {cfApi?.errorRatePct != null
                ? ` · ${cfApi.errorRatePct}% errors`
                : ""}
            </p>
            <p>
              <span className="text-muted">Media</span>
              {" · "}
              {(cfMedia?.requests24h ?? 0).toLocaleString("en-IN")} req
              {cfMedia?.errorRatePct != null
                ? ` · ${cfMedia.errorRatePct}% errors`
                : ""}
            </p>
          </div>
          <UsageLine
            rows={lineRows}
            series={[
              { key: "cfApi", label: "API edge" },
              { key: "cfMedia", label: "Media" },
            ]}
          />
        </Panel>

        <Panel className="!p-4 sm:col-span-1 xl:col-span-3">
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

        <Panel className="!p-4 sm:col-span-1 xl:col-span-3">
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
          {s3?.byPrefix?.length ? (
            <ul className="mt-2 space-y-0.5 text-[11px] text-muted">
              {s3.byPrefix.slice(0, 6).map((row) => (
                <li key={row.prefix} className="flex justify-between gap-2">
                  <span>{row.prefix}</span>
                  <span className="tabular-nums">
                    {formatStorage(row.bytes)} · {row.objects}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
          <UsageLine
            rows={lineRows}
            series={[
              { key: "s3sizeGb", label: "Storage GB", color: "#0D9488" },
            ]}
            inspect={s3Inspect}
          />
        </Panel>

        <Panel className="!p-4 sm:col-span-1 xl:col-span-3">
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

        <Panel className="!p-4 sm:col-span-1 xl:col-span-3">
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
