"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { RequireRole } from "@/components/require-role";
import { SectionLoader } from "@/components/loader";
import {
  Button,
  DataPanel,
  EmptyState,
  FieldLabel,
  PageHeader,
  Panel,
  PanelHeader,
  SoftBadge,
  StatTile,
} from "@/components/ui-kit";
import { useToast } from "@/components/toast";
import { consoleApi } from "@/lib/api";
import { ROUTES } from "@/lib/routes";

type MessageSettings = Awaited<ReturnType<typeof consoleApi.getMessageSettings>>;

function isToggleEnabled(
  map: Record<string, boolean> | undefined,
  key: string,
): boolean {
  return map?.[key] !== false;
}

function normalizeMessageSettings(raw: MessageSettings): MessageSettings {
  return {
    ...raw,
    categoryEnabled: { ...(raw.categoryEnabled ?? {}) },
    eventEnabled: { ...(raw.eventEnabled ?? {}) },
    fromName: raw.fromName ?? "",
    fromAddress: raw.fromAddress || "hello@yyekah.com",
    fromAddresses: { ...(raw.fromAddresses ?? {}) },
    otpMaxPerHour: raw.otpMaxPerHour ?? null,
    otpMaxPerDay: raw.otpMaxPerDay ?? null,
  };
}

