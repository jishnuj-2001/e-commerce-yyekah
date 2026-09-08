"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { MarketCountryPicker } from "@/components/market-country-picker";
import { FormField, FormSection } from "@/components/ui/form-section";
import { SectionLoader } from "@/components/loader";
import {
  Button,
  Panel,
  PanelHeader,
  SoftBadge,
} from "@/components/ui-kit";
import { useToast } from "@/components/toast";
import { consoleApi, type ApiMarket, type ApiShippingProfile } from "@/lib/api";

function InlineText({
  value,
  onSave,
  className,
}: {
  value: string;
  onSave: (v: string) => Promise<void>;
  className?: string;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const [busy, setBusy] = useState(false);

  useEffect(() => setDraft(value), [value]);

  async function commit() {
    if (draft.trim() === value.trim()) {
      setEditing(false);
      return;
    }
    setBusy(true);
    try {
      await onSave(draft.trim());
      setEditing(false);
    } finally {
      setBusy(false);
    }
  }

  if (editing) {
    return (
      <input
        className={`field h-8 ${className ?? ""}`}
        value={draft}
        autoFocus
        disabled={busy}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => void commit()}
        onKeyDown={(e) => {
          if (e.key === "Enter") void commit();
          if (e.key === "Escape") {
            setDraft(value);
            setEditing(false);
          }
        }}
      />
    );
  }

  return (
    <button
      type="button"
      className={`text-left hover:underline ${className ?? ""}`}
      onClick={() => setEditing(true)}
    >
      {value || "—"}
    </button>
  );
}

function InlinePrice({
  valueMinor,
  currency,
  onSave,
}: {
  valueMinor: number;
  currency: string;
  onSave: (minor: number) => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(String(valueMinor));
  const [busy, setBusy] = useState(false);

  useEffect(() => setDraft(String(valueMinor)), [valueMinor]);

  async function commit() {
    const next = Math.round(Number(draft) || 0);
    if (next === valueMinor) {
      setEditing(false);
      return;
    }
    setBusy(true);
    try {
      await onSave(next);
      setEditing(false);
    } finally {
      setBusy(false);
    }
  }

  if (editing) {
    return (
      <input
        className="field h-7 w-24 text-xs"
        type="number"
        value={draft}
        autoFocus
        disabled={busy}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => void commit()}
        onKeyDown={(e) => {
          if (e.key === "Enter") void commit();
          if (e.key === "Escape") {
            setDraft(String(valueMinor));
            setEditing(false);
          }
        }}
      />
    );
  }

  return (
    <button
      type="button"
      className="hover:underline"
      onClick={() => setEditing(true)}
    >
      {(valueMinor / 100).toFixed(2)} {currency}
    </button>
  );
}

