"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { RequireRole } from "@/components/require-role";
import { SectionLoader } from "@/components/loader";
import {
  Button,
  DataPanel,
  FieldLabel,
  PageHeader,
  Panel,
  PanelHeader,
  SoftBadge,
  StatTile,
} from "@/components/ui-kit";
import { useToast } from "@/components/toast";
import { consoleApi, type ApiMarket } from "@/lib/api";
import { gstinFormatOk } from "@/lib/india-gst";
import { ROUTES } from "@/lib/routes";
import {
  DEFAULT_LEGAL_NAV,
  DEFAULT_PRIMARY_NAV,
  isSafeStoreNavHref,
  parseStoreNav,
  type StoreNavLink,
} from "@/lib/store-nav";
import { useStoreSettings } from "../use-store-settings";

function NavLinkEditor({
  rows,
  onChange,
}: {
  rows: StoreNavLink[];
  onChange: (next: StoreNavLink[]) => void;
}) {
  return (
    <div className="space-y-2">
      {rows.map((row, i) => (
        <div key={i} className="grid grid-cols-[1fr_1fr_auto] gap-2">
          <input
            className="field"
            value={row.label}
            placeholder="Label"
            onChange={(e) => {
              const next = rows.map((r, idx) =>
                idx === i ? { ...r, label: e.target.value } : r,
              );
              onChange(next);
            }}
          />
          <input
            className="field"
            value={row.href}
            placeholder="/path"
            onChange={(e) => {
              const next = rows.map((r, idx) =>
                idx === i ? { ...r, href: e.target.value } : r,
              );
              onChange(next);
            }}
          />
          <Button
            size="sm"
            variant="ghost"
            onClick={() => onChange(rows.filter((_, idx) => idx !== i))}
          >
            Remove
          </Button>
        </div>
      ))}
      {rows.length < 12 ? (
        <Button
          size="sm"
          variant="secondary"
          onClick={() => onChange([...rows, { href: "/", label: "" }])}
        >
          Add link
        </Button>
      ) : null}
    </div>
  );
}

