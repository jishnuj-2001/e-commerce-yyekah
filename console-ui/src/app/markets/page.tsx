"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { RequireRole } from "@/components/require-role";
import {
  MarketCountryPicker,
  MarketDialPreview,
  slugifyHandle,
  suggestCurrency,
} from "@/components/market-country-picker";
import {
  Button,
  EmptyState,
  FieldLabel,
  PageHeader,
  Panel,
  PanelHeader,
  SoftBadge,
  TableSkeleton,
} from "@/components/ui-kit";
import { SettingsHubShell } from "@/components/ui/settings-hub-shell";
import { useToast } from "@/components/toast";
import { consoleApi, type ApiMarket } from "@/lib/api";

const MARKET_TEMPLATES = [
  {
    name: "United States",
    handle: "us",
    currencyCode: "USD",
    countryCodes: ["US"],
  },
  {
    name: "United Kingdom",
    handle: "uk",
    currencyCode: "GBP",
    countryCodes: ["GB"],
  },
  {
    name: "Europe",
    handle: "europe",
    currencyCode: "EUR",
    countryCodes: ["DE", "FR", "IT", "ES", "NL", "BE", "AT", "PT", "IE"],
  },
];

function isIndiaMarket(m: ApiMarket): boolean {
  return (
    m.isPrimary ||
    m.handle === "india" ||
    m.countryCodes.some((c) => c.toUpperCase() === "IN")
  );
}

