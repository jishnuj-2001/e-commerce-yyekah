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
import { consoleApi, type ApiMarket } from "@/lib/api";
import { gstinFormatOk } from "@/lib/india-gst";
import { ROUTES } from "@/lib/routes";
import { useStoreSettings } from "../use-store-settings";

export default function SettingsGeneralPage() {
  const {
    form,
    set,
    backupMarket,
    loading,
    pending,
    dirty,
    saveFields,
    saveToggle,
  } = useStoreSettings();
  const [markets, setMarkets] = useState<ApiMarket[]>([]);

  useEffect(() => {
    consoleApi
      .listMarketsAdmin()
      .then(setMarkets)
      .catch(() => setMarkets([]));
  }, []);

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
            description="About page body and storefront colors."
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