export default function SettingsGeneralPage() {
  const {
    form,
    set,
    raw,
    backupMarket,
    loading,
    pending,
    dirty,
    saveFields,
    saveToggle,
    reload,
  } = useStoreSettings();
  const [markets, setMarkets] = useState<ApiMarket[]>([]);
  const [primary, setPrimary] = useState<StoreNavLink[]>(DEFAULT_PRIMARY_NAV);
  const [legal, setLegal] = useState<StoreNavLink[]>(DEFAULT_LEGAL_NAV);
  const [navPending, setNavPending] = useState(false);
  const toast = useToast();

  useEffect(() => {
    consoleApi
      .listMarketsAdmin()
      .then(setMarkets)
      .catch(() => setMarkets([]));
  }, []);

  useEffect(() => {
    const parsed = parseStoreNav(raw?.navJson);
    setPrimary(parsed.primary);
    setLegal(parsed.legal);
  }, [raw]);

  const savedNav = parseStoreNav(raw?.navJson);
  const navDirty =
    JSON.stringify(primary) !== JSON.stringify(savedNav.primary) ||
    JSON.stringify(legal) !== JSON.stringify(savedNav.legal);

  async function saveNav() {
    const nextPrimary = primary.filter(
      (r) => r.label.trim() && isSafeStoreNavHref(r.href),
    );
    const nextLegal = legal.filter(
      (r) => r.label.trim() && isSafeStoreNavHref(r.href),
    );
    if (!nextPrimary.length) {
      toast.error("Keep at least one header link with a /path href.");
      return;
    }
    setNavPending(true);
    try {
      await consoleApi.updateSettings({
        navJson: { primary: nextPrimary, legal: nextLegal },
      });
      toast.success("Navigation saved");
      await reload();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setNavPending(false);
    }
  }

  const checks = useMemo(() => {
    const india =
      markets.find((m) => m.isPrimary && m.status === "ACTIVE") ||
      markets.find((m) => m.handle === "india") ||
      null;
    const intlActive = markets.filter(
      (m) => m.status === "ACTIVE" && !m.isPrimary,
    );
    const gstinOk = gstinFormatOk(form.gstin);
    const panOk = /^[A-Z]{5}[0-9]{4}[A-Z]$/i.test(form.pan.trim());
    const legalOk = Boolean(
      form.legalEntityName.trim() && form.registeredAddress.trim(),
    );
    const grievanceOk = Boolean(
      form.grievanceOfficerName.trim() && form.grievanceOfficerEmail.trim(),
    );
    const testGstin = /TEST|DEMO|PLACEHOLDER/i.test(form.gstin);
    return [
      {
        id: "gstin",
        label: "GSTIN",
        ok: gstinOk && !testGstin,
        detail: gstinOk
          ? testGstin
            ? "Replace demo GSTIN before invoices"
            : "Valid format"
          : "Add under Taxes",
        href: ROUTES.settingsTaxes,
      },
      {
        id: "pan",
        label: "PAN",
        ok: panOk,
        detail: panOk ? "Valid format" : "Add under Taxes",
        href: ROUTES.settingsTaxes,
      },
      {
        id: "legal",
        label: "Legal entity",
        ok: legalOk,
        detail: legalOk ? "Name and address set" : "Complete under Taxes",
        href: ROUTES.settingsTaxes,
      },
      {
        id: "grievance",
        label: "Grievance officer",
        ok: grievanceOk,
        detail: grievanceOk ? "Published on storefront" : "Add under Policies",
        href: ROUTES.settingsPolicies,
      },
      {
        id: "india",
        label: "India market",
        ok: Boolean(india?.status === "ACTIVE" && india?.isPrimary),
        detail: india ? `${india.name} · ${india.status}` : "Create India market",
        href: ROUTES.markets,
      },
      {
        id: "intl",
        label: "Export markets",
        ok: intlActive.length === 0,
        detail:
          intlActive.length === 0
            ? "Inactive until export-ready"
            : `${intlActive.map((m) => m.name).join(", ")} active`,
        href: ROUTES.markets,
      },
    ];
  }, [form, markets]);

  const readyCount = checks.filter((c) => c.ok).length;

  if (loading) {
    return (
      <RequireRole permission="settings.store">
        <SectionLoader label="Loading general…" />
      </RequireRole>
    );
  }

  return (
    <RequireRole permission="settings.store">
      <PageHeader
        eyebrow="Settings"
        title="General"
        description="Store identity, operational kill switches, and India go-live checklist."
        actions={
          <Link href={ROUTES.accessAudit}>
            <Button size="sm" variant="secondary">
              Audit log
            </Button>
          </Link>
        }
      />

      <div className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile
          label="Store"
          value={form.storeName.trim() || "Unset"}
          hint={form.supportEmail.trim() || "No support email"}
        />
        <StatTile
          label="Storefront"
          value={form.maintenanceMode ? "Maintenance" : "Live"}
          tone={form.maintenanceMode ? "warning" : "success"}
          hint={form.checkoutPaused ? "Checkout paused" : "Checkout open"}
        />
        <StatTile
          label="AWB"
          value={form.awbPaused ? "Paused" : "On"}
          tone={form.awbPaused ? "warning" : "default"}
          hint="Automatic waybills at pack"
        />
        <StatTile
          label="Go-live"
          value={`${readyCount}/${checks.length}`}
          tone={readyCount === checks.length ? "success" : "warning"}
          hint="India D2C checklist"
        />
      </div>

      <div className="mt-4 grid min-w-0 gap-4 lg:grid-cols-2">
        <Panel>
          <PanelHeader
            title="Store identity"
            description="Name and support contacts used on emails and invoices."
            actions={
              <Button
                size="sm"
                loading={pending === "identity"}
                disabled={!dirty(["storeName", "supportEmail", "supportPhone"])}
                onClick={() =>
                  void saveFields(
                    ["storeName", "supportEmail", "supportPhone"],
                    "identity",
                    "Store identity saved",
                  )
                }
              >
                Save
              </Button>
            }
          />
          <div className="grid gap-3">
            <label className="block">
              <FieldLabel>Store name</FieldLabel>
              <input
                className="field mt-1"
                value={form.storeName}
                onChange={(e) => set("storeName", e.target.value)}
              />
            </label>
            <label className="block">
              <FieldLabel info="Used on order emails and invoices.">
                Support email
              </FieldLabel>
              <input
                className="field mt-1"
                type="email"
                value={form.supportEmail}
                onChange={(e) => set("supportEmail", e.target.value)}
              />
            </label>
            <label className="block">
              <FieldLabel>Support phone</FieldLabel>
              <input
                className="field mt-1"
                value={form.supportPhone}
                onChange={(e) => set("supportPhone", e.target.value)}
              />
            </label>
          </div>
        </Panel>

        <DataPanel
          title="Operations"
          description="Each switch saves immediately."
        >
          <table className="console-table">
            <thead>
              <tr>
                <th>Control</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {(
                [
                  {
                    key: "maintenanceMode" as const,
                    label: "Maintenance mode",
                    hint: "Storefront shows maintenance",
                    onLabel: "On",
                    offLabel: "Live",
                  },
                  {
                    key: "checkoutPaused" as const,
                    label: "Pause checkout",
                    hint: "Blocks new checkouts",
                    onLabel: "Paused",
                    offLabel: "Open",
                  },
                  {
                    key: "awbPaused" as const,
                    label: "Pause AWB generation",
                    hint: "Stops automatic waybills",
                    onLabel: "Paused",
                    offLabel: "On",
                  },
                ] as const
              ).map((row) => (
                <tr key={row.key}>
                  <td>
                    <p className="font-medium text-ink">{row.label}</p>
                    <p className="text-xs text-muted">{row.hint}</p>
                  </td>
                  <td>
                    <SoftBadge tone={form[row.key] ? "gold" : "olive"}>
                      {form[row.key] ? row.onLabel : row.offLabel}
                    </SoftBadge>
                  </td>
                  <td className="text-right">
                    <Button
                      size="sm"
                      variant="secondary"
                      loading={pending === row.key}
                      onClick={() => void saveToggle(row.key, !form[row.key])}
                    >
                      {form[row.key] ? "Turn off" : "Turn on"}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </DataPanel>
      </div>

      <div className="mt-4 grid min-w-0 gap-4 lg:grid-cols-2">
        <Panel>
          <PanelHeader
            title="Fallback market"
            description="Used when the primary market cannot serve a customer."
          />
          {backupMarket ? (
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-ink">{backupMarket.name}</p>
                <p className="text-xs text-muted">{backupMarket.handle}</p>
              </div>
              <Link href={ROUTES.marketDetail(backupMarket.id)}>
                <Button size="sm" variant="secondary">
                  Open market
                </Button>
              </Link>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm text-muted">Not configured</p>
              <Link href={ROUTES.markets}>
                <Button size="sm" variant="secondary">
                  Markets
                </Button>
              </Link>
            </div>
          )}
        </Panel>

        <Panel>
          <PanelHeader
            title="Brand"
            description="About intro and storefront colors (paper background and sage accent)."
            actions={
              <Button
                size="sm"
                loading={pending === "brand"}
                disabled={
                  !dirty(["aboutBody", "brandAccent", "brandBackground"])
                }
                onClick={() =>
                  void saveFields(
                    ["aboutBody", "brandAccent", "brandBackground"],
                    "brand",
                    "Brand saved",
                  )
                }
              >
                Save
              </Button>
            }
          />
          <label className="block">
            <FieldLabel>About body</FieldLabel>
            <textarea
              className="field field-textarea mt-1"
              rows={3}
              value={form.aboutBody}
              onChange={(e) => set("aboutBody", e.target.value)}
            />
          </label>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <label className="block">
              <FieldLabel>Accent</FieldLabel>
              <input
                type="color"
                className="field mt-1 h-10 w-full cursor-pointer"
                value={form.brandAccent}
                onChange={(e) => set("brandAccent", e.target.value)}
              />
            </label>
            <label className="block">
              <FieldLabel>Background</FieldLabel>
              <input
                type="color"
                className="field mt-1 h-10 w-full cursor-pointer"
                value={form.brandBackground}
                onChange={(e) => set("brandBackground", e.target.value)}
              />
            </label>
          </div>
        </Panel>
      </div>

      <Panel className="mt-4">
        <PanelHeader
          title="Storefront navigation"
          description="Header and footer Explore links. Footer Help uses the legal list. Relative /paths only."
          actions={
            <Button
              size="sm"
              loading={navPending}
              disabled={!navDirty}
              onClick={() => void saveNav()}
            >
              Save nav
            </Button>
          }
        />
        <div className="grid min-w-0 gap-6 lg:grid-cols-2">
          <div>
            <FieldLabel>Header / Explore</FieldLabel>
            <div className="mt-2">
              <NavLinkEditor rows={primary} onChange={setPrimary} />
            </div>
          </div>
          <div>
            <FieldLabel>Footer Help (legal)</FieldLabel>
            <div className="mt-2">
              <NavLinkEditor rows={legal} onChange={setLegal} />
            </div>
          </div>
        </div>
      </Panel>

      <DataPanel
        className="mt-4"
        title="Go-live checklist"
        description="India D2C readiness. Confirm legal fields with your CA."
      >
        <table className="console-table">
          <thead>
            <tr>
              <th>Item</th>
              <th>Status</th>
              <th>Detail</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {checks.map((c) => (
              <tr key={c.id}>
                <td className="font-medium text-ink">{c.label}</td>
                <td>
                  <SoftBadge tone={c.ok ? "olive" : "gold"}>
                    {c.ok ? "Ready" : "Needs work"}
                  </SoftBadge>
                </td>
                <td className="text-muted">{c.detail}</td>
                <td className="text-right">
                  <Link href={c.href}>
                    <Button size="sm" variant="ghost">
                      Open
                    </Button>
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </DataPanel>
    </RequireRole>
  );
}
