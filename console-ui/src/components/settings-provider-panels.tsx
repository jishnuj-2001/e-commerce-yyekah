"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ConnectionCard } from "@/components/ui/connection-card";
import { InfrastructureHealthGrid, buildHealthRows } from "@/components/infrastructure/infrastructure-health-grid";
import { ShippingProfilesPanel } from "@/components/shipping-profiles-panel";
import { FormSection, FormField } from "@/components/ui/form-section";
import { SettingsSaveBar } from "@/components/ui/settings-save-bar";
import { SettingsSectionHeader } from "@/components/ui/settings-section-header";
import { SettingsSectionSkeleton } from "@/components/ui/settings-section-skeleton";
import {
  Button,
  Panel,
  PanelHeader,
  SoftBadge,
  TableSkeleton,
} from "@/components/ui-kit";
import { useToast } from "@/components/toast";
import { consoleApi, type ApiMarket, type ApiWarehouse } from "@/lib/api";
import { formatInrFromPaise } from "@/lib/india-gst";
import { ROUTES } from "@/lib/routes";

export function PaymentsSettingsPanel({
  paymentMethods,
  onChangeMethods,
  onSave,
  busy,
  dirty = true,
  savedFlash = false,
}: {
  paymentMethods: string;
  onChangeMethods: (v: string) => void;
  onSave: () => void;
  busy: boolean;
  dirty?: boolean;
  savedFlash?: boolean;
}) {
  const [status, setStatus] = useState<Awaited<
    ReturnType<typeof consoleApi.getPaymentsStatus>
  > | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    consoleApi
      .getPaymentsStatus()
      .then(setStatus)
      .catch(() => setStatus(null))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-4">
      {loading ? (
        <TableSkeleton rows={2} />
      ) : status ? (
        <ConnectionCard
          name="Razorpay"
          description="Single payment provider for all markets."
          status={
            !status.configured
              ? "error"
              : status.paymentsDisabled
                ? "disabled"
                : status.mode === "test"
                  ? "test"
                  : "connected"
          }
          statusLabel={
            status.paymentsDisabled
              ? "Payments disabled (mock)"
              : status.mode === "test"
                ? "Test mode"
                : status.configured
                  ? "Connected"
                  : "Not configured"
          }
          details={[
            {
              label: "Key",
              value: status.maskedKeyId || status.keyIdPrefix || "—",
            },
            {
              label: "Webhook",
              value: status.webhookSecretConfigured ? "Configured" : "Missing",
            },
          ]}
        />
      ) : null}
      <Panel>
        <PanelHeader
          title="Payment methods"
          description="Labels shown on checkout — must match Razorpay capabilities."
        />
        <FormField label="Supported methods">
          <input
            className="field"
            value={paymentMethods}
            onChange={(e) => onChangeMethods(e.target.value)}
            placeholder="UPI,Cards,Netbanking,Wallets"
          />
        </FormField>
        <p className="mt-2 text-xs text-muted">
          Webhook setup: see docs/infrastructure/razorpay-webhooks.md in the repo.
        </p>
        <SettingsSaveBar
          dirty={dirty}
          busy={busy}
          savedFlash={savedFlash}
          onSave={onSave}
        />
      </Panel>
    </div>
  );
}