export function ShippingProfilesPanel() {
  const toast = useToast();
  const [markets, setMarkets] = useState<ApiMarket[]>([]);
  const [marketId, setMarketId] = useState("");
  const [profiles, setProfiles] = useState<ApiShippingProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState<string | null>(null);
  const [profileName, setProfileName] = useState("");
  const [zoneForm, setZoneForm] = useState({
    profileId: "",
    name: "",
    countries: [] as string[],
  });
  const [rateForm, setRateForm] = useState({
    zoneId: "",
    name: "",
    priceMinor: "",
  });

  async function loadMarkets() {
    setLoading(true);
    try {
      const rows = await consoleApi.listMarketsAdmin();
      setMarkets(rows);
      const active = rows.filter((m) => m.status === "ACTIVE");
      if (!marketId && active[0]) setMarketId(active[0].id);
      else if (!marketId && rows[0]) setMarketId(rows[0].id);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  async function loadProfiles(id: string) {
    if (!id) return;
    try {
      const m = await consoleApi.getMarketAdmin(id);
      setProfiles(m.shippingProfiles ?? []);
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  useEffect(() => {
    void loadMarkets();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (marketId) void loadProfiles(marketId);
  }, [marketId]);

  const selectedMarket = markets.find((m) => m.id === marketId);

  async function addProfile() {
    if (!marketId || !profileName.trim()) return;
    setPending("add-profile");
    try {
      await consoleApi.createShippingProfile(marketId, {
        name: profileName.trim(),
      });
      setProfileName("");
      await loadProfiles(marketId);
      toast.success("Shipping profile created");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setPending(null);
    }
  }

  async function addZone() {
    if (!zoneForm.profileId || !zoneForm.name.trim()) return;
    setPending("add-zone");
    try {
      await consoleApi.createShippingZone(zoneForm.profileId, {
        name: zoneForm.name.trim(),
        countryCodes: zoneForm.countries.map((c) => c.toUpperCase()),
      });
      setZoneForm({ profileId: "", name: "", countries: [] });
      await loadProfiles(marketId);
      toast.success("Zone added");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setPending(null);
    }
  }

  async function addRate() {
    if (!rateForm.zoneId || !rateForm.name.trim()) return;
    setPending("add-rate");
    try {
      await consoleApi.createShippingRate(rateForm.zoneId, {
        name: rateForm.name.trim(),
        priceMinor: Math.round(Number(rateForm.priceMinor) || 0),
        type: "FLAT",
      });
      setRateForm({ zoneId: "", name: "", priceMinor: "" });
      await loadProfiles(marketId);
      toast.success("Rate added");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setPending(null);
    }
  }

  async function removeProfile(profileId: string) {
    if (!confirm("Delete this shipping profile and all zones/rates?")) return;
    setPending(`delete-profile:${profileId}`);
    try {
      await consoleApi.deleteShippingProfile(profileId);
      await loadProfiles(marketId);
      toast.success("Profile deleted");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setPending(null);
    }
  }

  async function removeZone(zoneId: string) {
    if (!confirm("Delete this zone and its rates?")) return;
    setPending(`delete-zone:${zoneId}`);
    try {
      await consoleApi.deleteShippingZone(zoneId);
      await loadProfiles(marketId);
      toast.success("Zone deleted");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setPending(null);
    }
  }

  async function removeRate(rateId: string) {
    if (!confirm("Remove this shipping rate?")) return;
    setPending(`delete-rate:${rateId}`);
    try {
      await consoleApi.deleteShippingRate(rateId);
      await loadProfiles(marketId);
      toast.success("Rate deleted");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setPending(null);
    }
  }

  if (loading) return <SectionLoader label="Loading shipping profiles…" />;

  const activeMarkets = markets.filter((m) => m.status === "ACTIVE");
  const inactiveMarkets = markets.filter((m) => m.status !== "ACTIVE");
  const currency = selectedMarket?.currencyCode ?? "";

  return (
    <div className="space-y-4">
      <Panel>
        <PanelHeader
          title="Shipping profiles"
          description="Profiles → zones → flat rates. Click names and prices to edit inline."
        />
        <div className="grid gap-3 sm:grid-cols-2">
          <FormField label="Market">
            <select
              className="field"
              value={marketId}
              onChange={(e) => setMarketId(e.target.value)}
            >
              {activeMarkets.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} ({m.currencyCode}) · Active
                </option>
              ))}
              {inactiveMarkets.map((m) => (
                <option key={m.id} value={m.id} disabled>
                  {m.name} — activate market first
                </option>
              ))}
            </select>
          </FormField>
          {selectedMarket?.status !== "ACTIVE" ? (
            <p className="text-xs text-[var(--terracotta,#b45309)]">
              This market is inactive — activate it under Markets before customers
              can checkout.
            </p>
          ) : null}
          {selectedMarket ? (
            <div className="flex flex-wrap items-end gap-2 text-sm">
              <SoftBadge tone={selectedMarket.status === "ACTIVE" ? "olive" : undefined}>
                {selectedMarket.status}
              </SoftBadge>
              <span className="text-muted">
                {selectedMarket.countryCodes.join(", ")}
              </span>
              <Link
                href={`/markets/${selectedMarket.id}`}
                className="text-xs text-[var(--accent)] underline-offset-2 hover:underline"
              >
                Market settings
              </Link>
            </div>
          ) : null}
        </div>
      </Panel>

      <Panel>
        <FormSection title="Add profile" description="General, Express, etc.">
          <div className="flex flex-wrap gap-2">
            <input
              className="field max-w-xs"
              placeholder="Profile name"
              value={profileName}
              onChange={(e) => setProfileName(e.target.value)}
            />
            <Button
              loading={pending === "add-profile"}
              onClick={() => void addProfile()}
            >
              Add profile
            </Button>
          </div>
        </FormSection>
      </Panel>

      {profiles.length === 0 ? (
        <p className="text-sm text-muted">No shipping profiles for this market yet.</p>
      ) : (
        profiles.map((p) => (
          <Panel key={p.id}>
            <div className="flex items-start justify-between gap-2">
              <h3 className="text-sm font-semibold text-ink">
                <InlineText
                  value={p.name}
                  onSave={async (name) => {
                    await consoleApi.updateShippingProfile(p.id, { name });
                    await loadProfiles(marketId);
                    toast.success("Profile updated");
                  }}
                />
              </h3>
              <Button
                size="sm"
                variant="ghost"
                loading={pending === `delete-profile:${p.id}`}
                onClick={() => void removeProfile(p.id)}
              >
                Delete
              </Button>
            </div>
            {p.zones.length === 0 ? (
              <p className="mt-2 text-xs text-muted">No zones</p>
            ) : (
              p.zones.map((z) => (
                <div key={z.id} className="mt-3 border-t border-line pt-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium">
                        <InlineText
                          value={z.name}
                          className="font-medium"
                          onSave={async (name) => {
                            await consoleApi.updateShippingZone(z.id, { name });
                            await loadProfiles(marketId);
                            toast.success("Zone updated");
                          }}
                        />
                      </p>
                      <p className="mt-1 text-xs text-muted">
                        Countries:{" "}
                        <InlineText
                          value={z.countryCodes.join(", ")}
                          className="text-xs text-muted"
                          onSave={async (raw) => {
                            const countryCodes = raw
                              .split(",")
                              .map((c) => c.trim().toUpperCase())
                              .filter(Boolean);
                            await consoleApi.updateShippingZone(z.id, {
                              countryCodes,
                            });
                            await loadProfiles(marketId);
                            toast.success("Zone countries updated");
                          }}
                        />
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="ghost"
                      loading={pending === `delete-zone:${z.id}`}
                      onClick={() => void removeZone(z.id)}
                    >
                      Delete zone
                    </Button>
                  </div>
                  {z.rates.length === 0 ? (
                    <p className="text-xs text-muted">No rates</p>
                  ) : (
                    <ul className="mt-1 space-y-1 text-xs text-muted">
                      {z.rates.map((r) => (
                        <li
                          key={r.id}
                          className="flex items-center justify-between gap-2"
                        >
                          <span className="flex flex-wrap items-center gap-1">
                            <InlineText
                              value={r.name}
                              className="text-xs"
                              onSave={async (name) => {
                                await consoleApi.updateShippingRate(r.id, {
                                  name,
                                });
                                await loadProfiles(marketId);
                                toast.success("Rate updated");
                              }}
                            />
                            <span>:</span>
                            <InlinePrice
                              valueMinor={r.priceMinor}
                              currency={currency}
                              onSave={async (priceMinor) => {
                                await consoleApi.updateShippingRate(r.id, {
                                  priceMinor,
                                });
                                await loadProfiles(marketId);
                                toast.success("Rate price updated");
                              }}
                            />
                            <span>({r.type})</span>
                          </span>
                          <Button
                            size="sm"
                            variant="ghost"
                            loading={pending === `delete-rate:${r.id}`}
                            onClick={() => void removeRate(r.id)}
                          >
                            Remove
                          </Button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ))
            )}
          </Panel>
        ))
      )}

      <Panel>
        <FormSection title="Add zone" description="Country group within a profile">
          <div className="grid gap-3 md:grid-cols-2">
            <FormField label="Profile">
              <select
                className="field"
                value={zoneForm.profileId}
                onChange={(e) =>
                  setZoneForm((f) => ({ ...f, profileId: e.target.value }))
                }
              >
                <option value="">Select…</option>
                {profiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Zone name">
              <input
                className="field"
                value={zoneForm.name}
                onChange={(e) =>
                  setZoneForm((f) => ({ ...f, name: e.target.value }))
                }
              />
            </FormField>
          </div>
          <MarketCountryPicker
            selected={zoneForm.countries}
            onChange={(countries) =>
              setZoneForm((f) => ({ ...f, countries }))
            }
            showPreview={false}
          />
          <Button
            className="mt-3"
            loading={pending === "add-zone"}
            onClick={() => void addZone()}
          >
            Add zone
          </Button>
        </FormSection>
      </Panel>

      <Panel>
        <FormSection title="Add rate" description="Flat rate in market currency minor units">
          <div className="grid gap-3 md:grid-cols-3">
            <FormField label="Zone">
              <select
                className="field"
                value={rateForm.zoneId}
                onChange={(e) =>
                  setRateForm((f) => ({ ...f, zoneId: e.target.value }))
                }
              >
                <option value="">Select…</option>
                {profiles.flatMap((p) =>
                  p.zones.map((z) => (
                    <option key={z.id} value={z.id}>
                      {p.name} · {z.name}
                    </option>
                  )),
                )}
              </select>
            </FormField>
            <FormField label="Rate name">
              <input
                className="field"
                value={rateForm.name}
                onChange={(e) =>
                  setRateForm((f) => ({ ...f, name: e.target.value }))
                }
              />
            </FormField>
            <FormField label="Price (minor units)">
              <input
                className="field"
                type="number"
                value={rateForm.priceMinor}
                onChange={(e) =>
                  setRateForm((f) => ({ ...f, priceMinor: e.target.value }))
                }
              />
            </FormField>
          </div>
          <Button
            className="mt-3"
            loading={pending === "add-rate"}
            onClick={() => void addRate()}
          >
            Add rate
          </Button>
        </FormSection>
      </Panel>
    </div>
  );
}
