"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { RequireRole } from "@/components/require-role";
import { SectionLoader } from "@/components/loader";
import {
  InfrastructureHealthGrid,
  buildHealthRows,
} from "@/components/infrastructure/infrastructure-health-grid";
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
  const [payments, setPayments] = useState<Awaited<
    ReturnType<typeof consoleApi.getPaymentsStatus>
  > | null>(null);
  const [shipping, setShipping] = useState<Awaited<
    ReturnType<typeof consoleApi.getShippingStatus>
  > | null>(null);
  const [messages, setMessages] = useState<MessageSettings | null>(null);
  const [initial, setInitial] = useState<MessageSettings | null>(null);
  const [logs, setLogs] = useState<
    Awaited<ReturnType<typeof consoleApi.getProviderLogs>> | null
  >(null);
  const [mailAnalytics30, setMailAnalytics30] = useState<Awaited<
    ReturnType<typeof consoleApi.getMessageAnalytics>
  > | null>(null);

  const healthRows = useMemo(
    () => (providers ? buildHealthRows(providers, payments, shipping) : []),
    [providers, payments, shipping],
  );
  const healthData = useMemo(
    () => ({ rows: healthRows, polledAt: providers?.polledAt ?? null }),
    [healthRows, providers?.polledAt],
  );

  const load = useCallback(
    async (refresh = false) => {
      if (refresh) setRefreshing(true);
      else setLoading(true);
      try {
        const [p, m, pay, ship, analytics30, logRows] = await Promise.all([
          refresh
            ? consoleApi.refreshProviders("30d")
            : consoleApi.getProvidersStatus("30d"),
          consoleApi.getMessageSettings(),
          consoleApi.getPaymentsStatus().catch(() => null),
          consoleApi.getShippingStatus().catch(() => null),
          consoleApi.getMessageAnalytics({ range: "30d" }).catch(() => null),
          consoleApi.getProviderLogs({ limit: 20 }).catch(() => []),
        ]);
        const normalized = normalizeMessageSettings({
          ...m,
          fromName: m.fromName || "YYEKAH",
          fromAddress: m.fromAddress || "hello@yyekah.com",
        });
        setProviders(p);
        setMessages(normalized);
        setInitial(normalized);
        setPayments(pay);
        setShipping(ship);
        setMailAnalytics30(analytics30);
        setLogs(logRows);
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
        JSON.stringify(initial.eventEnabled)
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

  if (loading) {
    return (
      <RequireRole permission="settings.store">
        <SectionLoader label="Loading infrastructure…" />
      </RequireRole>
    );
  }

  const brevo = providers?.brevo;
  const neon = providers?.neon;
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
        description="Email delivery, cloud health, and commerce providers."
        actions={
          <Button
            size="sm"
            variant="secondary"
            loading={refreshing}
            onClick={() => void load(true)}
          >
            Refresh
          </Button>
        }
      />

      <div className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile
          label="Brevo"
          value={
            outboundPaused
              ? "Paused"
              : brevo?.creditsRemaining != null
                ? String(brevo.creditsRemaining)
                : brevo?.configured
                  ? "On"
                  : "Check"
          }
          tone={
            outboundPaused
              ? "warning"
              : brevo?.configured
                ? "success"
                : "warning"
          }
          hint={
            [
              brevo?.creditsRemaining != null ? "credits left" : null,
              brevo?.sentLast24h != null
                ? `${brevo.sentLast24h} sent · 24h`
                : null,
              brevo?.sentLast30d != null
                ? `${brevo.sentLast30d} sent · 30d`
                : null,
              brevo?.domainAuthenticated === true ? "domain ok" : null,
              brevo?.helloSenderActive === false ? "hello@ off" : null,
            ]
              .filter(Boolean)
              .join(" · ") || "—"
          }
        />
        <StatTile
          label="Neon"
          value={
            neon?.configured
              ? `${neon.computeCuHours ?? 0} / ${neon.computeLimit ?? "—"}`
              : "—"
          }
          hint={
            [
              "CU-h this cycle",
              neon?.storageGb != null
                ? `${neon.storageGb.toFixed(1)} / ${neon.storageLimit} GB`
                : null,
              neon?.dbLatencyMs != null ? `${neon.dbLatencyMs}ms` : null,
            ]
              .filter(Boolean)
              .join(" · ") || "—"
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
          value={`${providers?.otpLimits?.perHour ?? 3} / hr · ${providers?.otpLimits?.perDay ?? 10} / day`}
          hint="Per shopper email — not a store-wide budget"
        />
      </div>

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
          </Panel>

          <DataPanel
            title="Categories"
            description="Turn off a category or a single event."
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

      <div className="mt-4 space-y-4">
        <Panel flush>
          <InfrastructureHealthGrid
            embedded
            filter="cloud"
            title="Cloud providers"
            healthData={healthData}
            refreshing={refreshing}
            onRefresh={() => void load(true)}
          />
        </Panel>
        <Panel flush>
          <InfrastructureHealthGrid
            embedded
            filter="commerce"
            title="Payments & shipping"
            healthData={healthData}
            refreshing={refreshing}
            onRefresh={() => void load(true)}
          />
        </Panel>
        <p className="text-xs text-muted">
          Credentials:{" "}
          <Link
            href={ROUTES.settingsPayments}
            className="font-medium text-ink hover:underline"
          >
            Payments
          </Link>
          {" · "}
          <Link
            href={ROUTES.settingsShipping}
            className="font-medium text-ink hover:underline"
          >
            Shipping
          </Link>
        </p>
      </div>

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