export function ShippingSettingsPanel() {
  const toast = useToast();
  const [status, setStatus] = useState<Awaited<
    ReturnType<typeof consoleApi.getShippingStatus>
  > | null>(null);
  const [indiaMarket, setIndiaMarket] = useState<ApiMarket | null>(null);
  const [warehouse, setWarehouse] = useState<ApiWarehouse | null>(null);
  const [loadingWh, setLoadingWh] = useState(true);
  const [pincode, setPincode] = useState("560001");
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    consoleApi
      .getShippingStatus()
      .then(setStatus)
      .catch(() => setStatus(null));
  }, []);

  useEffect(() => {
    setLoadingWh(true);
    Promise.all([
      consoleApi.listWarehouses({ activeOnly: true }),
      consoleApi.listMarketsAdmin(),
    ])
      .then(([whRows, markets]) => {
        const primary = whRows.find((w) => w.isPrimary) ?? whRows[0] ?? null;
        setWarehouse(primary);
        if (primary?.pincode) setPincode(primary.pincode);
        const india =
          markets.find((m) => m.isPrimary && m.handle === "india") ??
          markets.find((m) => m.isPrimary) ??
          markets.find((m) => m.handle === "india") ??
          null;
        setIndiaMarket(india);
      })
      .catch(() => {
        setWarehouse(null);
        setIndiaMarket(null);
      })
      .finally(() => setLoadingWh(false));
  }, []);

  async function testPin() {
    setTesting(true);
    try {
      const res = await consoleApi.testShippingPincode(pincode.trim());
      toast.success(
        res.serviceable
          ? "Pincode is serviceable"
          : res.message || "Not serviceable",
      );
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setTesting(false);
    }
  }

  const freeMin =
    indiaMarket?.delivery?.freeShippingMinMinor ??
    null;
  const flat = indiaMarket?.delivery?.flatShippingMinor ?? null;

  return (
    <div className="space-y-4">
      <Panel>
        <PanelHeader
          title="General shipping profile"
          description="Where orders ship from and how domestic India delivery is calculated."
        />
        {loadingWh ? (
          <TableSkeleton rows={2} />
        ) : warehouse ? (
          <div className="rounded-[8px] border border-line bg-surface-solid px-3 py-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-ink">Shipping from</p>
                <p className="mt-1 text-sm text-ink-soft">
                  {warehouse.name}
                  {warehouse.isPrimary ? (
                    <span className="ml-2 inline-flex">
                      <SoftBadge tone="olive">Primary</SoftBadge>
                    </span>
                  ) : null}
                </p>
                <p className="mt-0.5 text-xs text-muted">
                  {[warehouse.line1, warehouse.city, warehouse.state, warehouse.pincode]
                    .filter(Boolean)
                    .join(", ")}
                </p>
              </div>
              <Link href={ROUTES.warehouses}>
                <Button size="sm" variant="ghost">
                  Manage locations
                </Button>
              </Link>
            </div>
          </div>
        ) : (
          <p className="text-sm text-muted">
            No active warehouse. Add one under{" "}
            <Link href={ROUTES.warehouses} className="text-[var(--accent)] hover:underline">
              Locations
            </Link>
            .
          </p>
        )}
      </Panel>

      {status ? (
        <ConnectionCard
          name="Delhivery"
          description="Carrier-calculated shipping — India domestic quotes and AWBs."
          status={status.delhiveryTokenConfigured ? "connected" : "error"}
          statusLabel={
            status.delhiveryTokenConfigured ? "Connected" : "Not configured"
          }
          details={[
            { label: "Courier", value: "Delhivery (fixed)" },
            { label: "Provider", value: status.provider },
            { label: "Base URL", value: status.baseUrl || "—" },
            {
              label: "Environment",
              value: (status.baseUrl || "").includes("staging")
                ? "Staging"
                : "Production",
            },
          ]}
          actions={
            <>
              <label className="flex items-center gap-2 text-sm">
                <span className="text-muted">Test PIN</span>
                <input
                  className="field h-8 w-28"
                  value={pincode}
                  onChange={(e) => setPincode(e.target.value)}
                />
              </label>
              <Button
                size="sm"
                variant="secondary"
                loading={testing}
                onClick={() => void testPin()}
              >
                Serviceability
              </Button>
              <Link href={ROUTES.shippingSim}>
                <Button size="sm" variant="ghost">
                  Delivery sim
                </Button>
              </Link>
            </>
          }
        />
      ) : null}

      <ShippingProfilesPanel />

      <Panel>
        <FormSection
          title="India delivery thresholds"
          description="Edit under Markets → India → Delivery. Used when Delhivery quote fails or for free-shipping threshold."
        >
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <p className="text-[11px] font-medium text-muted">
                Free shipping min
              </p>
              <p className="mt-1 text-sm text-ink">
                {freeMin != null ? formatInrFromPaise(freeMin) : "—"}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-medium text-muted">
                Flat shipping fallback
              </p>
              <p className="mt-1 text-sm text-ink">
                {flat != null ? formatInrFromPaise(flat) : "—"}
              </p>
            </div>
          </div>
          {indiaMarket ? (
            <Link
              href={`/markets/${indiaMarket.id}?tab=delivery`}
              className="mt-3 inline-block text-xs font-medium text-[var(--accent)] hover:underline"
            >
              Edit in Markets → India → Delivery
            </Link>
          ) : (
            <p className="mt-3 text-xs text-muted">
              Primary India market not found — configure under{" "}
              <Link href={ROUTES.markets} className="text-[var(--accent)] hover:underline">
                Markets
              </Link>
              .
            </p>
          )}
        </FormSection>
      </Panel>
    </div>
  );
}

type MessageSettings = Awaited<ReturnType<typeof consoleApi.getMessageSettings>>;

