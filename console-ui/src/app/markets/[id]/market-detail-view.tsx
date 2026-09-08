"use client";

import Link from "next/link";
import { useParams, usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { RequireRole } from "@/components/require-role";
import {
  Button,
  EmptyState,
  FieldLabel,
  PageHeader,
  Panel,
  PanelHeader,
  SoftBadge,
  TableSkeleton,
  Tabs,
} from "@/components/ui-kit";
import { ListSelect } from "@/components/list-controls";
import { useToast } from "@/components/toast";
import { consoleApi, type ApiMarket } from "@/lib/api";
import {
  MarketCountryPicker,
  MarketDialPreview,
} from "@/components/market-country-picker";
import { ROUTES } from "@/lib/routes";

type Tab = "overview" | "pricing" | "taxes" | "delivery" | "returns";

const DEFAULT_FREE_RETURN_REASONS = [
  "DEFECT",
  "WRONG_ITEM",
  "SIZE_FIT",
] as const;

const FREE_RETURN_REASON_OPTIONS = [
  { value: "DEFECT", label: "Defect" },
  { value: "WRONG_ITEM", label: "Wrong item" },
  { value: "SIZE_FIT", label: "Size / fit" },
] as const;

const CANCEL_UNTIL_OPTIONS = [
  { value: "PAID", label: "Paid" },
  { value: "CONFIRMED", label: "Confirmed" },
  { value: "PACKED", label: "Packed" },
] as const;

const CANCEL_REFUND_MODE_OPTIONS = [
  { value: "FINANCE_APPROVAL", label: "Finance approval (recommended)" },
  { value: "AUTO_UNDER_LIMIT", label: "Auto-refund under a limit" },
] as const;

const REVERSE_MODE_OPTIONS = [
  { value: "RVP", label: "RVP (reverse pickup)" },
  { value: "SELF_SHIP", label: "Self-ship" },
  { value: "DISABLED", label: "Disabled" },
] as const;

function parseFreeReasons(raw: unknown): string[] {
  const allowed = new Set<string>(
    FREE_RETURN_REASON_OPTIONS.map((o) => o.value),
  );
  if (Array.isArray(raw)) {
    const filtered = raw.filter(
      (r): r is string => typeof r === "string" && allowed.has(r),
    );
    if (filtered.length) return filtered;
  }
  return [...DEFAULT_FREE_RETURN_REASONS];
}

function isIndiaMarketRow(market: ApiMarket): boolean {
  return (
    market.countryCodes.some((c) => c.toUpperCase() === "IN") ||
    market.handle.trim().toLowerCase() === "india"
  );
}

function previewMinorUnits(amount: string, currencyCode: string): string | null {
  const minor = Number(amount);
  if (!Number.isFinite(minor) || minor < 0) return null;
  const major = minor / 100;
  try {
    return new Intl.NumberFormat("en", {
      style: "currency",
      currency: currencyCode,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(major);
  } catch {
    return `${major}`;
  }
}

export default function MarketDetailView() {
  const params = useParams();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const idFromPath = pathname.split("/").filter(Boolean).pop() || "";
  const id =
    idFromPath && idFromPath !== "_"
      ? idFromPath
      : String(params.id || "").replace(/^_$/, "");
  const toast = useToast();
  const [market, setMarket] = useState<ApiMarket | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<Tab>("overview");
  const [busy, setBusy] = useState<string | null>(null);
  const [pricing, setPricing] = useState({
    strategy: "AUTOMATIC",
    fixedRate: "",
    priceAdjustmentPercent: "0",
    roundingRule: "PSYCHOLOGICAL_99",
  });
  const [tax, setTax] = useState({
    taxInclusive: true,
    ratePercent: "0",
    dutiesAtDelivery: false,
  });
  const [delivery, setDelivery] = useState({
    freeShippingMinMinor: "",
    flatShippingMinor: "9900",
    freeShippingEnabled: true,
  });
  const [commerce, setCommerce] = useState({
    returnsEnabled: true,
    returnWindowDays: "1",
    returnShipBackDays: "7",
    reverseMode: "RVP",
    reversePickupFeeRupees: "0",
    freeReturnReasons: [...DEFAULT_FREE_RETURN_REASONS] as string[],
    refundOriginalShippingOnFullReturn: true,
    refundDuties: false,
    rvpQcEnabled: true,
    exchangePreferred: true,
    restockingFeeRupees: "0",
    serialReturnerWindowDays: "",
    serialReturnerFeeBumpRupees: "0",
    cancelUntilStatus: "CONFIRMED",
    cancelRefundMode: "FINANCE_APPROVAL",
    autoRefundMaxRupees: "",
  });
  const [countryCodes, setCountryCodes] = useState<string[]>([]);
  const [savedCountryCodes, setSavedCountryCodes] = useState<string[]>([]);

  useEffect(() => {
    const t = searchParams.get("view") || searchParams.get("tab");
    if (
      t === "taxes" ||
      t === "delivery" ||
      t === "pricing" ||
      t === "overview" ||
      t === "returns"
    ) {
      setTab(t);
    }
  }, [searchParams]);

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    consoleApi
      .getMarketAdmin(id)
      .then((m) => {
        setMarket(m);
        setCountryCodes(m.countryCodes);
        setSavedCountryCodes(m.countryCodes);
        if (m.pricing) {
          setPricing({
            strategy: m.pricing.strategy,
            fixedRate: m.pricing.fixedRate != null ? String(m.pricing.fixedRate) : "",
            priceAdjustmentPercent: String(m.pricing.priceAdjustmentPercent ?? 0),
            roundingRule: m.pricing.roundingRule ?? "PSYCHOLOGICAL_99",
          });
        }
        if (m.tax) {
          setTax({
            taxInclusive: m.tax.taxInclusive,
            ratePercent: String(m.tax.ratePercent ?? 0),
            dutiesAtDelivery: m.tax.dutiesAtDelivery,
          });
        }
        if (m.delivery) {
          setDelivery({
            freeShippingEnabled: m.delivery.freeShippingMinMinor != null,
            freeShippingMinMinor:
              m.delivery.freeShippingMinMinor != null
                ? String(m.delivery.freeShippingMinMinor)
                : "",
            flatShippingMinor: String(m.delivery.flatShippingMinor ?? 9900),
          });
        }
        const cp = m.commercePolicy;
        if (cp) {
          const india = isIndiaMarketRow(m);
          const reasons = parseFreeReasons(
            cp.freeReturnReasons ?? cp.freeReturnReasonsJson,
          );
          let reverseMode = cp.reverseMode ?? (india ? "RVP" : "SELF_SHIP");
          if (!india && reverseMode === "RVP") reverseMode = "SELF_SHIP";
          setCommerce({
            returnsEnabled: cp.returnsEnabled ?? true,
            returnWindowDays: String(cp.returnWindowDays ?? 1),
            returnShipBackDays: String(cp.returnShipBackDays ?? 7),
            reverseMode,
            reversePickupFeeRupees: String(
              ((cp.reversePickupFeeMinor ?? 0) / 100).toFixed(
                (cp.reversePickupFeeMinor ?? 0) % 100 === 0 ? 0 : 2,
              ),
            ),
            freeReturnReasons: reasons.length
              ? reasons
              : [...DEFAULT_FREE_RETURN_REASONS],
            refundOriginalShippingOnFullReturn:
              cp.refundOriginalShippingOnFullReturn ?? true,
            refundDuties: cp.refundDuties ?? false,
            rvpQcEnabled: cp.rvpQcEnabled ?? india,
            exchangePreferred: cp.exchangePreferred ?? true,
            restockingFeeRupees: String(
              ((cp.restockingFeeMinor ?? 0) / 100).toFixed(
                (cp.restockingFeeMinor ?? 0) % 100 === 0 ? 0 : 2,
              ),
            ),
            serialReturnerWindowDays:
              cp.serialReturnerWindowDays != null
                ? String(cp.serialReturnerWindowDays)
                : "",
            serialReturnerFeeBumpRupees: String(
              ((cp.serialReturnerFeeBumpMinor ?? 0) / 100).toFixed(
                (cp.serialReturnerFeeBumpMinor ?? 0) % 100 === 0 ? 0 : 2,
              ),
            ),
            cancelUntilStatus: cp.cancelUntilStatus ?? "CONFIRMED",
            cancelRefundMode: cp.cancelRefundMode ?? "FINANCE_APPROVAL",
            autoRefundMaxRupees:
              cp.autoRefundMaxMinor != null
                ? String(
                    (cp.autoRefundMaxMinor / 100).toFixed(
                      cp.autoRefundMaxMinor % 100 === 0 ? 0 : 2,
                    ),
                  )
                : "",
          });
        }
      })
      .catch((e) => toast.error((e as Error).message))
      .finally(() => setLoading(false));
  }, [id, toast]);

  async function savePricing() {
    if (!market) return;
    setBusy("pricing");
    try {
      await consoleApi.updateMarket(market.id, {
        pricing: {
          strategy: pricing.strategy,
          fixedRate: pricing.fixedRate ? Number(pricing.fixedRate) : null,
          priceAdjustmentPercent: Number(pricing.priceAdjustmentPercent) || 0,
          roundingRule: pricing.roundingRule,
        },
      });
      toast.success("Pricing saved");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function saveTax() {
    if (!market) return;
    setBusy("tax");
    try {
      await consoleApi.updateMarket(market.id, {
        tax: {
          taxInclusive: tax.taxInclusive,
          ratePercent: Number(tax.ratePercent) || 0,
          dutiesAtDelivery: tax.dutiesAtDelivery,
        },
      });
      toast.success("Tax settings saved");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function saveDelivery() {
    if (!market) return;
    setBusy("delivery");
    try {
      const india = isIndiaMarketRow(market);
      await consoleApi.updateMarket(market.id, {
        delivery: {
          freeShippingMinMinor:
            india && delivery.freeShippingEnabled
              ? Number(delivery.freeShippingMinMinor) || 0
              : null,
          flatShippingMinor: Number(delivery.flatShippingMinor) || 0,
        },
      });
      toast.success("Delivery offers saved");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function saveCommercePolicy() {
    if (!market) return;
    const feeRupees = Number(commerce.reversePickupFeeRupees);
    const restockRupees = Number(commerce.restockingFeeRupees);
    const serialBumpRupees = Number(commerce.serialReturnerFeeBumpRupees);
    const serialWindowRaw = commerce.serialReturnerWindowDays.trim();
    const serialWindowDays = serialWindowRaw
      ? Number(serialWindowRaw)
      : null;
    if (!Number.isFinite(feeRupees) || feeRupees < 0) {
      toast.error("Reverse pickup fee must be zero or more");
      return;
    }
    if (!Number.isFinite(restockRupees) || restockRupees < 0) {
      toast.error("Restocking fee must be zero or more");
      return;
    }
    if (!Number.isFinite(serialBumpRupees) || serialBumpRupees < 0) {
      toast.error("Serial returner fee bump must be zero or more");
      return;
    }
    if (
      serialWindowDays != null &&
      (!Number.isFinite(serialWindowDays) || serialWindowDays < 1)
    ) {
      toast.error("Serial returner window must be at least 1 day");
      return;
    }
    const autoMaxRaw = commerce.autoRefundMaxRupees.trim();
    const autoMaxRupees = autoMaxRaw ? Number(autoMaxRaw) : null;
    if (
      commerce.cancelRefundMode === "AUTO_UNDER_LIMIT" &&
      (autoMaxRupees == null ||
        !Number.isFinite(autoMaxRupees) ||
        autoMaxRupees <= 0)
    ) {
      toast.error("Set an auto-refund limit greater than zero, or use Finance approval");
      return;
    }
    if (autoMaxRupees != null && (!Number.isFinite(autoMaxRupees) || autoMaxRupees < 0)) {
      toast.error("Auto-refund limit must be zero or more");
      return;
    }
    const windowDays = Number(commerce.returnWindowDays);
    const shipBackDays = Number(commerce.returnShipBackDays);
    if (!Number.isFinite(windowDays) || windowDays < 1) {
      toast.error("Return window must be at least 1 day");
      return;
    }
    if (!Number.isFinite(shipBackDays) || shipBackDays < 1) {
      toast.error("Ship-back days must be at least 1");
      return;
    }
    setBusy("commerce");
    try {
      const updated = await consoleApi.updateMarket(market.id, {
        commercePolicy: {
          returnsEnabled: commerce.returnsEnabled,
          returnWindowDays: windowDays,
          returnShipBackDays: shipBackDays,
          reverseMode: commerce.reverseMode,
          reversePickupFeeMinor: Math.round(feeRupees * 100),
          freeReturnReasons: commerce.freeReturnReasons.length
            ? commerce.freeReturnReasons
            : [...DEFAULT_FREE_RETURN_REASONS],
          refundOriginalShippingOnFullReturn:
            commerce.refundOriginalShippingOnFullReturn,
          refundDuties: commerce.refundDuties,
          rvpQcEnabled: commerce.rvpQcEnabled,
          exchangePreferred: commerce.exchangePreferred,
          restockingFeeMinor: Math.round(restockRupees * 100),
          serialReturnerWindowDays: serialWindowDays,
          serialReturnerFeeBumpMinor: Math.round(serialBumpRupees * 100),
          cancelUntilStatus: commerce.cancelUntilStatus,
          cancelRefundMode: commerce.cancelRefundMode,
          autoRefundMaxMinor:
            commerce.cancelRefundMode === "AUTO_UNDER_LIMIT" &&
            autoMaxRupees != null
              ? Math.round(autoMaxRupees * 100)
              : null,
        },
      });
      setMarket(updated);
      toast.success("Returns & cancel policy saved");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function saveCountryCodes() {
    if (!market) return;
    if (!countryCodes.length) {
      toast.error("Select at least one country.");
      return;
    }
    setBusy("countries");
    try {
      const updated = await consoleApi.updateMarket(market.id, {
        countryCodes,
      });
      setMarket(updated);
      setCountryCodes(updated.countryCodes);
      setSavedCountryCodes(updated.countryCodes);
      toast.success("Delivery countries updated");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const countriesDirty =
    countryCodes.join(",") !== savedCountryCodes.join(",");

  if (loading) return <TableSkeleton rows={6} />;
  if (!market) {
    return (
      <EmptyState
        title="Market not found"
        description="It may have been removed, or the link is out of date."
        action={
          <Link href="/markets">
            <Button size="sm" variant="secondary">
              All markets
            </Button>
          </Link>
        }
      />
    );
  }

  return (
    <RequireRole permission="settings.store">
      <PageHeader
        eyebrow="Settings"
        title={market.name}
        description={`${market.currencyCode} · ${market.countryCodes.join(", ")}`}
        actions={
          <Link href="/markets">
            <Button variant="secondary" size="sm">
              All markets
            </Button>
          </Link>
        }
      />
        <Panel flush className="overflow-hidden">
          <Tabs
            className="px-2 sm:px-3"
            value={tab}
            onChange={(v) => setTab(v as Tab)}
            options={[
              { value: "overview", label: "Overview" },
              { value: "pricing", label: "Pricing" },
              { value: "taxes", label: "Taxes" },
              { value: "delivery", label: "Delivery offers" },
              { value: "returns", label: "Returns & cancel" },
            ]}
          />
          <div className="space-y-3 p-3 sm:p-4">

        {tab === "overview" ? (
          <>
          {!isIndiaMarketRow(market) && market.status === "INACTIVE" ? (
            <Panel className="mb-3 border-dashed">
              <PanelHeader title="Pre-activation checklist" />
              <ul className="list-inside list-disc text-xs text-muted">
                <li>Add shipping profile under Settings → Shipping</li>
                <li>Review tax / duties on Taxes tab</li>
                <li>Confirm IEC/LUT with CA before activating</li>
                <li>
                  Phone codes: <MarketDialPreview countryCodes={market.countryCodes} />
                </li>
              </ul>
            </Panel>
          ) : null}
          <Panel>
            <PanelHeader title="Overview" />
            <dl className="grid gap-3 sm:grid-cols-2">
              <div>
                <dt className="text-[11px] font-medium text-muted">Handle</dt>
                <dd className="mt-0.5 font-mono text-sm text-ink">{market.handle}</dd>
              </div>
              <div>
                <dt className="text-[11px] font-medium text-muted">Status</dt>
                <dd className="mt-0.5">
                  <SoftBadge tone={market.status === "ACTIVE" ? "olive" : undefined}>
                    {market.status}
                  </SoftBadge>
                </dd>
              </div>
            </dl>
            <div className="mt-4">
              <MarketCountryPicker
                selected={countryCodes}
                onChange={setCountryCodes}
              />
              {countriesDirty ? (
                <p className="mt-2 text-xs text-[var(--terracotta,#b45309)]">
                  Unsaved country changes
                </p>
              ) : null}
              <Button
                size="sm"
                className="mt-3"
                loading={busy === "countries"}
                disabled={!countriesDirty}
                onClick={() => void saveCountryCodes()}
              >
                Save countries
              </Button>
            </div>
            <p className="mt-4 text-[13px] text-muted">
              {isIndiaMarketRow(market)
                ? "India uses carrier quotes at checkout. Free delivery threshold and flat fallback apply when a quote is unavailable."
                : "International checkout uses zone flat rates from shipping profiles below. Rates are not shown in the storefront announcement — only at checkout."}
            </p>
            {(market.shippingProfiles?.length ?? 0) > 0 ? (
              <div className="mt-4 space-y-2">
                <p className="text-[11px] font-medium uppercase tracking-wide text-muted">
                  Shipping profiles
                </p>
                {market.shippingProfiles!.map((p) => (
                  <div key={p.id} className="rounded border border-line px-3 py-2 text-sm">
                    <p className="font-medium text-ink">{p.name}</p>
                    <p className="text-muted">
                      {p.zones.length} zone{p.zones.length === 1 ? "" : "s"}
                    </p>
                  </div>
                ))}
              </div>
            ) : null}
            <div className="mt-4 flex flex-wrap gap-3 text-xs">
              <Link href={ROUTES.settingsShipping} className="text-[var(--accent)] hover:underline">
                Shipping profiles →
              </Link>
              {isIndiaMarketRow(market) ? (
                <Link href="/settings/taxes" className="text-[var(--accent)] hover:underline">
                  GST identity →
                </Link>
              ) : (
                <Link href={`/markets/${market.id}?view=taxes`} className="text-[var(--accent)] hover:underline">
                  Market taxes →
                </Link>
              )}
            </div>
          </Panel>
          </>
        ) : null}

        {tab === "delivery" ? (
          <Panel className="space-y-3">
            {isIndiaMarketRow(market) ? (
              <>
                <PanelHeader
                  title="Delivery offers"
                  description={`Amounts in ${market.currencyCode} minor units — 100 minor = 1 ${market.currencyCode} (e.g. 9900 = ${previewMinorUnits("9900", market.currencyCode) ?? "99.00"}).`}
                />
                <label className="flex items-center gap-2 text-[13px]">
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-[var(--accent)]"
                    checked={delivery.freeShippingEnabled}
                    onChange={(e) =>
                      setDelivery((d) => ({
                        ...d,
                        freeShippingEnabled: e.target.checked,
                      }))
                    }
                  />
                  Free delivery over a minimum order value
                </label>
                {delivery.freeShippingEnabled ? (
                  <label className="block">
                    <FieldLabel>Free shipping minimum (minor units)</FieldLabel>
                    <input
                      className="field mt-1"
                      type="number"
                      value={delivery.freeShippingMinMinor}
                      onChange={(e) =>
                        setDelivery((d) => ({
                          ...d,
                          freeShippingMinMinor: e.target.value,
                        }))
                      }
                    />
                    {previewMinorUnits(
                      delivery.freeShippingMinMinor,
                      market.currencyCode,
                    ) ? (
                      <p className="mt-1 text-[12px] text-muted">
                        Preview:{" "}
                        {previewMinorUnits(
                          delivery.freeShippingMinMinor,
                          market.currencyCode,
                        )}
                      </p>
                    ) : null}
                  </label>
                ) : null}
                <label className="block">
                  <FieldLabel>Flat shipping fallback (minor units)</FieldLabel>
                  <input
                    className="field mt-1"
                    type="number"
                    value={delivery.flatShippingMinor}
                    onChange={(e) =>
                      setDelivery((d) => ({
                        ...d,
                        flatShippingMinor: e.target.value,
                      }))
                    }
                  />
                  {previewMinorUnits(
                    delivery.flatShippingMinor,
                    market.currencyCode,
                  ) ? (
                    <p className="mt-1 text-[12px] text-muted">
                      Preview:{" "}
                      {previewMinorUnits(
                        delivery.flatShippingMinor,
                        market.currencyCode,
                      )}{" "}
                      · used when carrier quote is unavailable
                    </p>
                  ) : null}
                </label>
                <Button
                  size="sm"
                  loading={busy === "delivery"}
                  onClick={() => void saveDelivery()}
                >
                  Save delivery offers
                </Button>
              </>
            ) : (
              <>
                <PanelHeader
                  title="International shipping"
                  description="Configure flat rates per country zone under Settings → Shipping profiles for this market. Customers see the rate only at checkout — not in the announcement bar."
                />
                {(market.shippingProfiles?.length ?? 0) > 0 ? (
                  <div className="space-y-2">
                    {market.shippingProfiles!.map((p) => (
                      <div
                        key={p.id}
                        className="rounded border border-line px-3 py-2 text-sm"
                      >
                        <p className="font-medium text-ink">{p.name}</p>
                        <p className="text-muted">
                          {p.zones.length} zone
                          {p.zones.length === 1 ? "" : "s"}
                        </p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-[13px] text-muted">
                    No shipping profile yet. Add zones and flat rates under
                    Settings → Shipping.
                  </p>
                )}
                <p className="text-[13px] text-muted">
                  Free shipping thresholds do not apply to international
                  markets.
                </p>
              </>
            )}
          </Panel>
        ) : null}

        {tab === "returns" ? (
          <Panel className="space-y-4">
            <PanelHeader
              title="Returns & cancel"
              description="Per-market cancel eligibility, return window, and reverse logistics. Refunds still require Finance approval."
            />

            <div className="rounded border border-line px-3 py-3 text-[13px] text-muted">
              {isIndiaMarketRow(market) ? (
                <p>
                  India default reverse mode is{" "}
                  <span className="font-medium text-ink">RVP</span> (carrier
                  reverse pickup). Customers keep the item until pickup is
                  scheduled after approval.
                </p>
              ) : (
                <p>
                  Non-India default reverse mode is{" "}
                  <span className="font-medium text-ink">SELF_SHIP</span>.
                  Customers ship the item back after approval. RVP is India
                  only.
                </p>
              )}
            </div>

            <div className="space-y-2">
              <p className="text-[11px] font-medium uppercase tracking-wide text-muted">
                Master
              </p>
              <label className="flex items-center gap-2 text-[13px]">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-[var(--accent)]"
                  checked={commerce.returnsEnabled}
                  onChange={(e) =>
                    setCommerce((c) => ({
                      ...c,
                      returnsEnabled: e.target.checked,
                    }))
                  }
                />
                Returns enabled
              </label>
              {!commerce.returnsEnabled ? (
                <p className="text-[12px] text-muted">
                  Customers cannot request returns
                </p>
              ) : null}
            </div>

            <div className="space-y-2">
              <p className="text-[11px] font-medium uppercase tracking-wide text-muted">
                Cancel
              </p>
              <label className="block">
                <FieldLabel>Cancel allowed until status</FieldLabel>
                <ListSelect
                  className="mt-1 w-full max-w-sm"
                  value={commerce.cancelUntilStatus}
                  onChange={(v) =>
                    setCommerce((c) => ({ ...c, cancelUntilStatus: v }))
                  }
                  options={[...CANCEL_UNTIL_OPTIONS]}
                />
                <p className="mt-1 text-[12px] text-muted">
                  Highest order status that can still request cancel.
                </p>
              </label>
              <label className="block">
                <FieldLabel>Paid cancel / refund payout</FieldLabel>
                <ListSelect
                  className="mt-1 w-full max-w-sm"
                  value={commerce.cancelRefundMode}
                  onChange={(v) =>
                    setCommerce((c) => ({ ...c, cancelRefundMode: v }))
                  }
                  options={[...CANCEL_REFUND_MODE_OPTIONS]}
                />
                <p className="mt-1 text-[12px] text-muted">
                  Keep Finance approval for live Razorpay. Auto-under-limit is
                  for small unpaid or test payouts only — never auto-refund
                  captured payments in production unless you accept the risk.
                </p>
              </label>
              {commerce.cancelRefundMode === "AUTO_UNDER_LIMIT" ? (
                <label className="block max-w-sm">
                  <FieldLabel>Auto-refund max ({market.currencyCode})</FieldLabel>
                  <input
                    className="field mt-1"
                    type="number"
                    min={0}
                    step="0.01"
                    value={commerce.autoRefundMaxRupees}
                    onChange={(e) =>
                      setCommerce((c) => ({
                        ...c,
                        autoRefundMaxRupees: e.target.value,
                      }))
                    }
                  />
                </label>
              ) : null}
            </div>

            <div className="space-y-2">
              <p className="text-[11px] font-medium uppercase tracking-wide text-muted">
                Window
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block">
                  <FieldLabel>
                    Return request window (days after delivery)
                  </FieldLabel>
                  <input
                    className="field mt-1"
                    type="number"
                    min={1}
                    value={commerce.returnWindowDays}
                    disabled={!commerce.returnsEnabled}
                    onChange={(e) =>
                      setCommerce((c) => ({
                        ...c,
                        returnWindowDays: e.target.value,
                      }))
                    }
                  />
                </label>
                <label className="block">
                  <FieldLabel>
                    {commerce.reverseMode === "RVP"
                      ? "Ready for pickup within (days after approval)"
                      : "Ship back within (days after approval)"}
                  </FieldLabel>
                  <input
                    className="field mt-1"
                    type="number"
                    min={1}
                    value={commerce.returnShipBackDays}
                    disabled={!commerce.returnsEnabled}
                    onChange={(e) =>
                      setCommerce((c) => ({
                        ...c,
                        returnShipBackDays: e.target.value,
                      }))
                    }
                  />
                </label>
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-[11px] font-medium uppercase tracking-wide text-muted">
                Reasons that waive reverse fee
              </p>
              <div className="flex flex-col gap-2">
                {FREE_RETURN_REASON_OPTIONS.map((opt) => {
                  const checked = commerce.freeReturnReasons.includes(opt.value);
                  return (
                    <label
                      key={opt.value}
                      className="flex items-center gap-2 text-[13px]"
                    >
                      <input
                        type="checkbox"
                        className="h-4 w-4 accent-[var(--accent)]"
                        checked={checked}
                        disabled={!commerce.returnsEnabled}
                        onChange={(e) =>
                          setCommerce((c) => {
                            const next = e.target.checked
                              ? [...c.freeReturnReasons, opt.value]
                              : c.freeReturnReasons.filter((r) => r !== opt.value);
                            return {
                              ...c,
                              freeReturnReasons: next.length
                                ? next
                                : [...DEFAULT_FREE_RETURN_REASONS],
                            };
                          })
                        }
                      />
                      {opt.label}
                    </label>
                  );
                })}
              </div>
              <p className="text-[12px] text-muted">
                Defect, wrong item, and size/fit returns are accepted. We
                refund — we do not exchange. Unchecked reasons still work —
                they may charge the reverse fee.
              </p>
            </div>

            <div className="space-y-2">
              <p className="text-[11px] font-medium uppercase tracking-wide text-muted">
                Reverse
              </p>
              <label className="block">
                <FieldLabel>Reverse mode</FieldLabel>
                <ListSelect
                  className="mt-1 w-full max-w-sm"
                  value={commerce.reverseMode}
                  onChange={(v) =>
                    setCommerce((c) => ({ ...c, reverseMode: v }))
                  }
                  options={
                    isIndiaMarketRow(market)
                      ? [...REVERSE_MODE_OPTIONS]
                      : REVERSE_MODE_OPTIONS.filter((o) => o.value !== "RVP")
                  }
                />
              </label>
              {commerce.reverseMode === "RVP" ? (
                <>
                  <label className="block max-w-sm">
                    <FieldLabel>Reverse pickup fee (rupees)</FieldLabel>
                    <input
                      className="field mt-1"
                      type="number"
                      min={0}
                      step="0.01"
                      value={commerce.reversePickupFeeRupees}
                      disabled={!commerce.returnsEnabled}
                      onChange={(e) =>
                        setCommerce((c) => ({
                          ...c,
                          reversePickupFeeRupees: e.target.value,
                        }))
                      }
                    />
                    <p className="mt-1 text-[12px] text-muted">
                      Stored as paise. Leave at 0 for free returns.
                    </p>
                  </label>
                  <label className="flex items-center gap-2 text-[13px]">
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-[var(--accent)]"
                      checked={commerce.rvpQcEnabled}
                      disabled={!commerce.returnsEnabled}
                      onChange={(e) =>
                        setCommerce((c) => ({
                          ...c,
                          rvpQcEnabled: e.target.checked,
                        }))
                      }
                    />
                    RVP QC enabled
                  </label>
                </>
              ) : null}
            </div>

            <div className="space-y-2">
              <p className="text-[11px] font-medium uppercase tracking-wide text-muted">
                Refund rules
              </p>
              <label className="flex items-center gap-2 text-[13px]">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-[var(--accent)]"
                  checked={commerce.refundOriginalShippingOnFullReturn}
                  disabled={!commerce.returnsEnabled}
                  onChange={(e) =>
                    setCommerce((c) => ({
                      ...c,
                      refundOriginalShippingOnFullReturn: e.target.checked,
                    }))
                  }
                />
                Refund original shipping on full return
              </label>
              {!isIndiaMarketRow(market) ? (
                <>
                  <label className="flex items-center gap-2 text-[13px]">
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-[var(--accent)]"
                      checked={commerce.refundDuties}
                      disabled={!commerce.returnsEnabled}
                      onChange={(e) =>
                        setCommerce((c) => ({
                          ...c,
                          refundDuties: e.target.checked,
                        }))
                      }
                    />
                    Refund duties
                  </label>
                  <p className="text-[12px] text-muted">
                    Stored for when an order has a duties line (DDP). Not applied
                    to refund math until then.
                  </p>
                </>
              ) : null}
            </div>

            <details className="rounded border border-line px-3 py-2">
              <summary className="cursor-pointer text-[13px] font-medium text-ink">
                Advanced
              </summary>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <label className="block">
                  <FieldLabel>Restocking fee (₹)</FieldLabel>
                  <input
                    className="field mt-1"
                    type="number"
                    min={0}
                    step="0.01"
                    value={commerce.restockingFeeRupees}
                    disabled={!commerce.returnsEnabled}
                    onChange={(e) =>
                      setCommerce((c) => ({
                        ...c,
                        restockingFeeRupees: e.target.value,
                      }))
                    }
                  />
                  <p className="mt-1 text-[12px] text-muted">
                    Optional; default off (0).
                  </p>
                </label>
                <label className="block">
                  <FieldLabel>Serial returner window (days)</FieldLabel>
                  <input
                    className="field mt-1"
                    type="number"
                    min={1}
                    placeholder="Same as market"
                    value={commerce.serialReturnerWindowDays}
                    disabled={!commerce.returnsEnabled}
                    onChange={(e) =>
                      setCommerce((c) => ({
                        ...c,
                        serialReturnerWindowDays: e.target.value,
                      }))
                    }
                  />
                </label>
                <label className="block">
                  <FieldLabel>Serial returner fee bump (₹)</FieldLabel>
                  <input
                    className="field mt-1"
                    type="number"
                    min={0}
                    step="0.01"
                    value={commerce.serialReturnerFeeBumpRupees}
                    disabled={!commerce.returnsEnabled}
                    onChange={(e) =>
                      setCommerce((c) => ({
                        ...c,
                        serialReturnerFeeBumpRupees: e.target.value,
                      }))
                    }
                  />
                  <p className="mt-1 text-[12px] text-muted">
                    Applied after 3+ return requests (or serial flag).
                  </p>
                </label>
              </div>
            </details>

            <Button
              size="sm"
              loading={busy === "commerce"}
              onClick={() => void saveCommercePolicy()}
            >
              Save returns & cancel
            </Button>
          </Panel>
        ) : null}

        {tab === "pricing" ? (
          <Panel className="space-y-3">
            <PanelHeader title="Pricing" />
            <label className="block">
              <FieldLabel>Strategy</FieldLabel>
              <select
                className="field mt-1"
                value={pricing.strategy}
                onChange={(e) =>
                  setPricing((p) => ({ ...p, strategy: e.target.value }))
                }
              >
                <option value="AUTOMATIC">Automatic conversion</option>
                <option value="FIXED_RATE">Fixed conversion rate</option>
                <option value="MANUAL">Manual per-product</option>
              </select>
            </label>
            {pricing.strategy === "FIXED_RATE" ? (
              <label className="block">
                <FieldLabel>Fixed rate</FieldLabel>
                <input
                  className="field mt-1"
                  value={pricing.fixedRate}
                  onChange={(e) =>
                    setPricing((p) => ({ ...p, fixedRate: e.target.value }))
                  }
                />
              </label>
            ) : null}
            <label className="block">
              <FieldLabel>Price adjustment %</FieldLabel>
              <input
                className="field mt-1"
                type="number"
                value={pricing.priceAdjustmentPercent}
                onChange={(e) =>
                  setPricing((p) => ({
                    ...p,
                    priceAdjustmentPercent: e.target.value,
                  }))
                }
              />
            </label>
            <Button size="sm" loading={busy === "pricing"} onClick={() => void savePricing()}>
              Save pricing
            </Button>
          </Panel>
        ) : null}

        {tab === "taxes" ? (
          <Panel className="space-y-3">
            <PanelHeader
              title="Taxes"
              description={
                isIndiaMarketRow(market)
                  ? "India GST rate is edited under Settings → Taxes (single source of truth)."
                  : "Tax flags for storefront copy and checkout duties banner."
              }
            />
            {isIndiaMarketRow(market) ? (
              <div className="rounded border border-line px-3 py-3 text-sm">
                <p className="text-muted">
                  Inclusive pricing: {tax.taxInclusive ? "Yes" : "No"} · Rate:{" "}
                  {tax.ratePercent}%
                </p>
                <Link
                  href="/settings/taxes"
                  className="mt-2 inline-block text-xs font-medium text-[var(--accent)] hover:underline"
                >
                  Edit India tax under Settings → Taxes →
                </Link>
              </div>
            ) : (
              <>
            <label className="flex items-center gap-2 text-[13px]">
              <input
                type="checkbox"
                className="h-4 w-4 accent-[var(--accent)]"
                checked={tax.taxInclusive}
                onChange={(e) =>
                  setTax((t) => ({ ...t, taxInclusive: e.target.checked }))
                }
              />
              Prices include tax
            </label>
            <label className="block">
              <FieldLabel>Tax rate %</FieldLabel>
              <input
                className="field mt-1"
                type="number"
                value={tax.ratePercent}
                onChange={(e) =>
                  setTax((t) => ({ ...t, ratePercent: e.target.value }))
                }
              />
            </label>
            <label className="flex items-center gap-2 text-[13px]">
              <input
                type="checkbox"
                className="h-4 w-4 accent-[var(--accent)]"
                checked={tax.dutiesAtDelivery}
                onChange={(e) =>
                  setTax((t) => ({ ...t, dutiesAtDelivery: e.target.checked }))
                }
              />
              Duties and import taxes at delivery
            </label>
            <Button size="sm" loading={busy === "tax"} onClick={() => void saveTax()}>
              Save taxes
            </Button>
              </>
            )}
          </Panel>
        ) : null}
          </div>
        </Panel>
    </RequireRole>
  );
}