export default function SettingsInfrastructurePage() {
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [pending, setPending] = useState<string | null>(null);
  const [providers, setProviders] = useState<Awaited<
    ReturnType<typeof consoleApi.getProvidersStatus>
  > | null>(null);
  const [messages, setMessages] = useState<MessageSettings | null>(null);
  const [initial, setInitial] = useState<MessageSettings | null>(null);
  const [logs, setLogs] = useState<
    Awaited<ReturnType<typeof consoleApi.getProviderLogs>> | null
  >(null);
  const [mailAnalytics30, setMailAnalytics30] = useState<Awaited<
    ReturnType<typeof consoleApi.getMessageAnalytics>
  > | null>(null);
  const [thresholds, setThresholds] = useState<Awaited<
    ReturnType<typeof consoleApi.getInfraThresholds>
  > | null>(null);
  const [thresholdsInitial, setThresholdsInitial] = useState<Awaited<
    ReturnType<typeof consoleApi.getInfraThresholds>
  > | null>(null);

  const load = useCallback(
    async (refresh = false) => {
      if (refresh) setRefreshing(true);
      else setLoading(true);
      try {
        const [p, m, analytics30, logRows, thresh] = await Promise.all([
          refresh
            ? consoleApi.refreshProviders("30d")
            : consoleApi.getProvidersStatus("30d"),
          consoleApi.getMessageSettings(),
          consoleApi.getMessageAnalytics({ range: "30d" }).catch(() => null),
          consoleApi.getProviderLogs({ limit: 20 }).catch(() => []),
          consoleApi.getInfraThresholds().catch(() => null),
        ]);
        const normalized = normalizeMessageSettings({
          ...m,
          fromName: m.fromName || "YYEKAH",
          fromAddress: m.fromAddress || "hello@yyekah.com",
        });
        setProviders(p);
        setMessages(normalized);
        setInitial(normalized);
        setMailAnalytics30(analytics30);
        setLogs(logRows);
        if (thresh) {
          setThresholds(thresh);
          setThresholdsInitial(thresh);
        }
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

  useEffect(() => {
    if (typeof window !== "undefined" && window.location.hash === "#cloud") {
      window.location.replace("/?tab=providers");
    }
  }, []);

  const dirty = useMemo(() => {
    if (!messages || !initial) return false;
    return (
      messages.fromName !== initial.fromName ||
      messages.fromAddress !== initial.fromAddress ||
      JSON.stringify(messages.fromAddresses ?? {}) !==
        JSON.stringify(initial.fromAddresses ?? {}) ||
      messages.outboundPaused !== initial.outboundPaused ||
      JSON.stringify(messages.categoryEnabled) !==
        JSON.stringify(initial.categoryEnabled) ||
      JSON.stringify(messages.eventEnabled) !==
        JSON.stringify(initial.eventEnabled) ||
      messages.otpMaxPerHour !== initial.otpMaxPerHour ||
      messages.otpMaxPerDay !== initial.otpMaxPerDay
    );
  }, [messages, initial]);

  async function saveEmail() {
    if (!messages) return;
    setPending("email");
    try {
      const updated = normalizeMessageSettings(
        await consoleApi.updateMessageSettings({
          fromName: messages.fromName,
          fromAddress: messages.fromAddress,
          fromAddresses: messages.fromAddresses,
          outboundPaused: messages.outboundPaused,
          categoryEnabled: messages.categoryEnabled,
          eventEnabled: messages.eventEnabled,
          otpMaxPerHour: messages.otpMaxPerHour,
          otpMaxPerDay: messages.otpMaxPerDay,
        }),
      );
      setMessages(updated);
      setInitial(updated);
      toast.success("Email settings saved");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setPending(null);
    }
  }

  async function saveThresholds() {
    if (!thresholds) return;
    setPending("thresholds");
    try {
      const next = await consoleApi.updateInfraThresholds(thresholds);
      setThresholds(next);
      setThresholdsInitial(next);
      toast.success("Alert thresholds saved");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setPending(null);
    }
  }

  const thresholdsDirty =
    JSON.stringify(thresholds) !== JSON.stringify(thresholdsInitial);

  if (loading) {
    return (
      <RequireRole permission="settings.store">
        <SectionLoader label="Loading infrastructure…" />
      </RequireRole>
    );
  }

  const brevo = providers?.brevo;
  const analytics = providers?.emailAnalytics;
  const outboundPaused = Boolean(
    messages?.outboundPaused || providers?.outboundPaused,
  );
  const sent30 =
    mailAnalytics30?.totals?.sent ?? analytics?.totals?.sent ?? null;
  const failed30 =
    mailAnalytics30?.totals?.failed ?? analytics?.totals?.failed ?? null;

  return (
    <RequireRole permission="settings.store">
      <PageHeader
        eyebrow="Settings"
        title="Infrastructure"
        description="From addresses, live email events, outbound pause, sign-in caps, and plan-based alert thresholds. Order events go to the checkout email. Support and refund reject go to a verified profile email, else checkout."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={ROUTES.homeProviders}
              className="text-xs font-medium text-[var(--accent)] hover:underline"
            >
              Live usage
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
        }
      />

      <div className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <StatTile
          label="Outbound"
          value={outboundPaused ? "Paused" : "Live"}
          tone={outboundPaused ? "warning" : "success"}
          hint={
            brevo?.configured
              ? "Brevo connected"
              : "Check email credentials"
          }
        />
        <StatTile
          label="Sent · 30d"
          value={sent30 == null ? "—" : String(sent30)}
          hint={
            failed30 != null && failed30 > 0 ? `${failed30} failed` : "EmailSendLog"
          }
        />
        <StatTile
          label="OTP cap"
          value={`${messages?.otpMaxPerHour ?? providers?.otpLimits?.perHour ?? 3} / hr · ${messages?.otpMaxPerDay ?? providers?.otpLimits?.perDay ?? 10} / day`}
          hint="Per shopper email — not a store-wide budget"
        />
      </div>

      {thresholds ? (
        <Panel className="mt-4">
          <PanelHeader
            title="Alert thresholds"
            description="Brevo and Neon max come from the live plan. These percentages and latency cutoffs paint the severity badge."
            actions={
              <Button
                size="sm"
                loading={pending === "thresholds"}
                disabled={!thresholdsDirty}
                onClick={() => void saveThresholds()}
              >
                Save thresholds
              </Button>
            }
          />
          <div className="grid gap-3 sm:grid-cols-3">
            {(
              [
                ["ratioWarnPct", "Warn % of plan"],
                ["ratioHighPct", "High % of plan"],
                ["ratioCriticalPct", "Critical % of plan"],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="block">
                <FieldLabel>{label}</FieldLabel>
                <input
                  className="field mt-1"
                  type="number"
                  min={1}
                  max={200}
                  value={thresholds[key]}
                  onChange={(e) =>
                    setThresholds((t) =>
                      t ? { ...t, [key]: Number(e.target.value) } : t,
                    )
                  }
                />
              </label>
            ))}
            <label className="block">
              <FieldLabel>Brevo bounce warn %</FieldLabel>
              <input
                className="field mt-1"
                type="number"
                min={0}
                max={100}
                value={thresholds.brevo.bounceWarnPct}
                onChange={(e) =>
                  setThresholds((t) =>
                    t
                      ? {
                          ...t,
                          brevo: {
                            ...t.brevo,
                            bounceWarnPct: Number(e.target.value),
                          },
                        }
                      : t,
                  )
                }
              />
            </label>
            <label className="block">
              <FieldLabel>Neon latency warn (ms)</FieldLabel>
              <input
                className="field mt-1"
                type="number"
                min={1}
                value={thresholds.neon.latencyWarnMs}
                onChange={(e) =>
                  setThresholds((t) =>
                    t
                      ? {
                          ...t,
                          neon: {
                            ...t.neon,
                            latencyWarnMs: Number(e.target.value),
                          },
                        }
                      : t,
                  )
                }
              />
            </label>
            <label className="block">
              <FieldLabel>Neon latency high (ms)</FieldLabel>
              <input
                className="field mt-1"
                type="number"
                min={1}
                value={thresholds.neon.latencyHighMs}
                onChange={(e) =>
                  setThresholds((t) =>
                    t
                      ? {
                          ...t,
                          neon: {
                            ...t.neon,
                            latencyHighMs: Number(e.target.value),
                          },
                        }
                      : t,
                  )
                }
              />
            </label>
            <label className="block">
              <FieldLabel>ECS warn %</FieldLabel>
              <input
                className="field mt-1"
                type="number"
                min={1}
                max={100}
                value={thresholds.ecs.cpuWarn}
                onChange={(e) =>
                  setThresholds((t) =>
                    t
                      ? { ...t, ecs: { ...t.ecs, cpuWarn: Number(e.target.value) } }
                      : t,
                  )
                }
              />
            </label>
            <label className="block">
              <FieldLabel>ECS high %</FieldLabel>
              <input
                className="field mt-1"
                type="number"
                min={1}
                max={100}
                value={thresholds.ecs.cpuHigh}
                onChange={(e) =>
                  setThresholds((t) =>
                    t
                      ? { ...t, ecs: { ...t.ecs, cpuHigh: Number(e.target.value) } }
                      : t,
                  )
                }
              />
            </label>
            <label className="block">
              <FieldLabel>ALB p95 warn (ms)</FieldLabel>
              <input
                className="field mt-1"
                type="number"
                min={1}
                value={thresholds.alb.p95WarnMs}
                onChange={(e) =>
                  setThresholds((t) =>
                    t
                      ? {
                          ...t,
                          alb: { ...t.alb, p95WarnMs: Number(e.target.value) },
                        }
                      : t,
                  )
                }
              />
            </label>
          </div>
          <p className="mt-3 text-[11px] text-muted">
            {providers?.brevo?.planType
              ? `Brevo plan ${providers.brevo.planType}${
                  providers.brevo.creditsRemaining != null
                    ? ` · ${providers.brevo.creditsRemaining} credits left`
                    : ""
                }.`
              : "Brevo plan loads on Refresh."}{" "}
            {providers?.neon?.planId
              ? `Neon plan ${providers.neon.planId} · ${providers.neon.computeLimit} CU-h / ${providers.neon.storageLimit} GB / ${providers.neon.transferLimit} GB.`
              : "Neon plan loads on Refresh."}
          </p>
        </Panel>
      ) : null}

      {messages ? (
        <div className="mt-4 grid min-w-0 gap-4 lg:grid-cols-2">
          <Panel>
            <PanelHeader
              title="From identity"
              description="All mail — orders, OTP, support, announcements — sends from this mailbox."
              actions={
                <Button
                  size="sm"
                  loading={pending === "email"}
                  disabled={!dirty}
                  onClick={() => void saveEmail()}
                >
                  Save email
                </Button>
              }
            />
            <label className="block">
              <FieldLabel>From name</FieldLabel>
              <input
                className="field mt-1"
                value={messages.fromName ?? ""}
                onChange={(e) =>
                  setMessages((m) =>
                    m ? { ...m, fromName: e.target.value } : m,
                  )
                }
              />
            </label>
            <label className="mt-3 block">
              <FieldLabel>From address</FieldLabel>
              <input
                className="field mt-1"
                type="email"
                value={messages.fromAddress || "hello@yyekah.com"}
                onChange={(e) =>
                  setMessages((m) => {
                    if (!m) return m;
                    const mailbox = e.target.value;
                    const fromAddresses = { ...(m.fromAddresses ?? {}) };
                    for (const cat of m.catalog?.categories ?? []) {
                      fromAddresses[cat.key] = mailbox;
                    }
                    return { ...m, fromAddress: mailbox, fromAddresses };
                  })
                }
              />
            </label>
            <div className="mt-4 flex items-center justify-between gap-3 rounded-[8px] border border-line px-3 py-3">
              <div>
                <p className="text-sm font-medium text-ink">Pause outbound</p>
                <p className="text-xs text-muted">Stops sends without changing toggles.</p>
              </div>
              <Button
                size="sm"
                variant="secondary"
                onClick={() =>
                  setMessages((m) =>
                    m ? { ...m, outboundPaused: !m.outboundPaused } : m,
                  )
                }
              >
                {messages.outboundPaused ? "Resume" : "Pause"}
              </Button>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <label className="block">
                <FieldLabel>OTP max / hour</FieldLabel>
                <input
                  className="field mt-1"
                  type="number"
                  min={1}
                  max={50}
                  value={messages.otpMaxPerHour ?? providers?.otpLimits?.perHour ?? 3}
                  onChange={(e) =>
                    setMessages((m) =>
                      m
                        ? {
                            ...m,
                            otpMaxPerHour: Number(e.target.value) || null,
                          }
                        : m,
                    )
                  }
                />
              </label>
              <label className="block">
                <FieldLabel>OTP max / day</FieldLabel>
                <input
                  className="field mt-1"
                  type="number"
                  min={1}
                  max={200}
                  value={messages.otpMaxPerDay ?? providers?.otpLimits?.perDay ?? 10}
                  onChange={(e) =>
                    setMessages((m) =>
                      m
                        ? {
                            ...m,
                            otpMaxPerDay: Number(e.target.value) || null,
                          }
                        : m,
                    )
                  }
                />
              </label>
            </div>
            <p className="mt-2 text-[11px] text-muted">
              Sign-in codes always send. Caps are per shopper email.
            </p>
          </Panel>

          <DataPanel
            title="Categories"
            description="Turn off a category or a single event. Orders use the checkout address. Refund reject uses the verified profile, then checkout."
          >
            <table className="console-table">
              <thead>
                <tr>
                  <th>Category / event</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="font-medium text-ink">Sign-in codes</td>
                  <td>
                    <SoftBadge tone="olive">Always on</SoftBadge>
                  </td>
                  <td className="text-right text-[11px] text-muted">Locked</td>
                </tr>
                {(messages.catalog?.categories ?? []).flatMap((cat) => [
                  <tr key={cat.key}>
                    <td className="font-medium text-ink">{cat.label}</td>
                    <td>
                      <SoftBadge
                        tone={
                          isToggleEnabled(messages.categoryEnabled, cat.key)
                            ? "olive"
                            : "gold"
                        }
                      >
                        {isToggleEnabled(messages.categoryEnabled, cat.key)
                          ? "On"
                          : "Off"}
                      </SoftBadge>
                    </td>
                    <td className="text-right">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          setMessages((m) =>
                            m
                              ? {
                                  ...m,
                                  categoryEnabled: {
                                    ...(m.categoryEnabled ?? {}),
                                    [cat.key]: !isToggleEnabled(
                                      m.categoryEnabled,
                                      cat.key,
                                    ),
                                  },
                                }
                              : m,
                          )
                        }
                      >
                        Toggle
                      </Button>
                    </td>
                  </tr>,
                  ...cat.events.map((ev) => (
                    <tr key={ev.key}>
                      <td className="pl-4 text-muted">{ev.label}</td>
                      <td>
                        <SoftBadge
                          tone={
                            isToggleEnabled(messages.eventEnabled, ev.key)
                              ? "olive"
                              : undefined
                          }
                        >
                          {isToggleEnabled(messages.eventEnabled, ev.key)
                            ? "On"
                            : "Off"}
                        </SoftBadge>
                      </td>
                      <td className="text-right">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            setMessages((m) =>
                              m
                                ? {
                                    ...m,
                                    eventEnabled: {
                                      ...(m.eventEnabled ?? {}),
                                      [ev.key]: !isToggleEnabled(
                                        m.eventEnabled,
                                        ev.key,
                                      ),
                                    },
                                  }
                                : m,
                            )
                          }
                        >
                          Toggle
                        </Button>
                      </td>
                    </tr>
                  )),
                ])}
              </tbody>
            </table>
          </DataPanel>
        </div>
      ) : null}

      {mailAnalytics30?.byEvent?.length ? (
        <DataPanel
          className="mt-4"
          title="Last 30 days"
          description="Sent / failed / skipped per notification event."
        >
          <table className="console-table">
            <thead>
              <tr>
                <th>Event</th>
                <th className="!text-right">Sent</th>
                <th className="!text-right">Failed</th>
                <th className="!text-right">Skipped</th>
              </tr>
            </thead>
            <tbody>
              {mailAnalytics30.byEvent.slice(0, 12).map((row) => (
                <tr key={row.event}>
                  <td>{row.label || row.event}</td>
                  <td className="text-right tabular-nums">{row.sent}</td>
                  <td className="text-right tabular-nums">{row.failed}</td>
                  <td className="text-right tabular-nums">{row.skipped}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </DataPanel>
      ) : null}

      <DataPanel
        className="mt-4"
        title="Recent sends"
        description="Last 20 outbound message attempts."
      >
        {!logs || logs.length === 0 ? (
          <div className="p-4">
            <EmptyState title="No provider logs yet" />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="console-table min-w-[36rem]">
              <thead>
                <tr>
                  <th>When</th>
                  <th>Event</th>
                  <th>Outcome</th>
                  <th>To</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((log) => (
                  <tr key={log.id}>
                    <td className="text-xs text-muted">
                      {new Date(log.createdAt).toLocaleString("en-IN")}
                    </td>
                    <td className="font-medium text-ink">{log.event}</td>
                    <td>
                      <SoftBadge
                        tone={
                          log.outcome === "sent" || log.outcome === "ok"
                            ? "olive"
                            : log.outcome === "failed"
                              ? "terracotta"
                              : undefined
                        }
                      >
                        {log.outcome}
                      </SoftBadge>
                    </td>
                    <td className="text-muted">{log.toEmailMasked}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </DataPanel>
    </RequireRole>
  );
}
