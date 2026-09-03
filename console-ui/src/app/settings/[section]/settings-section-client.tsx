"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { useParams, useRouter } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { RequireRole } from "@/components/require-role";
import {
  Button,
  FieldLabel,
  Panel,
  PanelHeader,
  SoftBadge,
} from "@/components/ui-kit";
import { SettingsHubShell } from "@/components/ui/settings-hub-shell";
import { SettingsPanelStage } from "@/components/ui/settings-panel-stage";
import { SettingsSaveBar } from "@/components/ui/settings-save-bar";
import { SettingsSectionHeader } from "@/components/ui/settings-section-header";
import { SettingsSectionSkeleton } from "@/components/ui/settings-section-skeleton";
import { useToast } from "@/components/toast";
import { consoleApi } from "@/lib/api";
import { ROUTES } from "@/lib/routes";
import { SettingsContentPanel } from "@/components/panels/settings-content-panel";
import { ComplianceReadinessPanel } from "@/components/compliance-readiness-panel";
import {
  EMPTY_SETTINGS_FORM,
  LINK_ONLY_SECTIONS,
  SETTINGS_SECTIONS,
  isSettingsSectionId,
  settingsFromApi,
  settingsToApiPayload,
  type SettingsSectionId,
  type StoreSettingsApi,
  type StoreSettingsForm,
} from "../settings-config";

const PaymentsSettingsPanel = dynamic(
  () =>
    import("@/components/settings-provider-panels").then(
      (m) => m.PaymentsSettingsPanel,
    ),
  {
    loading: () => <SettingsSectionSkeleton variant="provider" />,
  },
);

const ShippingSettingsPanel = dynamic(
  () =>
    import("@/components/settings-provider-panels").then(
      (m) => m.ShippingSettingsPanel,
    ),
  {
    loading: () => <SettingsSectionSkeleton variant="provider" rows={5} />,
  },
);

const InfrastructureSettingsPanel = dynamic(
  () =>
    import("@/components/settings-provider-panels").then(
      (m) => m.InfrastructureSettingsPanel,
    ),
  {
    loading: () => <SettingsSectionSkeleton variant="infra" />,
  },
);

const TaxesSettingsPanel = dynamic(
  () =>
    import("@/components/taxes-settings-panel").then(
      (m) => m.TaxesSettingsPanel,
    ),
  {
    loading: () => <SettingsSectionSkeleton variant="table" rows={5} />,
  },
);

const SECTION_DIRTY_KEYS: Partial<
  Record<SettingsSectionId, (keyof StoreSettingsForm)[]>
> = {
  general: [
    "storeName",
    "supportEmail",
    "supportPhone",
    "aboutBody",
    "brandAccent",
    "brandBackground",
    "maintenanceMode",
    "checkoutPaused",
    "awbPaused",
  ],
  storefront: [
    "showInterestEnabled",
    "reviewsEnabled",
    "cookieBannerEnabled",
  ],
  policies: [
    "grievanceOfficerName",
    "grievanceOfficerDesignation",
    "grievanceOfficerEmail",
    "grievanceOfficerPhone",
  ],
  payments: ["paymentMethods"],
};

function pickSectionFields(
  form: StoreSettingsForm,
  keys: (keyof StoreSettingsForm)[],
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const k of keys) out[k] = form[k];
  return out;
}

function sectionDirty(
  form: StoreSettingsForm,
  baseline: StoreSettingsForm,
  section: SettingsSectionId,
): boolean {
  const keys = SECTION_DIRTY_KEYS[section];
  if (!keys) return false;
  return (
    JSON.stringify(pickSectionFields(form, keys)) !==
    JSON.stringify(pickSectionFields(baseline, keys))
  );
}

function emailOk(v: string): boolean {
  return !v.trim() || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());
}

