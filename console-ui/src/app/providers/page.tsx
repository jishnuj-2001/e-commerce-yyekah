"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { RequireRole } from "@/components/require-role";
import {
  Button,
  PageHeader,
  Panel,
  PanelHeader,
  SegmentedControl,
  SoftBadge,
  StatTile,
  TableSkeleton,
} from "@/components/ui-kit";
import { useToast } from "@/components/toast";
import { InfoTip } from "@/components/tooltip";
import { consoleApi } from "@/lib/api";
import { formatDate } from "@/lib/mock-data";

const RANGES = [
  { id: "24h", label: "24h" },
  { id: "7d", label: "7d" },
  { id: "30d", label: "30d" },
  { id: "mtd", label: "MTD" },
] as const;

const LOG_CHANNELS = [
  { id: "all", label: "All" },
  { id: "email", label: "Email" },
  { id: "sms", label: "SMS" },
] as const;

const PIE_COLORS = ["#C45C3E", "#0F172A", "#2563EB", "#059669", "#B08D57", "#64748B"];

type Status = Awaited<ReturnType<typeof consoleApi.getProvidersStatus>>;
type LogRow = Awaited<ReturnType<typeof consoleApi.getProviderLogs>>[number];

const SEVERITY_STYLES: Record<
  string,
  { bg: string; text: string; border: string }
> = {
  info: {
    bg: "bg-slate-100",
    text: "text-slate-700",
    border: "border-slate-200",
  },
  warning: {
    bg: "bg-amber-100",
    text: "text-amber-800",
    border: "border-amber-200",
  },
  high: {
    bg: "bg-orange-100",
    text: "text-orange-800",
    border: "border-orange-200",
  },
  critical: {
    bg: "bg-red-100",
    text: "text-red-800",
    border: "border-red-200",
  },
};

