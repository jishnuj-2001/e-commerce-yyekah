"use client";

import Link from "next/link";
import { RequireRole } from "@/components/require-role";
import { SectionLoader } from "@/components/loader";
import {
  Button,
  FieldLabel,
  PageHeader,
  Panel,
  PanelHeader,
  SoftBadge,
  StatTile,
} from "@/components/ui-kit";
import { useToast } from "@/components/toast";
import { ROUTES } from "@/lib/routes";
import { emailOk } from "../settings-config";
import { useStoreSettings } from "../use-store-settings";

export default function SettingsPoliciesPage() {
  const toast = useToast();
  const { form, set, loading, pending, dirty, saveFields } = useStoreSettings();

  const officerOk = Boolean(
    form.grievanceOfficerName.trim() &&
      form.grievanceOfficerEmail.trim() &&
      emailOk(form.grievanceOfficerEmail),
  );

  if (loading) {
    return (
      <RequireRole permission="settings.store">
        <SectionLoader label="Loading policies…" />
      </RequireRole>
    );
  }

  return (
    <RequireRole permission="settings.store">
      <PageHeader
        eyebrow="Settings"
        title="Policies"
        description="Grievance officer published on the storefront. Return windows are per market. Policy page copy is under Content."
        actions={
          <>
            <Link href={ROUTES.settingsContent}>
              <Button size="sm" variant="secondary">
                Policy copy
              </Button>
            </Link>
            <Link href={ROUTES.markets}>
              <Button size="sm" variant="secondary">
                Return windows
              </Button>
            </Link>
          </>
        }
      />

      <div className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile
          label="Officer"
          value={officerOk ? "Published" : "Incomplete"}
          tone={officerOk ? "success" : "warning"}
          hint={form.grievanceOfficerName.trim() || "Name required"}
        />
        <StatTile
          label="Email"
          value={form.grievanceOfficerEmail.trim() ? "Set" : "Unset"}
        />
        <StatTile
          label="Legal entity"
          value={form.legalEntityName.trim() || "Unset"}
          href={ROUTES.settingsTaxes}
        />
        <StatTile
          label="Returns"
          value="Per market"
          href={ROUTES.markets}
        />
      </div>

      <div className="mt-4 grid min-w-0 gap-4 lg:grid-cols-2">
        <Panel>
          <PanelHeader
            title="Grievance officer"
            description="Required under Consumer Protection (E-Commerce) Rules."
            actions={
              <Button
                size="sm"
                loading={pending === "officer"}
                disabled={
                  !dirty([
                    "grievanceOfficerName",
                    "grievanceOfficerDesignation",
                    "grievanceOfficerEmail",
                    "grievanceOfficerPhone",
                  ])
                }
                onClick={() => {
                  if (!emailOk(form.grievanceOfficerEmail)) {
                    toast.error("Grievance officer email format is invalid");
                    return;
                  }
                  void saveFields(
                    [
                      "grievanceOfficerName",
                      "grievanceOfficerDesignation",
                      "grievanceOfficerEmail",
                      "grievanceOfficerPhone",
                    ],
                    "officer",
                    "Grievance officer saved",
                  );
                }}
              >
                Save
              </Button>
            }
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <FieldLabel>Name</FieldLabel>
              <input
                className="field mt-1"
                value={form.grievanceOfficerName}
                onChange={(e) => set("grievanceOfficerName", e.target.value)}
              />
            </label>
            <label className="block">
              <FieldLabel>Designation</FieldLabel>
              <input
                className="field mt-1"
                value={form.grievanceOfficerDesignation}
                onChange={(e) =>
                  set("grievanceOfficerDesignation", e.target.value)
                }
              />
            </label>
            <label className="block">
              <FieldLabel>Email</FieldLabel>
              <input
                className="field mt-1"
                type="email"
                value={form.grievanceOfficerEmail}
                onChange={(e) => set("grievanceOfficerEmail", e.target.value)}
              />
              {form.grievanceOfficerEmail.trim() &&
              !emailOk(form.grievanceOfficerEmail) ? (
                <p className="mt-1 text-[11px] text-[var(--accent)]">
                  Enter a valid email
                </p>
              ) : null}
            </label>
            <label className="block">
              <FieldLabel>Phone</FieldLabel>
              <input
                className="field mt-1"
                value={form.grievanceOfficerPhone}
                onChange={(e) => set("grievanceOfficerPhone", e.target.value)}
              />
            </label>
          </div>
        </Panel>

        <Panel>
          <PanelHeader
            title="Legal entity on invoices"
            description="GSTIN and registered address live under Taxes."
          />
          <dl className="grid gap-3 text-sm">
            <div>
              <dt className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted">
                Entity
              </dt>
              <dd className="mt-0.5 text-ink">
                {form.legalEntityName.trim() || "—"}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted">
                Address
              </dt>
              <dd className="mt-0.5 whitespace-pre-line text-ink-soft">
                {form.registeredAddress.trim() || "—"}
              </dd>
            </div>
            <div className="flex items-center gap-2">
              <SoftBadge tone={form.gstin.trim() ? "olive" : "gold"}>
                {form.gstin.trim() ? "GSTIN set" : "GSTIN missing"}
              </SoftBadge>
              <Link href={ROUTES.settingsTaxes}>
                <Button size="sm" variant="ghost">
                  Edit in Taxes
                </Button>
              </Link>
            </div>
          </dl>
        </Panel>
      </div>
    </RequireRole>
  );
}