function StorefrontStatusPanel({
  toggles,
  onVerified,
}: {
  toggles: Pick<
    StoreSettingsForm,
    "reviewsEnabled" | "showInterestEnabled" | "cookieBannerEnabled"
  >;
  onVerified?: (ok: boolean) => void;
}) {
  const [announcementCount, setAnnouncementCount] = useState<number | null>(
    null,
  );
  const [bootstrapOk, setBootstrapOk] = useState<boolean | null>(null);

  useEffect(() => {
    consoleApi
      .listStorefrontAnnouncements()
      .then((rows) =>
        setAnnouncementCount(rows.filter((r) => r.active).length),
      )
      .catch(() => setAnnouncementCount(null));
  }, []);

  useEffect(() => {
    consoleApi
      .getStorefrontBootstrap()
      .then((b) => {
        const ok =
          Boolean(b.reviewsEnabled) === toggles.reviewsEnabled &&
          Boolean(b.showInterestEnabled) === toggles.showInterestEnabled &&
          Boolean(b.cookieBannerEnabled) === toggles.cookieBannerEnabled;
        setBootstrapOk(ok);
        onVerified?.(ok);
      })
      .catch(() => {
        setBootstrapOk(null);
        onVerified?.(false);
      });
  }, [toggles, onVerified]);

  return (
    <Panel className="border-dashed">
      <PanelHeader title="Live storefront signals" />
      <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
        <span>
          Active announcements:{" "}
          <strong className="text-ink">
            {announcementCount == null ? "—" : announcementCount}
          </strong>
        </span>
        {bootstrapOk != null ? (
          <SoftBadge tone={bootstrapOk ? "olive" : "gold"}>
            {bootstrapOk ? "Bootstrap in sync" : "Bootstrap mismatch — save again"}
          </SoftBadge>
        ) : null}
      </div>
      <p className="mt-2 text-xs text-muted">
        Feature toggles round-trip via PATCH and affect{" "}
        <code className="text-xs">GET /storefront/bootstrap</code>.
      </p>
    </Panel>
  );
}

function ToggleRow({
  label,
  info,
  checked,
  onChange,
}: {
  label: string;
  info?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-4 rounded-[8px] border border-line/70 px-3 py-2.5">
      <div className="min-w-0">
        <FieldLabel info={info}>{label}</FieldLabel>
      </div>
      <input
        type="checkbox"
        className="mt-1 h-4 w-4 accent-[var(--accent)]"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
    </label>
  );
}

