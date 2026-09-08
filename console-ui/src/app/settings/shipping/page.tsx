"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { RequireRole } from "@/components/require-role";
import { SectionLoader } from "@/components/loader";
import { ShippingProfilesPanel } from "@/components/shipping-profiles-panel";
import {
  Button,
  EmptyState,
  FieldLabel,
  PageHeader,
  Panel,
  PanelHeader,
  SoftBadge,
  StatTile,
} from "@/components/ui-kit";
import { useToast } from "@/components/toast";
import { consoleApi, type ApiMarket, type ApiWarehouse } from "@/lib/api";
import { formatInrFromPaise } from "@/lib/india-gst";
import { ROUTES } from "@/lib/routes";

export default function SettingsShippingPage() {
  const toast = useToast();
  const [status, setStatus] = useState<Awaited<
    ReturnType<typeof consoleApi.getShippingStatus>
  > | null>(null);
  const [indiaMarket, setIndiaMarket] = useState<ApiMarket | null>(null);
  const [warehouse, setWarehouse] = useState<ApiWarehouse | null>(null);
  const [loading, setLoading] = useState(true);
  const [pincode, setPincode] = useState("");
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      consoleApi.getShippingStatus().catch(() => null),
      consoleApi.listWarehouses({ activeOnly: true }).catch(() => []),
      consoleApi.listMarketsAdmin().catch(() => []),
    ])
      .then(([ship, whRows, markets]) => {
        if (cancelled) return;
        setStatus(ship);
        const primary = whRows.find((w) => w.isPrimary) ?? whRows[0] ?? null;
        setWarehouse(primary);
        if (primary?.pincode) setPincode(primary.pincode);
        const india =
          markets.find((m) => m.isPrimary && m.handle === "india") ??
          markets.find((m) => m.isPrimary) ??
          markets.find((m) => m.handle === "india") ??
          null;
        setIndiaMarket(india);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function testPin() {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await consoleApi.testShippingPincode(pincode.trim());
      const msg = res.serviceable
        ? "Serviceable"
        : res.message || "Not serviceable";
      setTestResult(msg);
      if (res.serviceable) toast.success(msg);
      else toast.error(msg);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setTesting(false);
    }
  }

  if (loading) {
    return (
      <RequireRole permission="settings.store">
        <SectionLoader label="Loading shipping…" />
      </RequireRole>
    );
  }

  const freeMin = indiaMarket?.delivery?.freeShippingMinMinor ?? null;
  const flat = indiaMarket?.delivery?.flatShippingMinor ?? null;
  const staging = (status?.baseUrl || "").includes("staging");

  return (
    <RequireRole permission="settings.store">
      <PageHeader
        eyebrow="Settings"
        title="Shipping"
        description="Origin warehouse, Delhivery connection, and per-market shipping profiles."
        actions={
          <>
            <Link href={ROUTES.warehouses}>
              <Button size="sm" variant="secondary">
                Locations
              </Button>
            </Link>
            <Link href={ROUTES.shippingSim}>
              <Button size="sm" variant="secondary">
                Delivery sim
              </Button>
            </Link>
          </>
        }
      />

      <div className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile
          label="Origin"
          value={warehouse?.code || "None"}
          hint={warehouse ? warehouse.city : "Add a warehouse"}
          href={ROUTES.warehouses}
        />
        <StatTile
          label="Delhivery"
          value={status?.delhiveryTokenConfigured ? "Connected" : "Missing"}
          tone={status?.delhiveryTokenConfigured ? "success" : "warning"}
          hint={status?.provider || "—"}
        />
        <StatTile
          label="Environment"
          value={staging ? "Staging" : status?.baseUrl ? "Production" : "—"}
        />
        <StatTile
          label="Free shipping"
          value={freeMin != null ? formatInrFromPaise(freeMin) : "—"}
          hint={flat != null ? `Fallback ${formatInrFromPaise(flat)}` : "Set on India market"}
          href={
            indiaMarket ? `/markets/${indiaMarket.id}?tab=delivery` : ROUTES.markets
          }
        />
      </div>

      <div className="mt-4 grid min-w-0 gap-4 lg:grid-cols-2">
        <Panel>
          <PanelHeader title="Ship from" description="Primary warehouse used as pickup origin." />
          {warehouse ? (
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-ink">
                  {warehouse.name}{" "}
                  {warehouse.isPrimary ? (
                    <SoftBadge tone="olive">Primary</SoftBadge>
                  ) : null}
                </p>
                <p className="mt-1 text-xs text-muted">
                  Pickup{" "}
                  <span className="font-medium text-ink">
                    {warehouse.shiprocketPickupName || "not mapped"}
                  </span>
                  {" · "}
                  {[warehouse.line1, warehouse.city, warehouse.state, warehouse.pincode]
                    .filter(Boolean)
                    .join(", ")}
                </p>
              </div>
              <Link href={ROUTES.warehouses}>
                <Button size="sm" variant="ghost">
                  Edit
                </Button>
              </Link>
            </div>
          ) : (
            <EmptyState
              title="No default warehouse"
              description="Seed the primary warehouse, then register it as a Delhivery pickup."
              action={
                <Link href={ROUTES.warehouses}>
                  <Button size="sm">Open Locations</Button>
                </Link>
              }
            />
          )}
        </Panel>

        <Panel>
          <PanelHeader
            title="Serviceability"
            description="Check whether Delhivery will pick up a destination PIN."
          />
          <div className="flex flex-wrap items-end gap-2">
            <label className="block">
              <FieldLabel>Destination PIN</FieldLabel>
              <input
                className="field mt-1 w-32"
                value={pincode}
                onChange={(e) => setPincode(e.target.value)}
              />
            </label>
            <Button
              size="sm"
              loading={testing}
              disabled={!pincode.trim()}
              onClick={() => void testPin()}
            >
              Check
            </Button>
          </div>
          {testResult ? (
            <p className="mt-3 text-sm text-ink">{testResult}</p>
          ) : null}
        </Panel>
      </div>

      <div className="mt-4">
        <ShippingProfilesPanel />
      </div>
    </RequireRole>
  );
}
