"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { RequireRole } from "@/components/require-role";
import {
  Button,
  FieldLabel,
  PageHeader,
  Panel,
  PanelHeader,
  SegmentedControl,
  SoftBadge,
  StatTile,
  TableSkeleton,
} from "@/components/ui-kit";
import { useToast } from "@/components/toast";
import { consoleApi } from "@/lib/api";
import { formatDate } from "@/lib/mock-data";

type Settings = Awaited<ReturnType<typeof consoleApi.getMessageSettings>>;
type Analytics = Awaited<ReturnType<typeof consoleApi.getMessageAnalytics>>;
type LogRow = Awaited<ReturnType<typeof consoleApi.getMessageLogs>>[number];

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

function BarRow({
  label,
  total,
  max,
  detail,
}: {
  label: string;
  total: number;
  max: number;
  detail?: string;
}) {
  const pct = max > 0 ? Math.round((total / max) * 100) : 0;
  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="truncate text-ink">{label}</span>
        <span className="shrink-0 font-mono text-xs text-ink/60">
          {total}
          {detail ? ` · ${detail}` : ""}
        </span>
      </div>
      <div className="h-1.5 overflow-hidden bg-cream-dark/80">
        <div
          className="h-full bg-terracotta/80 transition-all"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

export default function MessagesPage() {
  const toast = useToast();
  const [settings, setSettings] = useState<Settings | null>(null);
  const [analytics, setAnalytics] = useState<Analytics | null>(null);
  const [logs, setLogs] = useState<LogRow[]>([]);
  const [range, setRange] = useState<(typeof RANGES)[number]["id"]>("7d");
  const [logChannel, setLogChannel] =
    useState<(typeof LOG_CHANNELS)[number]["id"]>("all");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [openCats, setOpenCats] = useState<Record<string, boolean>>({
    ORDERS: true,
    SUPPORT: true,
    AUTH: true,
  });
  const [draft, setDraft] = useState<{
    fromName: string;
    fromAddress: string;
    logoUrl: string;
    dailySoftCap: string;
  }>({ fromName: "", fromAddress: "", logoUrl: "", dailySoftCap: "80" });

  const load = useCallback(async () => {
    const [s, a, l] = await Promise.all([
      consoleApi.getMessageSettings(),
      consoleApi.getMessageAnalytics({ range }),
      consoleApi.getMessageLogs({
        limit: 40,
        channel: logChannel === "all" ? undefined : logChannel,
      }),
    ]);
    setSettings(s);
    setAnalytics(a);
    setLogs(l);
    setDraft({
      fromName: s.fromName || "",
      fromAddress: s.fromAddress || "",
      logoUrl: s.logoUrl || "",
      dailySoftCap: String(s.dailySoftCap),
    });
  }, [range, logChannel]);

  useEffect(() => {
    setLoading(true);
    load()
      .catch((e) => toast.error((e as Error).message))
      .finally(() => setLoading(false));
  }, [load, toast]);

  const maxCat = useMemo(
    () => Math.max(1, ...(analytics?.byCategory.map((c) => c.total) ?? [1])),
    [analytics],
  );
  const maxEvent = useMemo(
    () => Math.max(1, ...(analytics?.byEvent.map((c) => c.total) ?? [1])),
    [analytics],
  );
  const maxChannel = useMemo(
    () => Math.max(1, ...(analytics?.byChannel.map((c) => c.total) ?? [1])),
    [analytics],
  );
  const maxSeries = useMemo(
    () => Math.max(1, ...(analytics?.series.map((c) => c.total) ?? [1])),
    [analytics],
  );

  async function patch(body: Record<string, unknown>) {
    setSaving(true);
    try {
      const s = await consoleApi.updateMessageSettings(body);
      setSettings(s);
      toast.success("Message settings saved");
      const a = await consoleApi.getMessageAnalytics({ range });
      setAnalytics(a);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <RequireRole roles={["OWNER", "ADMIN", "OPS", "VIEWER"]}>
      <PageHeader
        title="Messages"
        description="Email (Resend) and SMS (MSG91) transport, OTP toggles, and send analytics."
      />

      {loading || !settings || !analytics ? (
        <TableSkeleton rows={8} />
      ) : (
        <div className="space-y-8">
          {settings.testOtpMode ? (
            <div className="border border-olive/40 bg-olive/5 px-4 py-3 text-sm text-ink">
              API <span className="font-mono text-xs">TEST_OTP=true</span> —
              login uses local OTP codes (dev hint on storefront). Set{" "}
              <span className="font-mono text-xs">TEST_OTP=false</span> for real
              Resend + MSG91.
            </div>
          ) : null}

          {settings.usingTestDomain ? (
            <div className="border border-terracotta/40 bg-terracotta/5 px-4 py-3 text-sm text-ink">
              Email sending from Resend test domain (
              <span className="font-mono text-xs">{settings.resolvedFrom}</span>
              ). Verify your own domain before customer traffic.
            </div>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <StatTile label="Email transport" value={settings.transport} />
            <StatTile label="SMS transport" value={settings.smsTransport} />
            <StatTile
              label="Today (sent+mock)"
              value={`${analytics.todaySent} / ${analytics.dailySoftCap}`}
            />
            <StatTile label="Range total" value={String(analytics.totals.total)} />
            <StatTile
              label="Sent / failed"
              value={`${analytics.totals.sent} / ${analytics.totals.failed}`}
            />
          </div>

          <Panel>
            <PanelHeader
              title="Analytics"
              description="Volume by time, channel, category, and event"
              actions={
                <SegmentedControl
                  value={range}
                  onChange={(v) => setRange(v as typeof range)}
                  options={RANGES.map((r) => ({ value: r.id, label: r.label }))}
                />
              }
            />
            <div className="grid gap-8 lg:grid-cols-2">
              <div className="space-y-3">
                <p className="text-[10px] uppercase tracking-[0.16em] text-ink/50">
                  Over time
                </p>
                {analytics.series.length === 0 ? (
                  <p className="text-sm text-ink/50">No sends in this range.</p>
                ) : (
                  analytics.series.map((s) => (
                    <BarRow
                      key={s.bucket}
                      label={s.bucket}
                      total={s.total}
                      max={maxSeries}
                      detail={`${s.sent}s ${s.failed}f ${s.mock}m ${s.skipped}x`}
                    />
                  ))
                )}
              </div>
              <div className="space-y-3">
                <p className="text-[10px] uppercase tracking-[0.16em] text-ink/50">
                  By channel
                </p>
                {analytics.byChannel.length === 0 ? (
                  <p className="text-sm text-ink/50">No data.</p>
                ) : (
                  analytics.byChannel.map((c) => (
                    <BarRow
                      key={c.channel}
                      label={c.channel === "sms" ? "SMS" : "Email"}
                      total={c.total}
                      max={maxChannel}
                      detail={`${c.sent}s ${c.failed}f`}
                    />
                  ))
                )}
              </div>
              <div className="space-y-3">
                <p className="text-[10px] uppercase tracking-[0.16em] text-ink/50">
                  By category
                </p>
                {analytics.byCategory.length === 0 ? (
                  <p className="text-sm text-ink/50">No data.</p>
                ) : (
                  analytics.byCategory.map((c) => (
                    <BarRow
                      key={c.category}
                      label={c.category}
                      total={c.total}
                      max={maxCat}
                    />
                  ))
                )}
              </div>
              <div className="space-y-3 lg:col-span-2">
                <p className="text-[10px] uppercase tracking-[0.16em] text-ink/50">
                  By event
                </p>
                {analytics.byEvent.length === 0 ? (
                  <p className="text-sm text-ink/50">No data.</p>
                ) : (
                  <div className="grid gap-3 md:grid-cols-2">
                    {analytics.byEvent.slice(0, 14).map((e) => (
                      <BarRow
                        key={e.event}
                        label={e.label}
                        total={e.total}
                        max={maxEvent}
                        detail={e.category}
                      />
                    ))}
                  </div>
                )}
              </div>
              <div className="flex flex-wrap gap-2 lg:col-span-2">
                {(
                  [
                    ["sent", analytics.totals.sent],
                    ["failed", analytics.totals.failed],
                    ["mock", analytics.totals.mock],
                    ["skipped", analytics.totals.skipped],
                  ] as const
                ).map(([k, v]) => (
                  <SoftBadge key={k} tone={k === "failed" ? "terracotta" : "olive"}>
                    {k}: {v}
                  </SoftBadge>
                ))}
              </div>
            </div>
          </Panel>

          <Panel>
            <PanelHeader
              title="Send controls"
              description="Category master + events. Kill switch keeps EMAIL_OTP and SMS_OTP."
              actions={
                settings.outboundPaused ? (
                  <SoftBadge tone="terracotta">Outbound paused</SoftBadge>
                ) : null
              }
            />
            <div className="mb-6 flex flex-wrap gap-3">
              <Button
                type="button"
                variant="secondary"
                disabled={saving}
                onClick={() =>
                  void patch({ outboundPaused: !settings.outboundPaused })
                }
              >
                {settings.outboundPaused
                  ? "Resume outbound"
                  : "Pause outbound (keep OTP)"}
              </Button>
            </div>
            <div className="space-y-4">
              {settings.catalog.categories.map((cat) => {
                const open = openCats[cat.key] ?? false;
                const catOn = settings.categoryEnabled[cat.key] !== false;
                return (
                  <div
                    key={cat.key}
                    className="border border-cream-dark/80 bg-cream/30"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                      <button
                        type="button"
                        className="text-left text-sm font-medium text-ink"
                        onClick={() =>
                          setOpenCats((p) => ({
                            ...p,
                            [cat.key]: !open,
                          }))
                        }
                      >
                        {open ? "▾" : "▸"} {cat.label}
                        {cat.key === "AUTH" ? (
                          <span className="ml-2 text-xs font-normal text-ink/50">
                            Email OTP + SMS OTP
                          </span>
                        ) : null}
                      </button>
                      <label className="flex items-center gap-2 text-xs uppercase tracking-wider text-ink/70">
                        <input
                          type="checkbox"
                          checked={catOn}
                          disabled={saving}
                          onChange={(e) =>
                            void patch({
                              categoryEnabled: {
                                ...settings.categoryEnabled,
                                [cat.key]: e.target.checked,
                              },
                            })
                          }
                        />
                        Category on
                      </label>
                    </div>
                    {open ? (
                      <div className="grid gap-2 border-t border-cream-dark/60 px-4 py-3 sm:grid-cols-2">
                        {cat.events.map((ev) => (
                          <label
                            key={ev.key}
                            className={`flex items-center justify-between gap-3 text-sm ${
                              catOn ? "text-ink" : "text-ink/40"
                            }`}
                          >
                            <span>{ev.label}</span>
                            <input
                              type="checkbox"
                              disabled={saving || !catOn}
                              checked={settings.eventEnabled[ev.key] !== false}
                              onChange={(e) =>
                                void patch({
                                  eventEnabled: {
                                    ...settings.eventEnabled,
                                    [ev.key]: e.target.checked,
                                  },
                                })
                              }
                            />
                          </label>
                        ))}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </Panel>

          <Panel>
            <PanelHeader
              title="Transport & options"
              description="Email from/logo; SMS via MSG91 env on API"
            />
            <div className="grid max-w-xl gap-4">
              <p className="text-sm text-ink/70">
                SMS: set{" "}
                <span className="font-mono text-xs">MSG91_AUTH_KEY</span> and{" "}
                <span className="font-mono text-xs">MSG91_WIDGET_ID</span> on the
                API. Status:{" "}
                <SoftBadge tone={settings.smsTransport === "msg91" ? "olive" : "neutral"}>
                  {settings.smsTransport}
                </SoftBadge>
              </p>
              <div>
                <FieldLabel>From name</FieldLabel>
                <input
                  className="mt-1 w-full border border-cream-dark bg-white px-3 py-2 text-sm"
                  value={draft.fromName}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, fromName: e.target.value }))
                  }
                  placeholder="YYEKAH"
                />
              </div>
              <div>
                <FieldLabel>From address</FieldLabel>
                <input
                  className="mt-1 w-full border border-cream-dark bg-white px-3 py-2 text-sm"
                  value={draft.fromAddress}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, fromAddress: e.target.value }))
                  }
                  placeholder="noreply@elkiemoroo.resend.app"
                />
                <p className="mt-1 text-xs text-ink/50">
                  Resolved: {settings.resolvedFrom}
                </p>
              </div>
              <div>
                <FieldLabel>Logo URL (absolute HTTPS)</FieldLabel>
                <input
                  className="mt-1 w-full border border-cream-dark bg-white px-3 py-2 text-sm"
                  value={draft.logoUrl}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, logoUrl: e.target.value }))
                  }
                  placeholder="https://…/brand/logo-ink.png"
                />
              </div>
              <div>
                <FieldLabel>Daily soft cap</FieldLabel>
                <input
                  type="number"
                  className="mt-1 w-40 border border-cream-dark bg-white px-3 py-2 text-sm"
                  value={draft.dailySoftCap}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, dailySoftCap: e.target.value }))
                  }
                />
              </div>
              <label className="flex items-center gap-2 text-sm text-ink">
                <input
                  type="checkbox"
                  checked={settings.requireTrackingForShipped}
                  disabled={saving}
                  onChange={(e) =>
                    void patch({
                      requireTrackingForShipped: e.target.checked,
                    })
                  }
                />
                Require tracking for shipped email
              </label>
              <label className="flex items-center gap-2 text-sm text-ink">
                <input
                  type="checkbox"
                  checked={settings.supportReplyEmailDefault}
                  disabled={saving}
                  onChange={(e) =>
                    void patch({
                      supportReplyEmailDefault: e.target.checked,
                    })
                  }
                />
                Default “email customer” on support replies
              </label>
              <Button
                type="button"
                disabled={saving}
                onClick={() =>
                  void patch({
                    fromName: draft.fromName || null,
                    fromAddress: draft.fromAddress || null,
                    logoUrl: draft.logoUrl || null,
                    dailySoftCap: Number(draft.dailySoftCap) || 80,
                  })
                }
              >
                Save from / logo / cap
              </Button>
            </div>
          </Panel>

          <Panel>
            <PanelHeader
              title="Recent log"
              description="Last 40 attempts"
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
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-left text-sm">
                <thead className="text-[10px] uppercase tracking-[0.14em] text-ink/50">
                  <tr>
                    <th className="py-2 pr-3 font-medium">When</th>
                    <th className="py-2 pr-3 font-medium">Channel</th>
                    <th className="py-2 pr-3 font-medium">Event</th>
                    <th className="py-2 pr-3 font-medium">To</th>
                    <th className="py-2 pr-3 font-medium">Outcome</th>
                    <th className="py-2 font-medium">Detail</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.map((row) => (
                    <tr key={row.id} className="border-t border-cream-dark/60">
                      <td className="py-2 pr-3 text-xs text-ink/60">
                        {formatDate(row.createdAt)}
                      </td>
                      <td className="py-2 pr-3">
                        <SoftBadge tone={row.channel === "sms" ? "olive" : "neutral"}>
                          {row.channel === "sms" ? "SMS" : "Email"}
                        </SoftBadge>
                      </td>
                      <td className="py-2 pr-3 font-mono text-xs">{row.event}</td>
                      <td className="py-2 pr-3 font-mono text-xs">
                        {row.toEmailMasked}
                      </td>
                      <td className="py-2 pr-3">
                        <SoftBadge
                          tone={
                            row.outcome === "FAILED"
                              ? "terracotta"
                              : row.outcome === "SENT"
                                ? "olive"
                                : "neutral"
                          }
                        >
                          {row.outcome}
                        </SoftBadge>
                      </td>
                      <td className="py-2 text-ink/80">
                        {row.subject || "—"}
                        {row.error ? (
                          <span className="mt-0.5 block text-xs text-terracotta">
                            {row.error}
                          </span>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                  {logs.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-6 text-ink/50">
                        No message attempts logged yet.
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </Panel>
        </div>
      )}
    </RequireRole>
  );
}