export default function SettingsSectionClient() {
  const params = useParams();
  const router = useRouter();
  const toast = useToast();
  const raw = String(params.section || "");
  const section: SettingsSectionId | null =
    raw === "notifications"
      ? "infrastructure"
      : isSettingsSectionId(raw)
        ? raw
        : null;

  const meta = SETTINGS_SECTIONS.find((s) => s.id === section);
  const [form, setForm] = useState<StoreSettingsForm>(EMPTY_SETTINGS_FORM);
  const [baseline, setBaseline] = useState<StoreSettingsForm>(EMPTY_SETTINGS_FORM);
  const [backupMarket, setBackupMarket] = useState<
    StoreSettingsApi["backupMarket"] | null
  >(null);
  const [invoiceNextSeq, setInvoiceNextSeq] = useState<number | undefined>();
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [savedFlash, setSavedFlash] = useState(false);
  const redirected = useRef(false);

  useEffect(() => {
    if (raw === "notifications" && !redirected.current) {
      redirected.current = true;
      router.replace(ROUTES.settingsInfrastructure);
    }
  }, [raw, router]);

  useEffect(() => {
    if (!section) {
      router.replace("/settings/general");
      return;
    }
    if (section === "markets") {
      router.replace(ROUTES.markets);
      return;
    }
    if (section === "locations") {
      router.replace(ROUTES.warehouses);
      return;
    }
    if (section === "users") {
      router.replace(ROUTES.access);
      return;
    }
  }, [section, router]);

  useEffect(() => {
    if (section === "content" || section === "infrastructure") {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    consoleApi
      .getSettings()
      .then(async (s) => {
        if (cancelled) return;
        const mapped = settingsFromApi(s);
        setForm(mapped);
        setBaseline(mapped);
        setInvoiceNextSeq(s.invoiceNextSeq);
        if (s.backupMarket) {
          setBackupMarket(s.backupMarket);
        } else if (s.backupMarketId) {
          const markets = await consoleApi.listMarketsAdmin().catch(() => []);
          const m = markets.find((row) => row.id === s.backupMarketId);
          if (m) {
            setBackupMarket({ id: m.id, handle: m.handle, name: m.name });
          }
        } else {
          setBackupMarket(null);
        }
      })
      .catch((e) => toast.error((e as Error).message))
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [section, toast]);

  const skipGlobalWait =
    section === "content" ||
    section === "infrastructure" ||
    (section !== null && LINK_ONLY_SECTIONS.includes(section));

  const settingsReady = !loading || skipGlobalWait;

  const dirty = section
    ? sectionDirty(form, baseline, section)
    : false;

  function set<K extends keyof StoreSettingsForm>(
    key: K,
    value: StoreSettingsForm[K],
  ) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  async function save() {
    if (!section || LINK_ONLY_SECTIONS.includes(section) || section === "content")
      return;

    if (section === "policies") {
      if (!emailOk(form.grievanceOfficerEmail)) {
        toast.error("Grievance officer email format is invalid");
        return;
      }
    }

    if (section === "payments" && !form.paymentMethods.trim()) {
      toast.error("Payment methods cannot be empty");
      return;
    }

    setBusy(true);
    try {
      const body = settingsToApiPayload(form, section);
      if (Object.keys(body).length === 0) {
        toast.info("Nothing to save in this section");
        return;
      }
      await consoleApi.updateSettings(body);
      setBaseline(form);
      setSavedFlash(true);
      toast.success("Settings saved");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (!section || !meta) {
    return null;
  }

  const linkOnly = LINK_ONLY_SECTIONS.includes(section);
  const showHeader = !linkOnly && section !== "infrastructure" && section !== "content";
  const wide = section === "infrastructure";

  return (
    <RequireRole roles={["OWNER", "ADMIN"]}>
      <SettingsHubShell active={section}>
        <SettingsPanelStage
          loading={!settingsReady}
          loaderLabel={`Loading ${meta.title.toLowerCase()}…`}
          sectionKey={section}
          wide={wide}
        >
          <div className="space-y-3">
            {showHeader ? (
              <SettingsSectionHeader section={section} />
            ) : null}

            {section === "general" ? (
              <>
                <ComplianceReadinessPanel />
                <Panel>
                  <PanelHeader title="Store" />
                  <div className="grid gap-3 md:grid-cols-2">
                    <label className="block md:col-span-2">
                      <FieldLabel>Store name</FieldLabel>
                      <input
                        value={form.storeName}
                        onChange={(e) => set("storeName", e.target.value)}
                        className="field"
                      />
                    </label>
                    <label className="block">
                      <FieldLabel info="Used on order emails and invoices.">
                        Support email
                      </FieldLabel>
                      <input
                        value={form.supportEmail}
                        onChange={(e) => set("supportEmail", e.target.value)}
                        className="field"
                        type="email"
                      />
                    </label>
                    <label className="block">
                      <FieldLabel>Support phone</FieldLabel>
                      <input
                        value={form.supportPhone}
                        onChange={(e) => set("supportPhone", e.target.value)}
                        className="field"
                      />
                    </label>
                  </div>
                  <div className="mt-4 space-y-2">
                    <ToggleRow
                      label="Maintenance mode"
                      info="Storefront shows maintenance when enabled."
                      checked={form.maintenanceMode}
                      onChange={(v) => set("maintenanceMode", v)}
                    />
                    <ToggleRow
                      label="Pause checkout"
                      info="Blocks new checkouts without taking the shop offline."
                      checked={form.checkoutPaused}
                      onChange={(v) => set("checkoutPaused", v)}
                    />
                    <ToggleRow
                      label="Pause AWB generation"
                      info="Stops automatic waybill creation during packing."
                      checked={form.awbPaused}
                      onChange={(v) => set("awbPaused", v)}
                    />
                  </div>
                </Panel>
                <Panel>
                  <PanelHeader
                    title="Fallback market"
                    description="Used when the primary market cannot serve a customer. Backend-only — contact engineering to change."
                  />
                  <p className="text-sm text-ink">
                    {backupMarket ? (
                      <>
                        <strong>{backupMarket.name}</strong>{" "}
                        <span className="text-muted">({backupMarket.handle})</span>
                      </>
                    ) : (
                      <span className="text-muted">Not configured</span>
                    )}
                  </p>
                  {backupMarket ? (
                    <Link
                      href={ROUTES.marketDetail(backupMarket.id)}
                      className="mt-2 inline-block text-xs font-medium text-[var(--accent)] hover:underline"
                    >
                      View market →
                    </Link>
                  ) : (
                    <Link
                      href={ROUTES.markets}
                      className="mt-2 inline-block text-xs font-medium text-[var(--accent)] hover:underline"
                    >
                      Markets →
                    </Link>
                  )}
                </Panel>
                <Panel>
                  <PanelHeader
                    title="Brand & about"
                    description="About page body and brand colors on the storefront."
                  />
                  <div className="grid gap-3 md:grid-cols-2">
                    <label className="block md:col-span-2">
                      <FieldLabel>About body</FieldLabel>
                      <textarea
                        className="field field-textarea"
                        rows={4}
                        value={form.aboutBody}
                        onChange={(e) => set("aboutBody", e.target.value)}
                      />
                    </label>
                    <label className="block">
                      <FieldLabel>Brand accent</FieldLabel>
                      <input
                        type="color"
                        className="field h-10 w-full cursor-pointer"
                        value={form.brandAccent}
                        onChange={(e) => set("brandAccent", e.target.value)}
                      />
                    </label>
                    <label className="block">
                      <FieldLabel>Brand background</FieldLabel>
                      <input
                        type="color"
                        className="field h-10 w-full cursor-pointer"
                        value={form.brandBackground}
                        onChange={(e) => set("brandBackground", e.target.value)}
                      />
                    </label>
                  </div>
                </Panel>
                <SettingsSaveBar
                  dirty={dirty}
                  busy={busy}
                  savedFlash={savedFlash}
                  onSave={() => void save()}
                />
              </>
            ) : null}

            {section === "storefront" ? (
              <>
                <StorefrontStatusPanel
                  toggles={{
                    reviewsEnabled: form.reviewsEnabled,
                    showInterestEnabled: form.showInterestEnabled,
                    cookieBannerEnabled: form.cookieBannerEnabled,
                  }}
                />
                <Panel>
                  <PanelHeader
                    title="Visibility & features"
                    description="What shoppers see on the live storefront."
                  />
                  <div className="space-y-2">
                    <ToggleRow
                      label="Product reviews"
                      info="Patrons section on product pages."
                      checked={form.reviewsEnabled}
                      onChange={(v) => set("reviewsEnabled", v)}
                    />
                    <ToggleRow
                      label="Show interest on sold-through sizes"
                      info="Signals demand for future collections."
                      checked={form.showInterestEnabled}
                      onChange={(v) => set("showInterestEnabled", v)}
                    />
                    <ToggleRow
                      label="Cookie banner"
                      info="Consent strip for analytics cookies."
                      checked={form.cookieBannerEnabled}
                      onChange={(v) => set("cookieBannerEnabled", v)}
                    />
                  </div>
                </Panel>
                <Panel>
                  <PanelHeader
                    title="Announcements & campaigns"
                    description="Storefront bar messages live under Experience — not the legacy settings announcement field."
                  />
                  <div className="flex flex-wrap gap-2">
                    <Link href={ROUTES.announcements}>
                      <Button variant="secondary" size="sm">
                        Storefront announcements
                      </Button>
                    </Link>
                    <Link href={ROUTES.campaigns}>
                      <Button variant="secondary" size="sm">
                        Email campaigns
                      </Button>
                    </Link>
                  </div>
                </Panel>
                <SettingsSaveBar
                  dirty={dirty}
                  busy={busy}
                  savedFlash={savedFlash}
                  onSave={() => void save()}
                />
              </>
            ) : null}

            {section === "content" ? (
              <Suspense
                fallback={<SettingsSectionSkeleton variant="table" rows={4} />}
              >
                <SettingsContentPanel />
              </Suspense>
            ) : null}

            {section === "payments" ? (
              <PaymentsSettingsPanel
                paymentMethods={form.paymentMethods}
                onChangeMethods={(v) => set("paymentMethods", v)}
                onSave={() => void save()}
                busy={busy}
                dirty={dirty}
                savedFlash={savedFlash}
              />
            ) : null}

            {section === "shipping" ? (
              <>
                <div className="flex justify-end">
                  <Link
                    href={ROUTES.shippingSim}
                    className="interactive text-xs font-medium text-ink-soft hover:text-ink"
                  >
                    Serviceability →
                  </Link>
                </div>
                <ShippingSettingsPanel />
              </>
            ) : null}

            {section === "taxes" ? (
              <TaxesSettingsPanel
                gstin={form.gstin}
                pan={form.pan}
                legalEntityName={form.legalEntityName}
                registeredAddress={form.registeredAddress}
                invoiceNextSeq={invoiceNextSeq}
                onChange={(key, v) => set(key, v)}
                onSaveStore={async () => {
                  const body = settingsToApiPayload(form, "taxes");
                  await consoleApi.updateSettings(body);
                  setBaseline((b) => ({ ...b, ...form }));
                }}
                busy={busy}
              />
            ) : null}

            {section === "infrastructure" ? (
              <InfrastructureSettingsPanel />
            ) : null}

            {section === "policies" ? (
              <>
                <Panel>
                  <PanelHeader
                    title="Returns"
                    description="Return and ship-back windows are configured per market, not store-wide."
                  />
                  <p className="text-sm text-ink-soft">
                    Edit return window days, ship-back days, and reverse pickup
                    rules on each market.
                  </p>
                  <Link
                    href={ROUTES.markets}
                    className="mt-3 inline-block text-xs font-medium text-[var(--accent)] hover:underline"
                  >
                    Markets →
                  </Link>
                </Panel>
                <Panel>
                  <PanelHeader
                    title="Legal entity (invoices)"
                    description="Edit GSTIN, PAN, legal name, and registered address under Taxes."
                  />
                  <dl className="grid gap-2 text-sm">
                    <div>
                      <dt className="text-[11px] font-medium text-muted">
                        Entity
                      </dt>
                      <dd className="text-ink">
                        {form.legalEntityName.trim() || "—"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] font-medium text-muted">
                        Address
                      </dt>
                      <dd className="whitespace-pre-line text-ink-soft">
                        {form.registeredAddress.trim() || "—"}
                      </dd>
                    </div>
                  </dl>
                  <Link
                    href="/settings/taxes"
                    className="mt-3 inline-block text-xs font-medium text-[var(--accent)] hover:underline"
                  >
                    Edit under Taxes →
                  </Link>
                </Panel>
                <Panel>
                  <PanelHeader
                    title="Grievance officer"
                    description="Required under Consumer Protection (E-Commerce) Rules."
                  />
                  <div className="grid gap-3 md:grid-cols-2">
                    <label className="block">
                      <FieldLabel>Name</FieldLabel>
                      <input
                        value={form.grievanceOfficerName}
                        onChange={(e) =>
                          set("grievanceOfficerName", e.target.value)
                        }
                        className="field"
                      />
                    </label>
                    <label className="block">
                      <FieldLabel>Designation</FieldLabel>
                      <input
                        value={form.grievanceOfficerDesignation}
                        onChange={(e) =>
                          set("grievanceOfficerDesignation", e.target.value)
                        }
                        className="field"
                      />
                    </label>
                    <label className="block">
                      <FieldLabel>Email</FieldLabel>
                      <input
                        value={form.grievanceOfficerEmail}
                        onChange={(e) =>
                          set("grievanceOfficerEmail", e.target.value)
                        }
                        className="field"
                        type="email"
                      />
                      {form.grievanceOfficerEmail.trim() &&
                      !emailOk(form.grievanceOfficerEmail) ? (
                        <p className="mt-1 text-[11px] text-[var(--accent)]">
                          Enter a valid email address
                        </p>
                      ) : null}
                    </label>
                    <label className="block">
                      <FieldLabel>Phone</FieldLabel>
                      <input
                        value={form.grievanceOfficerPhone}
                        onChange={(e) =>
                          set("grievanceOfficerPhone", e.target.value)
                        }
                        className="field"
                      />
                    </label>
                  </div>
                </Panel>
                <p className="text-xs text-muted">
                  Changes are recorded in the{" "}
                  <Link
                    href="/access?view=audit"
                    className="text-[var(--accent)] hover:underline"
                  >
                    audit log
                  </Link>
                  .
                </p>
                <SettingsSaveBar
                  dirty={dirty}
                  busy={busy}
                  savedFlash={savedFlash}
                  onSave={() => void save()}
                />
              </>
            ) : null}
          </div>
        </SettingsPanelStage>
      </SettingsHubShell>
    </RequireRole>
  );
}