function SeverityBadge({ severity }: { severity: string }) {
  const s = SEVERITY_STYLES[severity] ?? SEVERITY_STYLES.info;
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${s.bg} ${s.text} ${s.border}`}
    >
      {severity}
    </span>
  );
}

function UsageBar({
  label,
  used,
  limit,
  unit,
  info,
}: {
  label: string;
  used: number;
  limit?: number | null;
  unit?: string;
  info?: string;
}) {
  const hasLimit = limit != null && limit > 0;
  const pct = hasLimit ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  return (
    <div className="space-y-1">
      <div className="flex justify-between text-sm">
        <span className="flex items-center gap-1 text-ink">
          {label}
          {info ? <InfoTip content={info} /> : null}
        </span>
        <span className="font-mono text-xs text-ink/60">
          {used}
          {unit ? ` ${unit}` : ""}
          {hasLimit
            ? ` / ${limit}${unit ? ` ${unit}` : ""} (${pct}%)`
            : " (limit unknown)"}
        </span>
      </div>
      {hasLimit ? (
        <div className="h-2 overflow-hidden bg-cream-dark/80">
          <div
            className={`h-full transition-all ${pct >= 90 ? "bg-terracotta" : pct >= 75 ? "bg-olive" : "bg-ink/40"}`}
            style={{ width: `${pct}%` }}
          />
        </div>
      ) : null}
    </div>
  );
}

export default function ProvidersPage() {
  const toast = useToast();
  const [status, setStatus] = useState<Status | null>(null);
  const [logs, setLogs] = useState<LogRow[]>([]);
  const [range, setRange] = useState<(typeof RANGES)[number]["id"]>("7d");
  const [logChannel, setLogChannel] =
    useState<(typeof LOG_CHANNELS)[number]["id"]>("all");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [pauseBusy, setPauseBusy] = useState(false);

  const load = useCallback(async () => {
    const [s, l] = await Promise.all([
      consoleApi.getProvidersStatus(range),
      consoleApi.getProviderLogs({
        limit: 40,
        channel: logChannel === "all" ? undefined : logChannel,
      }),
    ]);
    setStatus(s);
    setLogs(l);
  }, [range, logChannel]);

  useEffect(() => {
    setLoading(true);
    load()
      .catch((e) => toast.error((e as Error).message))
      .finally(() => setLoading(false));
  }, [load, toast]);

  const analytics = status?.emailAnalytics;

  const seriesChart = useMemo(
    () =>
      (analytics?.series ?? []).map((s) => ({
        bucket: s.bucket,
        sent: s.sent,
        failed: s.failed,
        mock: s.mock,
        skipped: s.skipped,
      })),
    [analytics],
  );

  const categoryChart = useMemo(
    () =>
      (analytics?.byCategory ?? []).map((c) => ({
        name: c.category,
        total: c.total,
        sent: c.sent,
        failed: c.failed,
      })),
    [analytics],
  );

  const outcomeChart = useMemo(() => {
    if (!analytics) return [];
    return [
      { name: "sent", value: analytics.totals.sent },
      { name: "failed", value: analytics.totals.failed },
      { name: "mock", value: analytics.totals.mock },
      { name: "skipped", value: analytics.totals.skipped },
    ].filter((r) => r.value > 0);
  }, [analytics]);

  async function handleRefresh() {
    setRefreshing(true);
    try {
      const s = await consoleApi.refreshProviders(range);
      setStatus(s);
      toast.success("Provider metrics refreshed");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setRefreshing(false);
    }
  }

  async function toggleOutboundPause() {
    if (!status) return;
    setPauseBusy(true);
    try {
      const next = !status.outboundPaused;
      await consoleApi.setOutboundPaused(next);
      setStatus((s) => (s ? { ...s, outboundPaused: next } : s));
      toast.success(next ? "Outbound email paused" : "Outbound email resumed");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setPauseBusy(false);
    }
  }

  return (
    <RequireRole roles={["OWNER", "ADMIN", "OPS", "VIEWER"]}>
      <PageHeader
        title="Usage & monitoring"
        description="AWS infrastructure (SES, ECS, S3, Cognito, CloudFront), Neon, and internal email analytics."
        actions={
          <div className="flex flex-wrap gap-2">
            {status?.outboundPaused ? (
              <span className="rounded border border-amber-200 bg-amber-50 px-2 py-1 text-xs text-amber-800">
                Outbound paused
              </span>
            ) : null}
            <Button
              type="button"
              variant="secondary"
              disabled={pauseBusy || !status}
              onClick={() => void toggleOutboundPause()}
            >
              {pauseBusy
                ? "…"
                : status?.outboundPaused
                  ? "Resume outbound email"
                  : "Pause outbound email"}
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={refreshing}
              onClick={() => void handleRefresh()}
            >
              {refreshing ? "Refreshing…" : "Refresh"}
            </Button>
          </div>
        }
      />

      {loading || !status ? (
        <TableSkeleton rows={10} />
      ) : (
        <div className="space-y-8">
          <p className="text-xs text-ink/50">
            Last polled {formatDate(status.polledAt)}
          </p>

          <div className="grid gap-4 lg:grid-cols-2">
            <Panel>
              <PanelHeader
                title="SES email"
                description="Send quota and 24h statistics"
                info="OTP rate limits: per email/hour and day. Order and support mail are not capped."
                actions={<SeverityBadge severity={status.aws.ses.severity} />}
              />
              <div className="space-y-3 text-sm">
                <StatTile label="Transport" value={status.aws.ses.transport} />
                <UsageBar
                  label="24h sends"
                  used={status.aws.ses.sentLast24h ?? 0}
                  limit={status.aws.ses.max24HourSend}
                  unit="emails"
                />
                <p className="text-ink/70">
                  Bounces 24h: <strong>{status.aws.ses.bounces24h ?? 0}</strong>
                  · Complaints:{" "}
                  <strong>{status.aws.ses.complaints24h ?? 0}</strong>
                </p>
                <p className="text-xs text-ink/50">
                  OTP limits: {status.otpLimits.perHour}/hour ·{" "}
                  {status.otpLimits.perDay}/day · sent last 24h:{" "}
                  {status.otpSendsLast24h}
                </p>
              </div>
            </Panel>

            <Panel>
              <PanelHeader
                title="ECS Fargate"
                description={`${status.aws.ecs.desiredCount} task · ${status.aws.ecs.taskCpu} CPU · ${status.aws.ecs.taskMemoryMiB} MiB`}
                actions={<SeverityBadge severity={status.aws.ecs.severity} />}
              />
              <div className="space-y-4">
                {!status.aws.ecs.configured ? (
                  <p className="text-sm text-ink/60">
                    Set ECS_CLUSTER + ECS_SERVICE on AWS.
                  </p>
                ) : null}
                {status.aws.ecs.cpuPct != null ? (
                  <UsageBar
                    label="CPU (1h avg)"
                    used={status.aws.ecs.cpuPct}
                    limit={100}
                    unit="%"
                  />
                ) : null}
                {status.aws.ecs.memoryPct != null ? (
                  <UsageBar
                    label="Memory (1h avg)"
                    used={status.aws.ecs.memoryPct}
                    limit={100}
                    unit="%"
                  />
                ) : null}
                {status.aws.ecs.recommendation ? (
                  <p className="text-sm text-terracotta">
                    {status.aws.ecs.recommendation}
                  </p>
                ) : null}
              </div>
            </Panel>

            <Panel>
              <PanelHeader
                title="ALB"
                description="API load balancer"
                actions={<SeverityBadge severity={status.aws.alb.severity} />}
              />
              <div className="space-y-2 text-sm">
                {!status.aws.alb.configured ? (
                  <p className="text-ink/60">ECS_ALB_NAME not set.</p>
                ) : (
                  <>
                    <p>
                      p95 latency:{" "}
                      <strong>{status.aws.alb.p95LatencyMs ?? "—"}ms</strong>
                    </p>
                    <p>
                      Requests 1h:{" "}
                      <strong>{status.aws.alb.requestCount ?? "—"}</strong>
                    </p>
                    <p>
                      Target 5xx:{" "}
                      <strong>{status.aws.alb.target5xx ?? "—"}</strong>
                    </p>
                  </>
                )}
              </div>
            </Panel>

            <Panel>
              <PanelHeader
                title="S3 media"
                actions={<SeverityBadge severity={status.aws.s3.severity} />}
              />
              <div className="space-y-2 text-sm">
                {!status.aws.s3.configured ? (
                  <p className="text-ink/60">MEDIA_BUCKET not set.</p>
                ) : (
                  <>
                    <p>
                      Bucket: <strong>{status.aws.s3.bucket}</strong>
                    </p>
                    <p>
                      Size:{" "}
                      <strong>
                        {status.aws.s3.sizeBytes != null
                          ? `${(status.aws.s3.sizeBytes / 1e9).toFixed(2)} GB`
                          : "—"}
                      </strong>
                    </p>
                    <p>
                      Objects:{" "}
                      <strong>{status.aws.s3.objectCount ?? "—"}</strong>
                    </p>
                    <p>
                      Requests 24h:{" "}
                      <strong>{status.aws.s3.requests24h ?? "—"}</strong>
                    </p>
                  </>
                )}
              </div>
            </Panel>

            <Panel>
              <PanelHeader
                title="Cognito (staff)"
                actions={
                  <SeverityBadge severity={status.aws.cognito.severity} />
                }
              />
              <div className="space-y-2 text-sm">
                {!status.aws.cognito.configured ? (
                  <p className="text-ink/60">COGNITO_USER_POOL_ID not set.</p>
                ) : (
                  <>
                    <p>
                      Sign-ins 24h:{" "}
                      <strong>{status.aws.cognito.signInSuccesses ?? 0}</strong>
                    </p>
                    <p>
                      Sign-ups 24h:{" "}
                      <strong>{status.aws.cognito.signUpSuccesses ?? 0}</strong>
                    </p>
                    <p>
                      Token refresh 24h:{" "}
                      <strong>
                        {status.aws.cognito.tokenRefreshSuccesses ?? 0}
                      </strong>
                    </p>
                  </>
                )}
              </div>
            </Panel>

            {status.aws.cloudfront.map((cf) => (
              <Panel key={cf.label}>
                <PanelHeader
                  title={`CloudFront · ${cf.label}`}
                  actions={<SeverityBadge severity={cf.severity} />}
                />
                <div className="space-y-2 text-sm">
                  {!cf.configured ? (
                    <p className="text-ink/60">Distribution ID not configured.</p>
                  ) : (
                    <>
                      <p>
                        Requests 24h:{" "}
                        <strong>{cf.requests24h ?? "—"}</strong>
                      </p>
                      <p>
                        Bytes down:{" "}
                        <strong>
                          {cf.bytesDownloaded != null
                            ? `${(cf.bytesDownloaded / 1e6).toFixed(1)} MB`
                            : "—"}
                        </strong>
                      </p>
                      <p>
                        Error rate:{" "}
                        <strong>{cf.errorRatePct ?? "—"}%</strong>
                      </p>
                    </>
                  )}
                </div>
              </Panel>
            ))}

            <Panel>
              <PanelHeader
                title="Neon database"
                description="Project consumption API"
                info="Polls Neon Management API with NEON_API_KEY and NEON_PROJECT_ID. Limits are configured via NEON_*_LIMIT env vars for your plan tier."
                actions={<SeverityBadge severity={status.neon.severity} />}
              />
              <div className="space-y-4">
                {!status.neon.configured ? (
                  <p className="text-sm text-ink/60">
                    Set NEON_API_KEY + NEON_PROJECT_ID to poll Neon usage.
                  </p>
                ) : null}
                <UsageBar
                  label="Compute"
                  used={status.neon.computeCuHours}
                  limit={status.neon.computeLimit}
                  unit="CU-h"
                />
                <UsageBar
                  label="Storage"
                  used={status.neon.storageGb}
                  limit={status.neon.storageLimit}
                  unit="GB"
                />
                <UsageBar
                  label="Network transfer"
                  used={status.neon.transferGb}
                  limit={status.neon.transferLimit}
                  unit="GB"
                />
                {status.neon.dbLatencyMs != null ? (
                  <p className="text-sm text-ink/70">
                    DB ping: <strong>{status.neon.dbLatencyMs}ms</strong>
                  </p>
                ) : null}
              </div>
            </Panel>
          </div>

          {analytics ? (
            <Panel>
              <PanelHeader
                title="Email activity"
                description="Internal send log — graphs by time, category, outcome"
                actions={
                  <SegmentedControl
                    value={range}
                    onChange={(v) => setRange(v as typeof range)}
                    options={RANGES.map((r) => ({
                      value: r.id,
                      label: r.label,
                    }))}
                  />
                }
              />
              <div className="grid gap-8 lg:grid-cols-2">
                <div className="chart-panel h-56">
                  <p className="mb-2 text-[10px] uppercase tracking-wider text-ink/50">
                    Sends over time
                  </p>
                  {seriesChart.length === 0 ? (
                    <p className="text-sm text-ink/50">No data</p>
                  ) : (
                    <ResponsiveContainer width="100%" height="90%">
                      <LineChart data={seriesChart}>
                        <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                        <XAxis dataKey="bucket" tick={{ fontSize: 10 }} />
                        <YAxis tick={{ fontSize: 10 }} width={28} />
                        <Tooltip />
                        <Legend />
                        <Line
                          type="monotone"
                          dataKey="sent"
                          stroke="#059669"
                          strokeWidth={2}
                          dot={false}
                        />
                        <Line
                          type="monotone"
                          dataKey="failed"
                          stroke="#C45C3E"
                          strokeWidth={2}
                          dot={false}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  )}
                </div>
                <div className="chart-panel h-56">
                  <p className="mb-2 text-[10px] uppercase tracking-wider text-ink/50">
                    By category
                  </p>
                  {categoryChart.length === 0 ? (
                    <p className="text-sm text-ink/50">No data</p>
                  ) : (
                    <ResponsiveContainer width="100%" height="90%">
                      <BarChart data={categoryChart}>
                        <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                        <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                        <YAxis tick={{ fontSize: 10 }} width={28} />
                        <Tooltip />
                        <Bar dataKey="sent" stackId="a" fill="#059669" />
                        <Bar dataKey="failed" stackId="a" fill="#C45C3E" />
                      </BarChart>
                    </ResponsiveContainer>
                  )}
                </div>
                <div className="chart-panel h-56">
                  <p className="mb-2 text-[10px] uppercase tracking-wider text-ink/50">
                    By outcome
                  </p>
                  {outcomeChart.length === 0 ? (
                    <p className="text-sm text-ink/50">No data</p>
                  ) : (
                    <ResponsiveContainer width="100%" height="90%">
                      <PieChart>
                        <Pie
                          data={outcomeChart}
                          dataKey="value"
                          nameKey="name"
                          innerRadius={40}
                          outerRadius={70}
                        >
                          {outcomeChart.map((_, i) => (
                            <Cell
                              key={i}
                              fill={PIE_COLORS[i % PIE_COLORS.length]}
                            />
                          ))}
                        </Pie>
                        <Tooltip />
                        <Legend />
                      </PieChart>
                    </ResponsiveContainer>
                  )}
                </div>
              </div>
            </Panel>
          ) : null}

          <Panel>
            <PanelHeader
              title="Recent log"
              description="Last 40 sends from internal log"
              actions={
                <SegmentedControl
                  value={logChannel}
                  onChange={(v) =>
                    setLogChannel(v as typeof logChannel)
                  }
                  options={LOG_CHANNELS.map((c) => ({
                    value: c.id,
                    label: c.label,
                  }))}
                />
              }
            />
            {logs.length === 0 ? (
              <p className="text-sm text-ink/50">No log entries.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="text-[10px] uppercase tracking-wider text-ink/50">
                    <tr>
                      <th className="pb-2 pr-4">Time</th>
                      <th className="pb-2 pr-4">Channel</th>
                      <th className="pb-2 pr-4">Event</th>
                      <th className="pb-2 pr-4">Outcome</th>
                      <th className="pb-2">To</th>
                    </tr>
                  </thead>
                  <tbody>
                    {logs.map((row) => (
                      <tr
                        key={row.id}
                        className="border-t border-cream-dark/60"
                      >
                        <td className="py-2 pr-4 font-mono text-xs">
                          {formatDate(row.createdAt)}
                        </td>
                        <td className="py-2 pr-4">{row.channel}</td>
                        <td className="py-2 pr-4">{row.event}</td>
                        <td className="py-2 pr-4">
                          <SoftBadge
                            tone={
                              row.outcome === "FAILED" ? "terracotta" : "olive"
                            }
                          >
                            {row.outcome}
                          </SoftBadge>
                        </td>
                        <td className="py-2 font-mono text-xs">
                          {row.toEmailMasked}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        </div>
      )}
    </RequireRole>
  );
}
