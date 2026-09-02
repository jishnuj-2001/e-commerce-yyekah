"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ConnectionCard } from "@/components/ui/connection-card";
import { FormField, FormSection } from "@/components/ui/form-section";
import {
  Button,
  Panel,
  PanelHeader,
  SoftBadge,
} from "@/components/ui-kit";
import { useToast } from "@/components/toast";
import { consoleApi, type ApiMarket } from "@/lib/api";
import {
  gstSplitMatrix,
  gstinFormatOk,
  sellerStateFromGstin,
} from "@/lib/india-gst";
import { ROUTES } from "@/lib/routes";
import { SettingsSaveBar } from "@/components/ui/settings-save-bar";
import { SettingsSectionSkeleton } from "@/components/ui/settings-section-skeleton";

/**
 * Shopify Admin → Settings → Taxes and duties
 * @see https://help.shopify.com/en/manual/taxes/india-gst
 */
export function TaxesSettingsPanel({
  gstin,
  pan,
  legalEntityName,
  registeredAddress,
  invoiceNextSeq,
  onChange,
  onSaveStore,
  busy,
}: {
  gstin: string;
  pan: string;
  legalEntityName: string;
  registeredAddress: string;
  invoiceNextSeq?: number;
  onChange: (
    key: "gstin" | "pan" | "legalEntityName" | "registeredAddress",
    value: string,
  ) => void;
  onSaveStore: () => Promise<void> | void;
  busy: boolean;
}) {
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [india, setIndia] = useState<ApiMarket | null>(null);
  const [markets, setMarkets] = useState<ApiMarket[]>([]);
  const [taxInclusive, setTaxInclusive] = useState(true);
  const [ratePercent, setRatePercent] = useState("5");
  const [marketBusy, setMarketBusy] = useState(false);
  const [snapshot, setSnapshot] = useState<{
    gstin: string;
    pan: string;
    legalEntityName: string;
    registeredAddress: string;
    taxInclusive: boolean;
    ratePercent: string;
  } | null>(null);

  async function loadMarkets() {
    setLoading(true);
    try {
      const rows = await consoleApi.listMarketsAdmin();
      setMarkets(rows);
      const primary =
        rows.find((m) => m.isPrimary && m.status === "ACTIVE") ||
        rows.find((m) => m.handle === "india") ||
        rows.find((m) => m.isPrimary) ||
        null;
      setIndia(primary);
      const nextTaxInclusive = primary?.tax?.taxInclusive ?? true;
      const nextRatePercent = String(primary?.tax?.ratePercent ?? 5);
      setTaxInclusive(nextTaxInclusive);
      setRatePercent(nextRatePercent);
      setSnapshot({
        gstin,
        pan,
        legalEntityName,
        registeredAddress,
        taxInclusive: nextTaxInclusive,
        ratePercent: nextRatePercent,
      });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadMarkets();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const gstinOk = gstinFormatOk(gstin);
  const panOk = /^[A-Z]{5}[0-9]{4}[A-Z]$/i.test(pan.trim());
  const sellerState = sellerStateFromGstin(gstin);
  const slabPercent = Number(ratePercent) || 5;
  const gstMatrix = useMemo(
    () =>
      sellerState
        ? gstSplitMatrix(slabPercent, sellerState.stateName)
        : [],
    [slabPercent, sellerState],
  );

  const dirty = snapshot
    ? gstin !== snapshot.gstin ||
      pan !== snapshot.pan ||
      legalEntityName !== snapshot.legalEntityName ||
      registeredAddress !== snapshot.registeredAddress ||
      taxInclusive !== snapshot.taxInclusive ||
      ratePercent !== snapshot.ratePercent
    : false;

  async function saveAll() {
    setMarketBusy(true);
    try {
      await onSaveStore();
      if (india) {
        await consoleApi.updateMarket(india.id, {
          tax: {
            taxInclusive,
            ratePercent: Number(ratePercent) || 0,
            dutiesAtDelivery: false,
          },
        });
      }
      setSnapshot({
        gstin,
        pan,
        legalEntityName,
        registeredAddress,
        taxInclusive,
        ratePercent,
      });
      toast.success("Taxes and duties saved");
      await loadMarkets();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setMarketBusy(false);
    }
  }

  if (loading) return <SettingsSectionSkeleton variant="table" rows={5} />;

  const intlMarkets = markets.filter((m) => !m.isPrimary);
  const intlWithDuties = intlMarkets.filter((m) => m.tax?.dutiesAtDelivery);

  return (
    <div className="space-y-4">
      <Panel className="border-dashed">
        <PanelHeader title="Compliance readiness" />
        <p className="text-sm text-muted">
          Full launch checklist lives under{" "}
          <Link
            href={ROUTES.settingsGeneral}
            className="text-[var(--accent)] hover:underline"
          >
            Settings → General
          </Link>
          .
        </p>
      </Panel>
      <Panel>
        <PanelHeader
          title="Collect tax in"
          description="Same as Shopify Tax regions — India uses GST; other markets use market tax flags for storefront copy and export lanes."
        />
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[8px] border border-line bg-surface-solid px-3 py-3">
            <div>
              <p className="text-sm font-medium text-ink">
                India{" "}
                {india ? (
                  <SoftBadge tone="olive">Primary · GST</SoftBadge>
                ) : null}
              </p>
              <p className="mt-0.5 text-xs text-muted">
                {sellerState
                  ? `Registered in ${sellerState.stateName} (${sellerState.stateCode}) · CGST+SGST in-state · IGST elsewhere`
                  : "Add GSTIN to derive your home state for CGST/SGST vs IGST"}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <SoftBadge tone={gstinOk ? "olive" : gstin.trim() ? "terracotta" : undefined}>
                {gstinOk ? "Collecting" : gstin.trim() ? "Check GSTIN" : "Not set up"}
              </SoftBadge>
              {india ? (
                <Link href={`/markets/${india.id}?tab=taxes`}>
                  <Button size="sm" variant="ghost">
                    Manage
                  </Button>
                </Link>
              ) : null}
            </div>
          </div>
          {intlMarkets.map((m) => (
            <div
              key={m.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-[8px] border border-line px-3 py-2.5"
            >
              <div>
                <p className="text-sm font-medium text-ink">{m.name}</p>
                <p className="text-xs text-muted">
                  {m.tax?.dutiesAtDelivery
                    ? "Duties and import taxes at delivery (DDU)"
                    : m.tax?.taxInclusive
                      ? `Prices include tax · ${m.tax.ratePercent}% reference`
                      : `Tax exclusive · ${m.tax?.ratePercent ?? 0}% reference`}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <SoftBadge tone={m.status === "ACTIVE" ? "olive" : undefined}>
                  {m.status === "ACTIVE" ? "Active" : "Inactive"}
                </SoftBadge>
                <Link href={`/markets/${m.id}?tab=taxes`}>
                  <Button size="sm" variant="ghost">
                    Manage
                  </Button>
                </Link>
              </div>
            </div>
          ))}
        </div>
      </Panel>

      <ConnectionCard
        name="Tax registration · India"
        description="Shopify Tax registrations — GSTIN on every tax invoice and Finance export."
        status={gstinOk ? "connected" : gstin.trim() ? "test" : "error"}
        statusLabel={
          gstinOk ? "Valid format" : gstin.trim() ? "Check format" : "Missing"
        }
        details={[
          { label: "GSTIN", value: gstin.trim() || "—" },
          { label: "PAN", value: pan.trim() || "—" },
          {
            label: "Home state",
            value: sellerState
              ? `${sellerState.stateName} (${sellerState.stateCode})`
              : "From GSTIN prefix",
          },
          { label: "Legal entity", value: legalEntityName.trim() || "—" },
        ]}
      />

      <Panel>
        <FormSection
          title="Tax registrations"
          description="Legal seller details — printed on invoices. Home state must match GSTIN digits 1–2."
        >
          <div className="grid gap-4 md:grid-cols-2">
            <FormField label="GSTIN" hint="15-character registration number.">
              <input
                className="field font-mono uppercase"
                value={gstin}
                onChange={(e) => onChange("gstin", e.target.value.toUpperCase())}
                placeholder="32AAAAA0000A1Z5"
                maxLength={15}
              />
              {gstin.trim() && !gstinOk ? (
                <p className="mt-1 text-[11px] text-[var(--accent)]">
                  Expected format: 22AAAAA0000A1Z5
                </p>
              ) : null}
            </FormField>
            <FormField label="PAN" hint="Linked to GST registration.">
              <input
                className="field font-mono uppercase"
                value={pan}
                onChange={(e) => onChange("pan", e.target.value.toUpperCase())}
                placeholder="AAAAA0000A"
                maxLength={10}
              />
              {pan.trim() && !panOk ? (
                <p className="mt-1 text-[11px] text-[var(--accent)]">
                  Expected format: AAAAA0000A
                </p>
              ) : null}
            </FormField>
            <FormField label="Legal entity name" hint="Seller on tax invoice.">
              <input
                className="field"
                value={legalEntityName}
                onChange={(e) => onChange("legalEntityName", e.target.value)}
              />
            </FormField>
            <FormField
              label="Registered address"
              hint="Principal place of business."
            >
              <textarea
                className="field field-textarea"
                rows={2}
                value={registeredAddress}
                onChange={(e) => onChange("registeredAddress", e.target.value)}
              />
            </FormField>
          </div>
        </FormSection>
      </Panel>

      <Panel>
        <FormSection
          title="Tax calculation"
          description="Shopify Settings → Taxes → Include tax in prices. YYEKAH applies GST at invoice time from catalog HSN rates."
        >
          <label className="flex cursor-pointer items-start justify-between gap-4 rounded-[8px] border border-line px-3 py-3">
            <div>
              <p className="text-sm font-medium text-ink">
                All prices include tax
              </p>
              <p className="mt-0.5 text-xs text-muted">
                India storefront and bag show GST-inclusive INR (MRP-style). Turn
                off only if you display pre-tax prices.
              </p>
            </div>
            <input
              type="checkbox"
              className="mt-1 h-4 w-4 accent-[var(--accent)]"
              checked={taxInclusive}
              onChange={(e) => setTaxInclusive(e.target.checked)}
            />
          </label>

          <div className="mt-4 rounded-[8px] border border-line bg-surface-solid p-3">
            <p className="text-sm font-medium text-ink">
              India · CGST, SGST &amp; IGST
            </p>
            <p className="mt-1 text-xs text-muted">
              Shopify configures these as Country tax + home state + other states.
              YYEKAH derives the split automatically from your GSTIN home state
              vs the customer ship-to state on each order — no per-state rate
              table to maintain.
            </p>
            {gstMatrix.length > 0 ? (
              <div className="mt-3 overflow-x-auto">
                <table className="console-table text-xs">
                  <thead>
                    <tr>
                      <th>Shopify setting</th>
                      <th>Tax</th>
                      <th className="text-right">Rate</th>
                      <th>When applied</th>
                    </tr>
                  </thead>
                  <tbody>
                    {gstMatrix.map((row) => (
                      <tr key={row.taxType}>
                        <td className="text-muted">{row.shopifyLabel}</td>
                        <td className="font-medium">{row.taxType}</td>
                        <td className="text-right tabular-nums">
                          {row.ratePercent}%
                        </td>
                        <td className="text-muted">{row.behavior}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="mt-2 text-xs text-muted">
                Enter a valid GSTIN above to preview the split for your default
                slab.
              </p>
            )}
            <p className="mt-2 text-[11px] text-muted">
              Example at {slabPercent}%: intra-state order → CGST {slabPercent / 2}%
              + SGST {slabPercent / 2}%; inter-state → IGST {slabPercent}%.
              Actual invoice uses each product&apos;s HSN rate (5%, 12%, etc.).
            </p>
          </div>

          <div className="mt-4">
            <FormField
              label="Catalog fallback GST (%)"
              hint="Used on invoices when a product has no GST % set. Per-product overrides in Catalog take priority (Shopify tax overrides)."
            >
              <input
                className="field max-w-[8rem]"
                type="number"
                min={0}
                max={40}
                step={0.1}
                value={ratePercent}
                onChange={(e) => setRatePercent(e.target.value)}
              />
            </FormField>
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            <Link href={ROUTES.catalog}>
              <Button size="sm" variant="secondary">
                Product tax overrides (HSN + GST %)
              </Button>
            </Link>
            <Link href={ROUTES.finance}>
              <Button size="sm" variant="ghost">
                Tax reports
              </Button>
            </Link>
          </div>
          <p className="mt-2 text-xs text-muted">
            Delivery charges use 18% GST on invoices (freight SAC). Finance → GST
            exports invoice register, credit notes, and HSN summaries for your CA
            — this console does not file GSTR.
          </p>
        </FormSection>
      </Panel>

      <Panel>
        <FormSection
          title="Duties and import taxes"
          description="Shopify international markets — customer may pay import VAT/duties on delivery."
        >
          {intlWithDuties.length === 0 ? (
            <p className="text-sm text-muted">
              No markets mark duties at delivery. Enable per market under{" "}
              <Link
                href={ROUTES.markets}
                className="text-[var(--accent)] underline-offset-2 hover:underline"
              >
                Markets → Taxes
              </Link>
              .
            </p>
          ) : (
            <ul className="space-y-1 text-sm text-ink-soft">
              {intlWithDuties.map((m) => (
                <li key={m.id}>
                  <SoftBadge>{m.name}</SoftBadge> — import duties / taxes may
                  apply at delivery
                </li>
              ))}
            </ul>
          )}
        </FormSection>
      </Panel>

      <Panel>
        <FormSection
          title="Export supplies"
          description="Goods shipped outside India — zero-rated with LUT or IGST refund path."
        >
          <ul className="space-y-2 text-sm text-ink-soft">
            <li>
              <span className="font-medium text-ink">IEC</span> — required for
              goods export; held with your CA and carrier, not on this page.
            </li>
            <li>
              <span className="font-medium text-ink">LUT / bond</span> — export
              invoices at 0% IGST when LUT is active; otherwise pay IGST and
              claim refund.
            </li>
            <li>
              <span className="font-medium text-ink">Export invoices</span> —
              coming with international fulfillment; domestic GST logic does not
              apply to export orders.
            </li>
          </ul>
        </FormSection>
      </Panel>

      <Panel>
        <FormSection
          title="Invoice numbering"
          description="Next sequence for tax invoices — backend-managed."
        >
          <p className="text-sm text-ink">
            Next invoice sequence:{" "}
            <strong>{invoiceNextSeq != null ? invoiceNextSeq : "—"}</strong>
          </p>
        </FormSection>
      </Panel>

      <SettingsSaveBar
        dirty={dirty}
        busy={busy || marketBusy}
        onSave={() => void saveAll()}
        hint="Saves GSTIN/PAN/entity and India tax calculation settings."
      />
    </div>
  );
}
