"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { RequireRole } from "@/components/require-role";
import {
  Button,
  FieldLabel,
  FormSkeleton,
  PageHeader,
  Panel,
  PanelHeader,
} from "@/components/ui-kit";
import { useToast } from "@/components/toast";
import { consoleApi } from "@/lib/api";
import {
  EMPTY_SETTINGS_FORM,
  LINK_ONLY_SECTIONS,
  SETTINGS_SECTIONS,
  isSettingsSectionId,
  settingsFromApi,
  settingsToApiPayload,
  type SettingsSectionId,
  type StoreSettingsForm,
} from "../settings-config";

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
    <label className="flex cursor-pointer items-start justify-between gap-4 rounded-xl border border-line/70 px-3 py-3">
      <div className="min-w-0">
        <FieldLabel info={info}>{label}</FieldLabel>
      </div>
      <input
        type="checkbox"
        className="mt-1 h-4 w-4 accent-[var(--terracotta)]"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
    </label>
  );
}

function LinkOutPanel({
  title,
  description,
  href,
  cta,
}: {
  title: string;
  description: string;
  href: string;
  cta: string;
}) {
  return (
    <Panel>
      <PanelHeader title={title} description={description} />
      <Link href={href}>
        <Button variant="secondary" size="sm">
          {cta}
        </Button>
      </Link>
    </Panel>
  );
}