export default function MarketsPage() {
  const router = useRouter();
  const toast = useToast();
  const [rows, setRows] = useState<ApiMarket[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({
    name: "",
    handle: "",
    currencyCode: "USD",
    countryCodes: [] as string[],
    handleTouched: false,
  });
  const [busy, setBusy] = useState(false);
  const [activateTarget, setActivateTarget] = useState<ApiMarket | null>(null);
  const [activateChecks, setActivateChecks] = useState({
    shipping: false,
    tax: false,
    export: false,
    phone: false,
  });

  async function load() {
    setLoading(true);
    setLoadError(null);
    try {
      setRows(await consoleApi.listMarketsAdmin());
    } catch (e) {
      const msg = (e as Error).message || "Could not load markets";
      setLoadError(msg);
      setRows([]);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function applyTemplate(t: (typeof MARKET_TEMPLATES)[number]) {
    setForm({
      name: t.name,
      handle: t.handle,
      currencyCode: t.currencyCode,
      countryCodes: [...t.countryCodes],
      handleTouched: true,
    });
    setShowForm(true);
  }

  async function createMarket() {
    if (!form.name.trim() || !form.handle.trim()) {
      toast.error("Name and handle required");
      return;
    }
    if (!form.countryCodes.length) {
      toast.error("Select at least one country");
      return;
    }
    setBusy(true);
    try {
      const created = await consoleApi.createMarket({
        name: form.name.trim(),
        handle: form.handle.trim().toLowerCase(),
        currencyCode: form.currencyCode,
        countryCodes: form.countryCodes,
        status: "INACTIVE",
      });
      toast.success("Market created");
      setShowForm(false);
      setForm({
        name: "",
        handle: "",
        currencyCode: "USD",
        countryCodes: [],
        handleTouched: false,
      });
      router.push(`/markets/${created.id}?tab=overview`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function requestActivate(m: ApiMarket) {
    if (m.isPrimary) return;
    if (isIndiaMarket(m)) {
      void toggleStatus(m, true);
      return;
    }
    const profileCount =
      m.shippingProfiles?.length ??
      (m as ApiMarket & { _count?: { shippingProfiles?: number } })._count
        ?.shippingProfiles ??
      0;
    setActivateTarget(m);
    setActivateChecks({
      shipping: profileCount > 0,
      tax: Boolean(m.tax),
      export: false,
      phone: true,
    });
  }

  async function toggleStatus(m: ApiMarket, force = false) {
    if (m.isPrimary) return;
    const activating = m.status !== "ACTIVE";
    if (activating && !force && !isIndiaMarket(m)) {
      requestActivate(m);
      return;
    }
    setBusy(true);
    try {
      await consoleApi.updateMarket(m.id, {
        status: m.status === "ACTIVE" ? "INACTIVE" : "ACTIVE",
      });
      setActivateTarget(null);
      await load();
      toast.success(activating ? "Market activated" : "Market deactivated");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const canConfirmActivate =
    activateChecks.shipping &&
    activateChecks.tax &&
    activateChecks.export &&
    activateChecks.phone;

  return (
    <RequireRole roles={["OWNER", "ADMIN"]} permission="settings.store">
      <PageHeader
        eyebrow="Settings"
        title="Markets"
        description="Countries, currencies, and localized pricing."
        actions={
          <Button size="sm" onClick={() => setShowForm(true)}>
            Add market
          </Button>
        }
      />
      <SettingsHubShell active="markets">
        <Panel className="mb-3 border-dashed">
          <PanelHeader
            title="Export readiness"
            description="Keep international markets INACTIVE until IEC/LUT, shipping profiles, and tax flags are ready."
          />
          <ul className="list-inside list-disc text-xs text-muted">
            <li>IEC + LUT/AD code with your CA</li>
            <li>Shipping profile with zones and flat rates</li>
            <li>Tax / duties-at-delivery reviewed per market</li>
            <li>Phone dial codes supported for market countries</li>
          </ul>
        </Panel>

        {showForm ? (
          <Panel className="mb-3">
            <PanelHeader title="Add market" />
            <div className="mb-3 flex flex-wrap gap-2">
              {MARKET_TEMPLATES.map((t) => (
                <Button
                  key={t.handle}
                  size="sm"
                  variant="secondary"
                  onClick={() => applyTemplate(t)}
                >
                  Use {t.name} template
                </Button>
              ))}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <FieldLabel required>Name</FieldLabel>
                <input
                  className="field mt-1"
                  value={form.name}
                  onChange={(e) => {
                    const name = e.target.value;
                    setForm((f) => ({
                      ...f,
                      name,
                      handle: f.handleTouched ? f.handle : slugifyHandle(name),
                      currencyCode: f.countryCodes.length
                        ? suggestCurrency(f.countryCodes)
                        : f.currencyCode,
                    }));
                  }}
                />
              </label>
              <label className="block">
                <FieldLabel required>Handle</FieldLabel>
                <input
                  className="field mt-1 font-mono text-sm"
                  value={form.handle}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      handle: e.target.value,
                      handleTouched: true,
                    }))
                  }
                />
              </label>
              <label className="block">
                <FieldLabel>Currency (ISO 4217)</FieldLabel>
                <input
                  className="field mt-1 font-mono text-sm"
                  value={form.currencyCode}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      currencyCode: e.target.value.toUpperCase().slice(0, 3),
                    }))
                  }
                />
              </label>
              <div className="sm:col-span-2">
                <MarketCountryPicker
                  selected={form.countryCodes}
                  onChange={(countryCodes) =>
                    setForm((f) => ({
                      ...f,
                      countryCodes,
                      currencyCode: suggestCurrency(countryCodes),
                    }))
                  }
                />
              </div>
            </div>
            <div className="mt-3 flex gap-2">
              <Button size="sm" loading={busy} onClick={() => void createMarket()}>
                Create market
              </Button>
              <Button size="sm" variant="secondary" onClick={() => setShowForm(false)}>
                Cancel
              </Button>
            </div>
          </Panel>
        ) : null}

        {activateTarget ? (
          <Panel className="mb-3 border-[var(--accent)]/30">
            <PanelHeader
              title={`Activate ${activateTarget.name}?`}
              description="Confirm export readiness before making this market visible on the storefront."
            />
            <div className="space-y-2 text-sm">
              {(
                [
                  ["shipping", "Shipping profile exists"],
                  ["tax", "Tax and duties settings reviewed"],
                  ["export", "IEC/LUT/AD acknowledged with CA"],
                  ["phone", "Phone country codes supported"],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-[var(--accent)]"
                    checked={activateChecks[key]}
                    onChange={(e) =>
                      setActivateChecks((c) => ({
                        ...c,
                        [key]: e.target.checked,
                      }))
                    }
                  />
                  {label}
                </label>
              ))}
            </div>
            <div className="mt-3 flex gap-2">
              <Button
                size="sm"
                loading={busy}
                disabled={!canConfirmActivate}
                onClick={() => void toggleStatus(activateTarget, true)}
              >
                Activate market
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setActivateTarget(null)}
              >
                Cancel
              </Button>
              <Link href={`/markets/${activateTarget.id}`}>
                <Button size="sm" variant="ghost">
                  Finish setup →
                </Button>
              </Link>
            </div>
          </Panel>
        ) : null}

        <Panel flush>
          {loading ? (
            <TableSkeleton rows={5} />
          ) : loadError ? (
            <EmptyState
              title="Could not load markets"
              description={loadError}
              action={
                <Button size="sm" variant="secondary" onClick={() => void load()}>
                  Retry
                </Button>
              }
            />
          ) : rows.length === 0 ? (
            <EmptyState
              title="No markets yet"
              description="Run npm run seed:markets in backend, or add a market manually."
              action={
                <Button size="sm" onClick={() => setShowForm(true)}>
                  Add market
                </Button>
              }
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="console-table min-w-[720px]">
                <thead>
                  <tr>
                    <th>Market</th>
                    <th>Status</th>
                    <th>Currency</th>
                    <th>Countries</th>
                    <th>Phone</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((m) => (
                    <tr key={m.id}>
                      <td>
                        <p className="font-medium text-ink">{m.name}</p>
                        {m.isPrimary ? (
                          <SoftBadge tone="olive">Primary</SoftBadge>
                        ) : null}
                      </td>
                      <td>
                        <SoftBadge tone={m.status === "ACTIVE" ? "olive" : undefined}>
                          {m.status === "ACTIVE" ? "Active" : "Inactive"}
                        </SoftBadge>
                        {m.status === "INACTIVE" && !m.isPrimary ? (
                          <p className="mt-0.5 text-[10px] text-muted">
                            Hidden from storefront
                          </p>
                        ) : null}
                      </td>
                      <td className="font-mono text-xs">{m.currencyCode}</td>
                      <td className="text-xs text-muted">
                        {m.countryCodes.join(", ")}
                      </td>
                      <td>
                        <MarketDialPreview countryCodes={m.countryCodes} />
                      </td>
                      <td className="text-right">
                        <div className="flex justify-end gap-1">
                          <Link href={`/markets/${m.id}`}>
                            <Button size="sm" variant="ghost">
                              Manage
                            </Button>
                          </Link>
                          {!m.isPrimary ? (
                            <Button
                              size="sm"
                              variant="secondary"
                              loading={busy}
                              onClick={() => void toggleStatus(m)}
                            >
                              {m.status === "ACTIVE" ? "Deactivate" : "Activate"}
                            </Button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      </SettingsHubShell>
    </RequireRole>
  );
}
