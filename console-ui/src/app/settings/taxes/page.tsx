"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { RequireRole } from "@/components/require-role";
import { SectionLoader } from "@/components/loader";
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
import { consoleApi, type ApiMarket } from "@/lib/api";
import {
  gstSplitMatrix,
  gstinFormatOk,
  sellerStateFromGstin,
} from "@/lib/india-gst";
import { ROUTES } from "@/lib/routes";
import { useStoreSettings } from "../use-store-settings";

export default function SettingsTaxesPage() {
  const toast = useToast();
  const {
    form,
    set,
    invoiceNextSeq,
    loading,
    pending,
    dirty,
    saveFields,
  } = useStoreSettings();
  const [markets, setMarkets] = useState<ApiMarket[]>([]);
  const [marketsLoading, setMarketsLoading] = useState(true);
  const [taxInclusive, setTaxInclusive] = useState(true);
  const [ratePercent, setRatePercent] = useState("5");
  const [taxBusy, setTaxBusy] = useState(false);
  const [taxBaseline, setTaxBaseline] = useState({
    taxInclusive: true,
    ratePercent: "5",
  });

  const india = useMemo(
    () =>
      markets.find((m) => m.isPrimary && m.status === "ACTIVE") ||
      markets.find((m) => m.handle === "india") ||
      markets.find((m) => m.isPrimary) ||
      null,
    [markets],
  );

  useEffect(() => {
    consoleApi
      .listMarketsAdmin()
      .then((rows) => {
        setMarkets(rows);
        const primary =
          rows.find((m) => m.isPrimary && m.status === "ACTIVE") ||
          rows.find((m) => m.handle === "india") ||
          rows.find((m) => m.isPrimary) ||
          null;
        const nextInclusive = primary?.tax?.taxInclusive ?? true;
        const nextRate = String(primary?.tax?.ratePercent ?? 5);
        setTaxInclusive(nextInclusive);
        setRatePercent(nextRate);
        setTaxBaseline({ taxInclusive: nextInclusive, ratePercent: nextRate });
      })
      .catch((e) => toast.error((e as Error).message))
      .finally(() => setMarketsLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const gstinOk = gstinFormatOk(form.gstin);
  const panOk = /^[A-Z]{5}[0-9]{4}[A-Z]$/i.test(form.pan.trim());
  const sellerState = sellerStateFromGstin(form.gstin);
  const slabPercent = Number(ratePercent) || 5;
  const gstMatrix = useMemo(
    () =>
      sellerState ? gstSplitMatrix(slabPercent, sellerState.stateName) : [],
    [slabPercent, sellerState],
  );
  const taxDirty =
    taxInclusive !== taxBaseline.taxInclusive ||
    ratePercent !== taxBaseline.ratePercent;

  async function saveIndiaTax() {
    if (!india) {
      toast.error("India market not found");
      return;
    }
    setTaxBusy(true);
    try {
      await consoleApi.updateMarket(india.id, {
        tax: {
          taxInclusive,
          ratePercent: Number(ratePercent) || 0,
          dutiesAtDelivery: false,
        },
      });
      setTaxBaseline({ taxInclusive, ratePercent });
      toast.success("India tax calculation saved");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setTaxBusy(false);
    }
  }

  if (loading || marketsLoading) {
    return (
      <RequireRole permission="settings.store">
        <SectionLoader label="Loading taxes…" />
      </RequireRole>
    );
  }

  return (
    <RequireRole permission="settings.store">
      <PageHeader
        eyebrow="Settings"
        title="Taxes"
        description="GST registration, India price-inclusive tax, and per-market duty flags. Not a GSTR filer."
        actions={
          <Link href={ROUTES.financeTax}>
            <Button size="sm" variant="secondary">
              GST register
            </Button>
          </Link>
        }
      />

      <div className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile
          label="GSTIN"
          value={gstinOk ? "Valid" : form.gstin.trim() ? "Check" : "Unset"}
          tone={gstinOk ? "success" : "warning"}
          hint={form.gstin.trim() || "15-character registration"}
        />
        <StatTile
          label="PAN"
          value={panOk ? "Valid" : form.pan.trim() ? "Check" : "Unset"}
          tone={panOk ? "success" : "warning"}
        />
        <StatTile
          label="Home state"
          value={sellerState?.stateCode || "—"}
          hint={sellerState?.stateName || "From GSTIN prefix"}
        />
        <StatTile
          label="Next invoice"
          value={invoiceNextSeq != null ? String(invoiceNextSeq) : "—"}
        />
      </div>

      <DataPanel
        className="mt-4"
        title="Markets"
        description="India collects GST. Other markets use their own tax flags."
      >
        {markets.length === 0 ? (
          <div className="p-4">
            <EmptyState
              title="No markets"
              action={
                <Link href={ROUTES.markets}>
                  <Button size="sm">Open Markets</Button>
                </Link>
              }
            />
          </div>
        ) : (
          <table className="console-table">
            <thead>
              <tr>
                <th>Market</th>
                <th>Status</th>
                <th>Tax</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {markets.map((m) => (
                <tr key={m.id}>
                  <td>
                    <p className="font-medium text-ink">{m.name}</p>
                    <p className="text-xs text-muted">{m.handle}</p>
                  </td>
                  <td>
                    <SoftBadge tone={m.status === "ACTIVE" ? "olive" : undefined}>
                      {m.isPrimary ? "Primary · " : ""}
                      {m.status === "ACTIVE" ? "Active" : "Inactive"}
                    </SoftBadge>
                  </td>
                  <td className="text-sm text-muted">
                    {m.isPrimary
                      ? gstinOk
                        ? "GST collecting"
                        : "GST not set up"
                      : m.tax?.dutiesAtDelivery
                        ? "Duties at delivery"
                        : m.tax?.taxInclusive
                          ? `Inclusive · ${m.tax.ratePercent}%`
                          : `Exclusive · ${m.tax?.ratePercent ?? 0}%`}
                  </td>
                  <td className="text-right">
                    <Link href={`/markets/${m.id}?tab=taxes`}>
                      <Button size="sm" variant="ghost">
                        Manage
                      </Button>
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </DataPanel>

      <div className="mt-4 grid min-w-0 gap-4 lg:grid-cols-2">
        <Panel>
          <PanelHeader
            title="Tax registration"
            description="Printed on every tax invoice."
            actions={
              <Button
                size="sm"
                loading={pending === "registration"}
                disabled={
                  !dirty([
                    "gstin",
                    "pan",
                    "legalEntityName",
                    "registeredAddress",
                  ])
                }
                onClick={() =>
                  void saveFields(
                    ["gstin", "pan", "legalEntityName", "registeredAddress"],
                    "registration",
                    "Registration saved",
                  )
                }
              >
                Save
              </Button>
            }
          />
          <div className="grid gap-3">
            <label className="block">
              <FieldLabel>GSTIN</FieldLabel>
              <input
                className="field mt-1 font-mono uppercase"
                value={form.gstin}
                maxLength={15}
                placeholder="32AAAAA0000A1Z5"
                onChange={(e) => set("gstin", e.target.value.toUpperCase())}
              />
              {form.gstin.trim() && !gstinOk ? (
                <p className="mt-1 text-[11px] text-[var(--accent)]">
                  Expected format: 22AAAAA0000A1Z5
                </p>
              ) : null}
            </label>
            <label className="block">
              <FieldLabel>PAN</FieldLabel>
              <input
                className="field mt-1 font-mono uppercase"
                value={form.pan}
                maxLength={10}
                placeholder="AAAAA0000A"
                onChange={(e) => set("pan", e.target.value.toUpperCase())}
              />
            </label>
            <label className="block">
              <FieldLabel>Legal entity</FieldLabel>
              <input
                className="field mt-1"
                value={form.legalEntityName}
                onChange={(e) => set("legalEntityName", e.target.value)}
              />
            </label>
            <label className="block">
              <FieldLabel>Registered address</FieldLabel>
              <textarea
                className="field field-textarea mt-1"
                rows={2}
                value={form.registeredAddress}
                onChange={(e) => set("registeredAddress", e.target.value)}
              />
            </label>
          </div>
        </Panel>

        <Panel>
          <PanelHeader
            title="India calculation"
            description="Storefront prices include GST. Invoice split follows GSTIN home state."
            actions={
              <Button
                size="sm"
                loading={taxBusy}
                disabled={!india || !taxDirty}
                onClick={() => void saveIndiaTax()}
              >
                Save
              </Button>
            }
          />
          <label className="flex cursor-pointer items-start justify-between gap-4 rounded-[8px] border border-line px-3 py-3">
            <div>
              <p className="text-sm font-medium text-ink">Prices include tax</p>
              <p className="mt-0.5 text-xs text-muted">
                India bag shows GST-inclusive INR.
              </p>
            </div>
            <input
              type="checkbox"
              className="mt-1 h-4 w-4 accent-[var(--accent)]"
              checked={taxInclusive}
              onChange={(e) => setTaxInclusive(e.target.checked)}
            />
          </label>
          <label className="mt-3 block">
            <FieldLabel info="Used when a product has no GST %.">
              Catalog fallback GST (%)
            </FieldLabel>
            <input
              className="field mt-1 max-w-[8rem]"
              type="number"
              min={0}
              max={40}
              step={0.1}
              value={ratePercent}
              onChange={(e) => setRatePercent(e.target.value)}
            />
          </label>
          {gstMatrix.length > 0 ? (
            <div className="mt-3 overflow-x-auto">
              <table className="console-table text-xs">
                <thead>
                  <tr>
                    <th>Tax</th>
                    <th className="!text-right">Rate</th>
                    <th>When</th>
                  </tr>
                </thead>
                <tbody>
                  {gstMatrix.map((row) => (
                    <tr key={row.taxType}>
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
            <p className="mt-3 text-xs text-muted">
              Enter a valid GSTIN to preview CGST / SGST / IGST split.
            </p>
          )}
          <Link href={ROUTES.catalog} className="mt-3 inline-block">
            <Button size="sm" variant="ghost">
              Product HSN overrides
            </Button>
          </Link>
        </Panel>
      </div>
    </RequireRole>
  );
}