export default function SettingsSectionClient() {
  const params = useParams();
  const router = useRouter();
  const toast = useToast();
  const raw = String(params.section || "");
  const section: SettingsSectionId | null = isSettingsSectionId(raw)
    ? raw
    : null;

  const meta = SETTINGS_SECTIONS.find((s) => s.id === section);
  const [form, setForm] = useState<StoreSettingsForm>(EMPTY_SETTINGS_FORM);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!section) {
      router.replace("/settings");
      return;
    }
    if (LINK_ONLY_SECTIONS.includes(section)) {
      setLoading(false);
      return;
    }
    setLoading(true);
    consoleApi
      .getSettings()
      .then((s) => setForm(settingsFromApi(s)))
      .catch((e) => toast.error((e as Error).message))
      .finally(() => setLoading(false));
  }, [section, router, toast]);

  function set<K extends keyof StoreSettingsForm>(
    key: K,
    value: StoreSettingsForm[K],
  ) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  async function save() {
    if (!section || LINK_ONLY_SECTIONS.includes(section)) return;
    setBusy(true);
    try {
      const body = settingsToApiPayload(form, section);
      if (Object.keys(body).length === 0) {
        toast.info("Nothing to save in this section");
        return;
      }
      await consoleApi.updateSettings(body);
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

  return (
    <RequireRole roles={["OWNER", "ADMIN"]}>
      <PageHeader
        title={meta.title}
        description={meta.description}
        actions={
          <Link
            href="/settings"
            className="interactive text-xs font-medium text-ink-soft hover:text-ink"
          >
            â† All settings
          </Link>
        }
      />

      {loading ? (
        <FormSkeleton rows={5} />
      ) : (
        <div className="max-w-3xl space-y-4">
          {section === "general" ? (
            <Panel>
              <PanelHeader title="Store" />
              <div className="grid gap-4 md:grid-cols-2">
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
                <label className="block md:col-span-2">
                  <FieldLabel info="Shown on the storefront header. Leave blank to hide.">
                    Announcement bar
                  </FieldLabel>
                  <input
                    value={form.announcement}
                    onChange={(e) => set("announcement", e.target.value)}
                    className="field"
                    placeholder="Free shipping over â‚¹1,000 Â· New Selects this week"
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
          ) : null}

          {section === "brand" ? (
            <Panel>
              <PanelHeader title="Look & about" />
              <div className="grid gap-4 md:grid-cols-2">
                <label className="block">
                  <FieldLabel>Accent color</FieldLabel>
                  <input
                    value={form.brandAccent}
                    onChange={(e) => set("brandAccent", e.target.value)}
                    className="field"
                    placeholder="#BFCBB3"
                  />
                </label>
                <label className="block">
                  <FieldLabel>Background color</FieldLabel>
                  <input
                    value={form.brandBackground}
                    onChange={(e) => set("brandBackground", e.target.value)}
                    className="field"
                    placeholder="#FAFAF8"
                  />
                </label>
                <label className="block md:col-span-2">
                  <FieldLabel>About body</FieldLabel>
                  <textarea
                    value={form.aboutBody}
                    onChange={(e) => set("aboutBody", e.target.value)}
                    className="field field-textarea"
                    rows={6}
                  />
                </label>
              </div>
            </Panel>
          ) : null}

          {section === "payments" ? (
            <Panel>
              <PanelHeader
                title="Payment methods"
                description="Comma-separated labels â€” must match what Razorpay accepts for your account."
              />
              <label className="block">
                <FieldLabel>Supported methods</FieldLabel>
                <input
                  value={form.paymentMethods}
                  onChange={(e) => set("paymentMethods", e.target.value)}
                  className="field"
                  placeholder="UPI,Cards,Netbanking,Wallets"
                />
              </label>
            </Panel>
          ) : null}

          {section === "checkout" ? (
            <Panel>
              <PanelHeader title="Checkout behaviour" />
              <div className="space-y-2">
                <ToggleRow
                  label="Show interest / waitlist"
                  info="Lets shoppers register interest when an item is unavailable."
                  checked={form.showInterestEnabled}
                  onChange={(v) => set("showInterestEnabled", v)}
                />
                <ToggleRow
                  label="Pause checkout"
                  checked={form.checkoutPaused}
                  onChange={(v) => set("checkoutPaused", v)}
                />
              </div>
            </Panel>
          ) : null}

          {section === "accounts" ? (
            <LinkOutPanel
              title="Customer accounts"
              description="Browse orders, notes, and profiles under Customers."
              href="/customers"
              cta="Open customers"
            />
          ) : null}

          {section === "shipping" ? (
            <Panel>
              <PanelHeader
                title="Shipping"
                description="Amounts in paise (â‚¹1 = 100). Used at checkout."
              />
              <div className="grid gap-4 md:grid-cols-2">
                <label className="block">
                  <FieldLabel>Default courier</FieldLabel>
                  <input
                    value={form.defaultCourier}
                    onChange={(e) => set("defaultCourier", e.target.value)}
                    className="field"
                  />
                </label>
                <label className="block">
                  <FieldLabel info="Order subtotal (paise) at or above which shipping is free.">
                    Free shipping min (paise)
                  </FieldLabel>
                  <input
                    value={form.freeShippingMinPaise}
                    onChange={(e) =>
                      set("freeShippingMinPaise", e.target.value)
                    }
                    className="field"
                    inputMode="numeric"
                  />
                </label>
                <label className="block">
                  <FieldLabel info="Flat checkout shipping when below the free-shipping minimum.">
                    Flat shipping (paise)
                  </FieldLabel>
                  <input
                    value={form.flatShippingPaise}
                    onChange={(e) => set("flatShippingPaise", e.target.value)}
                    className="field"
                    inputMode="numeric"
                  />
                </label>
              </div>
            </Panel>
          ) : null}

          {section === "taxes" ? (
            <Panel>
              <PanelHeader title="Tax identifiers" />
              <div className="grid gap-4 md:grid-cols-2">
                <label className="block">
                  <FieldLabel info="Printed on invoices.">GSTIN</FieldLabel>
                  <input
                    value={form.gstin}
                    onChange={(e) => set("gstin", e.target.value)}
                    className="field"
                  />
                </label>
                <label className="block">
                  <FieldLabel>PAN</FieldLabel>
                  <input
                    value={form.pan}
                    onChange={(e) => set("pan", e.target.value)}
                    className="field"
                  />
                </label>
              </div>
            </Panel>
          ) : null}

          {section === "locations" ? (
            <LinkOutPanel
              title="Warehouses"
              description="Manage fulfillment locations and stock nodes."
              href="/warehouses"
              cta="Open warehouses"
            />
          ) : null}

          {section === "notifications" ? (
            <>
              <LinkOutPanel
                title="Providers"
                description="SES, Cognito, shipping, and outbound pause controls."
                href="/providers"
                cta="Open providers"
              />
              <LinkOutPanel
                title="Emails"
                description="Transactional templates and send history."
                href="/emails"
                cta="Open emails"
              />
            </>
          ) : null}

          {section === "privacy" ? (
            <Panel>
              <PanelHeader title="Consent" />
              <ToggleRow
                label="Cookie banner"
                info="Show a cookie consent banner on the storefront."
                checked={form.cookieBannerEnabled}
                onChange={(v) => set("cookieBannerEnabled", v)}
              />
            </Panel>
          ) : null}

          {section === "policies" ? (
            <>
              <Panel>
                <PanelHeader
                  title="Returns"
                  description="Return window is days after delivery. Ship-back is days after RMA approval."
                />
                <div className="grid gap-4 md:grid-cols-2">
                  <label className="block">
                    <FieldLabel>Return request window (days)</FieldLabel>
                    <input
                      value={form.returnWindowDays}
                      onChange={(e) => set("returnWindowDays", e.target.value)}
                      className="field"
                      inputMode="numeric"
                    />
                  </label>
                  <label className="block">
                    <FieldLabel>Ship-back after approval (days)</FieldLabel>
                    <input
                      value={form.returnShipBackDays}
                      onChange={(e) =>
                        set("returnShipBackDays", e.target.value)
                      }
                      className="field"
                      inputMode="numeric"
                    />
                  </label>
                </div>
              </Panel>
              <Panel>
                <PanelHeader
                  title="Legal entity"
                  description="Shown on invoices and the storefront Legal footer."
                />
                <div className="grid gap-4 md:grid-cols-2">
                  <label className="block md:col-span-2">
                    <FieldLabel>Legal entity name</FieldLabel>
                    <input
                      value={form.legalEntityName}
                      onChange={(e) => set("legalEntityName", e.target.value)}
                      className="field"
                    />
                  </label>
                  <label className="block md:col-span-2">
                    <FieldLabel>Registered address</FieldLabel>
                    <textarea
                      value={form.registeredAddress}
                      onChange={(e) =>
                        set("registeredAddress", e.target.value)
                      }
                      className="field field-textarea"
                      rows={2}
                    />
                  </label>
                </div>
              </Panel>
              <Panel>
                <PanelHeader
                  title="Grievance officer"
                  description="Required under Consumer Protection (E-Commerce) Rules."
                />
                <div className="grid gap-4 md:grid-cols-2">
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
            </>
          ) : null}

          {section === "navigation" ? (
            <Panel>
              <PanelHeader
                title="Storefront nav"
                description='JSON array of { "href", "label", "enabled" } entries.'
              />
              <label className="block">
                <FieldLabel>navJson</FieldLabel>
                <textarea
                  value={form.navJson}
                  onChange={(e) => set("navJson", e.target.value)}
                  className="field field-textarea font-mono text-xs"
                  rows={12}
                />
              </label>
            </Panel>
          ) : null}

          {section === "staff" ? (
            <LinkOutPanel
              title="Staff & roles"
              description="Invite and assign OWNER / ADMIN / OPS / VIEWER under Access."
              href="/access"
              cta="Open access"
            />
          ) : null}

          {!linkOnly ? (
            <div className="pt-4">
              <Button loading={busy} onClick={() => void save()}>
                Save
              </Button>
            </div>
          ) : null}
        </div>
      )}
    </RequireRole>
  );
}

