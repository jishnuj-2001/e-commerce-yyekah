"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Panel, PanelHeader, SoftBadge, TableSkeleton } from "@/components/ui-kit";
import { consoleApi, type ApiMarket } from "@/lib/api";
import {
  settingsFromApi,
  type StoreSettingsApi,
} from "@/app/settings/settings-config";
import { gstinFormatOk } from "@/lib/india-gst";
import { ROUTES } from "@/lib/routes";

type Check = {
  id: string;
  label: string;
  ok: boolean;
  detail: string;
  href?: string;
};

function tone(ok: boolean): "olive" | undefined {
  return ok ? "olive" : undefined;
}

export function ComplianceReadinessPanel({
  settings: settingsProp,
  loadingSettings: loadingProp,
}: {
  settings?: StoreSettingsApi | null;
  loadingSettings?: boolean;
} = {}) {
  const [settings, setSettings] = useState<StoreSettingsApi | null>(
    settingsProp ?? null,
  );
  const [loadingSettings, setLoadingSettings] = useState(
    loadingProp ?? !settingsProp,
  );
  const [markets, setMarkets] = useState<ApiMarket[]>([]);
  const [loadingMarkets, setLoadingMarkets] = useState(true);

  useEffect(() => {
    if (settingsProp != null) {
      setSettings(settingsProp);
      setLoadingSettings(Boolean(loadingProp));
    }
  }, [settingsProp, loadingProp]);

  useEffect(() => {
    if (settingsProp != null) return;
    consoleApi
      .getSettings()
      .then(setSettings)
      .catch(() => setSettings(null))
      .finally(() => setLoadingSettings(false));
  }, [settingsProp]);

  useEffect(() => {
    consoleApi
      .listMarketsAdmin()
      .then(setMarkets)
      .catch(() => setMarkets([]))
      .finally(() => setLoadingMarkets(false));
  }, []);

  const form = useMemo(
    () => (settings ? settingsFromApi(settings) : null),
    [settings],
  );

  const checks = useMemo((): Check[] => {
    const india =
      markets.find((m) => m.isPrimary && m.status === "ACTIVE") ||
      markets.find((m) => m.handle === "india") ||
      null;
    const intlActive = markets.filter(
      (m) => m.status === "ACTIVE" && !m.isPrimary,
    );
    const gstinOk = gstinFormatOk(form?.gstin || "");
    const panOk = /^[A-Z]{5}[0-9]{4}[A-Z]$/i.test((form?.pan || "").trim());
    const legalOk = Boolean(
      form?.legalEntityName?.trim() && form?.registeredAddress?.trim(),
    );
    const grievanceOk = Boolean(
      form?.grievanceOfficerName?.trim() && form?.grievanceOfficerEmail?.trim(),
    );
    const testGstin = /TEST|DEMO|PLACEHOLDER/i.test(form?.gstin || "");

    return [
      {
        id: "gstin",
        label: "GSTIN configured",
        ok: gstinOk && !testGstin,
        detail: gstinOk
          ? testGstin
            ? "Replace demo GSTIN before production invoices"
            : "Valid format"
          : "Add GSTIN under Taxes",
        href: "/settings/taxes",
      },
      {
        id: "pan",
        label: "PAN configured",
        ok: panOk,
        detail: panOk ? "Valid format" : "Add PAN under Taxes",
        href: "/settings/taxes",
      },
      {
        id: "legal",
        label: "Legal entity on invoices",
        ok: legalOk,
        detail: legalOk ? "Name and address set" : "Complete under Taxes",
        href: "/settings/taxes",
      },
      {
        id: "grievance",
        label: "Grievance officer published",
        ok: grievanceOk,
        detail: grievanceOk
          ? "Footer and policy page use live settings"
          : "Add name and email under Policies",
        href: "/settings/policies",
      },
      {
        id: "india",
        label: "India market active & primary",
        ok: Boolean(india?.status === "ACTIVE" && india?.isPrimary),
        detail: india
          ? `${india.name} · ${india.status}`
          : "Seed or create india market",
        href: ROUTES.markets,
      },
      {
        id: "intl",
        label: "Intl markets dormant until export ready",
        ok: intlActive.length === 0,
        detail:
          intlActive.length === 0
            ? "No non-primary ACTIVE markets"
            : `${intlActive.map((m) => m.name).join(", ")} active — review export checklist`,
        href: ROUTES.markets,
      },
    ];
  }, [form, markets]);

  const loading = loadingSettings || loadingMarkets;
  const passCount = checks.filter((c) => c.ok).length;
  const allOk = passCount === checks.length;

  if (loading) return <TableSkeleton rows={4} />;

  return (
    <Panel>
      <PanelHeader
        title="Compliance readiness"
        description="India D2C go-live checklist. Not legal advice — confirm with your CA."
      />
      <div className="mb-3 flex items-center gap-2">
        <SoftBadge tone={allOk ? "olive" : undefined}>
          {passCount}/{checks.length} ready
        </SoftBadge>
      </div>
      <ul className="space-y-2">
        {checks.map((c) => (
          <li
            key={c.id}
            className="flex flex-wrap items-start justify-between gap-2 rounded border border-line px-3 py-2 text-sm"
          >
            <div>
              <p className="font-medium text-ink">{c.label}</p>
              <p className="text-xs text-muted">{c.detail}</p>
            </div>
            <div className="flex items-center gap-2">
              <SoftBadge tone={tone(c.ok)}>{c.ok ? "OK" : "Action"}</SoftBadge>
              {c.href ? (
                <Link
                  href={c.href}
                  className="text-xs font-medium text-[var(--accent)] hover:underline"
                >
                  Fix →
                </Link>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-muted">
        Catalog HSN/origin: run{" "}
        <code className="rounded bg-paper-muted px-1">npm run audit:products</code>{" "}
        in backend.
      </p>
    </Panel>
  );
}