function isToggleEnabled(
  map: Record<string, boolean> | undefined,
  key: string,
): boolean {
  return map?.[key] !== false;
}

function normalizeMessageSettings(raw: MessageSettings): MessageSettings {
  // API already merges defaultCategoryEnabled / defaultEventEnabled —
  // do not force missing keys to true (would flip packed/delivered defaults).
  return {
    ...raw,
    categoryEnabled: { ...(raw.categoryEnabled ?? {}) },
    eventEnabled: { ...(raw.eventEnabled ?? {}) },
    fromName: raw.fromName ?? "",
    fromAddress: raw.fromAddress || "hello@yyekah.com",
  };
}

export function InfrastructureSettingsPanel() {
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [savedFlash, setSavedFlash] = useState(false);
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
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [logs, setLogs] = useState<
    Awaited<ReturnType<typeof consoleApi.getProviderLogs>> | null
  >(null);
  const [mailAnalytics30, setMailAnalytics30] = useState<Awaited<
    ReturnType<typeof consoleApi.getMessageAnalytics>
  > | null>(null);

  const healthRows = useMemo(
    () =>
      providers ? buildHealthRows(providers, payments, shipping) : [],
    [providers, payments, shipping],
  );

  const healthData = useMemo(
    () => ({
      rows: healthRows,
      polledAt: providers?.polledAt ?? null,
    }),
    [healthRows, providers?.polledAt],
  );

  const load = useCallback(async (refresh = false) => {
    if (refresh) setRefreshing(true);
    else setLoading(true);
    try {
      const [p, m, pay, ship, analytics30] = await Promise.all([
        refresh
          ? consoleApi.refreshProviders("30d")
          : consoleApi.getProvidersStatus("30d"),
        consoleApi.getMessageSettings(),
        consoleApi.getPaymentsStatus().catch(() => null),
        consoleApi.getShippingStatus().catch(() => null),
        consoleApi.getMessageAnalytics({ range: "30d" }).catch(() => null),
      ]);
      setProviders(p);
      const normalized = normalizeMessageSettings({
        ...m,
        fromName: m.fromName || "YYEKAH",
        fromAddress: m.fromAddress || "hello@yyekah.com",
      });
      setMessages(normalized);
      setPayments(pay);
      setShipping(ship);
      setMailAnalytics30(analytics30);
      if (!initial) setInitial(normalized);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [initial, toast]);

  useEffect(() => {
    void load(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!advancedOpen || logs) return;
    consoleApi
      .getProviderLogs({ limit: 20 })
      .then(setLogs)
      .catch(() => setLogs([]));
  }, [advancedOpen, logs]);

  const dirty = useMemo(() => {
    if (!messages || !initial) return false;
    return (
      messages.fromName !== initial.fromName ||
      messages.fromAddress !== initial.fromAddress ||
      messages.outboundPaused !== initial.outboundPaused ||
      JSON.stringify(messages.categoryEnabled) !==
        JSON.stringify(initial.categoryEnabled) ||
      JSON.stringify(messages.eventEnabled) !==
        JSON.stringify(initial.eventEnabled)
    );
  }, [messages, initial]);

  async function saveEmail() {
    if (!messages) return;
    setBusy(true);
    try {
      const updated = normalizeMessageSettings(
        await consoleApi.updateMessageSettings({
          fromName: messages.fromName,
          fromAddress: messages.fromAddress,
          outboundPaused: messages.outboundPaused,
          categoryEnabled: messages.categoryEnabled,
          eventEnabled: messages.eventEnabled,
        }),
      );
      setMessages(updated);
      setInitial(updated);
      setSavedFlash(true);
      toast.success("Email settings saved");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <SettingsSectionSkeleton variant="infra" />;

  const ses = providers?.aws?.ses;
  const analytics = providers?.emailAnalytics;
  const outboundPaused = Boolean(
    messages?.outboundPaused || providers?.outboundPaused,
  );

  return (
    <div className="max-w-none space-y-6">
      <SettingsSectionHeader
        section="infrastructure"
        actions={
          <Button
            size="sm"
            variant="secondary"
            loading={refreshing}
            onClick={() => void load(true)}
          >
            Refresh all
          </Button>
        }
      />

      <section className="space-y-4">
        <h3 className="text-sm font-semibold text-ink">Email delivery</h3>
        <ConnectionCard
          name="Email sender (SES)"
          description="Transactional mail from hello@yyekah.com via Amazon SES."
          status={
            outboundPaused ? "disabled" : ses?.configured ? "connected" : "error"
          }
          statusLabel={
            outboundPaused
              ? "Outbound paused"
              : ses?.configured
                ? "Configured"
                : "Check AWS SES"
          }
          details={[
            { label: "Transport", value: messages?.transport ?? "—" },
            {
              label: "From",
              value: messages?.fromAddress || "hello@yyekah.com",
            },
            {
              label: "Sent (30d)",
              value: String(
                mailAnalytics30?.totals?.sent ??
                  analytics?.totals?.sent ??
                  "—",
              ),
            },
            {
              label: "Failed (30d)",
              value: String(
                mailAnalytics30?.totals?.failed ??
                  analytics?.totals?.failed ??
                  "—",
              ),
            },
            {
              label: "Today / cap",
              value:
                mailAnalytics30 || analytics
                  ? `${(mailAnalytics30 ?? analytics)?.todaySent ?? "—"} / ${(mailAnalytics30 ?? analytics)?.dailySoftCap ?? "—"}`
                  : "—",
            },
          ]}
        />

        {mailAnalytics30?.byEvent?.length ? (
          <Panel>
            <PanelHeader
              title="Last 30 days by reason"
              description="Sent / failed / skipped per notification event."
            />
            <ul className="divide-y divide-line/70 text-sm">
              {mailAnalytics30.byEvent.slice(0, 12).map((row) => (
                <li
                  key={row.event}
                  className="flex items-center justify-between gap-3 py-2"
                >
                  <span className="text-ink">{row.label || row.event}</span>
                  <span className="shrink-0 text-xs text-muted">
                    {row.sent} sent
                    {row.failed ? ` · ${row.failed} failed` : ""}
                    {row.skipped ? ` · ${row.skipped} skipped` : ""}
                  </span>
                </li>
              ))}
            </ul>
          </Panel>
        ) : null}

        {messages ? (
          <Panel>
            <PanelHeader
              title="Message settings"
              description="From identity, outbound pause, and category toggles."
            />
            <div className="grid gap-4 md:grid-cols-2">
              <FormField label="From name">
                <input
                  className="field"
                  value={messages.fromName ?? ""}
                  onChange={(e) =>
                    setMessages((m) =>
                      m ? { ...m, fromName: e.target.value } : m,
                    )
                  }
                />
              </FormField>
              <FormField label="From address">
                <input
                  className="field"
                  type="email"
                  value={messages.fromAddress ?? "hello@yyekah.com"}
                  onChange={(e) =>
                    setMessages((m) =>
                      m ? { ...m, fromAddress: e.target.value } : m,
                    )
                  }
                />
                <p className="mt-1 text-xs text-muted">
                  Used for orders, support, OTP, and announcements (SES).
                </p>
              </FormField>
            </div>
            <label className="mt-4 flex cursor-pointer items-start justify-between gap-4 rounded-[8px] border border-line px-3 py-3">
              <div>
                <p className="text-sm font-medium text-ink">Pause outbound mail</p>
                <p className="mt-0.5 text-xs text-muted">
                  Stops transactional sends without changing templates.
                </p>
              </div>
              <input
                type="checkbox"
                className="mt-1 h-4 w-4 accent-[var(--accent)]"
                checked={messages.outboundPaused}
                onChange={(e) =>
                  setMessages((m) =>
                    m ? { ...m, outboundPaused: e.target.checked } : m,
                  )
                }
              />
            </label>

            {messages.catalog?.categories?.length ? (
              <div className="mt-4 space-y-3">
                <p className="text-xs font-medium text-muted">Email categories</p>
                {messages.catalog.categories.map((cat) => (
                  <div
                    key={cat.key}
                    className="rounded-[8px] border border-line/70 px-3 py-2.5"
                  >
                    <label className="flex cursor-pointer items-center justify-between gap-3">
                      <span className="text-sm font-medium text-ink">
                        {cat.label}
                      </span>
                      <input
                        type="checkbox"
                        className="h-4 w-4 accent-[var(--accent)]"
                        checked={isToggleEnabled(messages.categoryEnabled, cat.key)}
                        onChange={(e) =>
                          setMessages((m) =>
                            m
                              ? {
                                  ...m,
                                  categoryEnabled: {
                                    ...(m.categoryEnabled ?? {}),
                                    [cat.key]: e.target.checked,
                                  },
                                }
                              : m,
                          )
                        }
                      />
                    </label>
                    {cat.events.length > 0 ? (
                      <ul className="mt-2 space-y-1 border-t border-line/60 pt-2">
                        {cat.events.map((ev) => (
                          <li key={ev.key}>
                            <label className="flex cursor-pointer items-center justify-between gap-2 text-xs">
                              <span className="text-muted">{ev.label}</span>
                              <input
                                type="checkbox"
                                className="h-3.5 w-3.5 accent-[var(--accent)]"
                                checked={isToggleEnabled(
                                  messages.eventEnabled,
                                  ev.key,
                                )}
                                onChange={(e) =>
                                  setMessages((m) =>
                                    m
                                      ? {
                                          ...m,
                                          eventEnabled: {
                                            ...(m.eventEnabled ?? {}),
                                            [ev.key]: e.target.checked,
                                          },
                                        }
                                      : m,
                                  )
                                }
                              />
                            </label>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </div>
                ))}
              </div>
            ) : null}

            <SettingsSaveBar
              dirty={dirty}
              busy={busy}
              savedFlash={savedFlash}
              onSave={() => void saveEmail()}
              hint="Saves email identity and delivery toggles only."
            />
          </Panel>
        ) : null}
      </section>

      <section className="space-y-4">
        <h3 className="text-sm font-semibold text-ink">Cloud platform</h3>
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-[10px] border border-line bg-surface-solid lg:col-span-2">
            <InfrastructureHealthGrid
              embedded
              filter="cloud"
              title="Cloud providers"
              healthData={healthData}
              refreshing={refreshing}
              onRefresh={() => void load(true)}
            />
          </div>
          {providers?.neon?.configured ? (
            <Panel>
              <PanelHeader title="Neon" />
              <dl className="grid gap-2 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-[11px] text-muted">Storage</dt>
                  <dd>
                    {providers.neon.storageGb?.toFixed(1) ?? "—"} /{" "}
                    {providers.neon.storageLimit ?? "—"} GB
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] text-muted">DB latency</dt>
                  <dd>{providers.neon.dbLatencyMs ?? "—"} ms</dd>
                </div>
              </dl>
            </Panel>
          ) : null}
          {providers?.aws?.ecs?.configured ? (
            <Panel>
              <PanelHeader title="ECS API" />
              <dl className="grid gap-2 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-[11px] text-muted">CPU</dt>
                  <dd>{providers.aws.ecs.cpuPct ?? "—"}%</dd>
                </div>
                <div>
                  <dt className="text-[11px] text-muted">Tasks</dt>
                  <dd>{providers.aws.ecs.desiredCount}</dd>
                </div>
              </dl>
            </Panel>
          ) : null}
        </div>
      </section>

      <section className="space-y-4">
        <h3 className="text-sm font-semibold text-ink">Commerce providers</h3>
        <div className="rounded-[10px] border border-line bg-surface-solid">
          <InfrastructureHealthGrid
            embedded
            filter="commerce"
            title="Payments & shipping"
            healthData={healthData}
            refreshing={refreshing}
            onRefresh={() => void load(true)}
          />
        </div>
        <p className="text-xs text-muted">
          Configure credentials under{" "}
          <Link href={ROUTES.settingsPayments} className="text-[var(--accent)] hover:underline">
            Payments
          </Link>{" "}
          and{" "}
          <Link href={ROUTES.settingsShipping} className="text-[var(--accent)] hover:underline">
            Shipping
          </Link>
          .
        </p>
      </section>

      <section>
        <button
          type="button"
          className="flex w-full items-center justify-between rounded-[10px] border border-line bg-surface-solid px-4 py-3 text-left text-sm font-medium text-ink hover:bg-paper-deep"
          onClick={() => setAdvancedOpen((o) => !o)}
        >
          Advanced
          <span className="text-muted">{advancedOpen ? "▾" : "▸"}</span>
        </button>
        {advancedOpen ? (
          <Panel className="mt-2">
            <PanelHeader
              title="Provider logs"
              description="Recent outbound message attempts (last 20)."
            />
            {logs === null ? (
              <TableSkeleton rows={3} />
            ) : logs.length === 0 ? (
              <p className="text-sm text-muted">No logs.</p>
            ) : (
              <ul className="divide-y divide-line text-xs">
                {logs.map((log) => (
                  <li key={log.id} className="py-2">
                    <span className="font-medium text-ink">{log.event}</span>
                    <span className="text-muted"> · {log.outcome}</span>
                    <span className="text-muted"> · {log.toEmailMasked}</span>
                    <span className="block text-muted">
                      {new Date(log.createdAt).toLocaleString("en-IN")}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        ) : null}
      </section>
    </div>
  );
}
