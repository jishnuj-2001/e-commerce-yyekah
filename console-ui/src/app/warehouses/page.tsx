"use client";

import { useEffect, useMemo, useState } from "react";
import { RequireRole } from "@/components/require-role";
import {
  Button,
  DataPanel,
  FieldLabel,
  PageHeader,
  Panel,
  PanelHeader,
  SoftBadge,
  StatTile,
  TableSkeleton,
} from "@/components/ui-kit";
import { ROUTES } from "@/lib/routes";
import { useToast } from "@/components/toast";
import { consoleApi, type ApiWarehouse } from "@/lib/api";

const emptyForm = {
  code: "",
  name: "",
  phone: "",
  email: "",
  line1: "",
  line2: "",
  city: "",
  state: "",
  pincode: "",
  shiprocketPickupName: "",
  contactPersonName: "",
  registeredName: "",
  returnSameAsPickup: true,
  returnLine1: "",
  returnPincode: "",
  returnCity: "",
  returnState: "",
  isPrimary: false,
  isActive: false,
};

function mapped(w: ApiWarehouse) {
  return Boolean(w.shiprocketPickupName?.trim());
}

export default function WarehousesPage() {
  const toast = useToast();
  const [rows, setRows] = useState<ApiWarehouse[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [status, setStatus] = useState<Awaited<
    ReturnType<typeof consoleApi.getShippingStatus>
  > | null>(null);
  const [creating, setCreating] = useState(false);

  const pickup = form.shiprocketPickupName.trim() || form.name.trim();
  const pinOk = form.pincode.replace(/\D/g, "").length === 6;
  const phoneOk = form.phone.replace(/\D/g, "").length >= 10;
  const pickupOk = Boolean(pickup) && !pickup.includes("_");
  const canRegister = Boolean(editingId) && pickupOk && pinOk && phoneOk;
  const canSave =
    Boolean(form.name.trim()) &&
    Boolean(form.line1.trim()) &&
    Boolean(form.city.trim()) &&
    Boolean(form.state.trim()) &&
    pinOk &&
    (editingId || Boolean(form.code.trim()));

  const stats = useMemo(() => {
    const primary = rows.find((w) => w.isPrimary);
    return {
      total: rows.length,
      mapped: rows.filter(mapped).length,
      primary: primary?.code || "None",
      active: rows.filter((w) => w.isActive).length,
    };
  }, [rows]);

  async function load(preferId?: string) {
    setLoading(true);
    try {
      const [wh, ship] = await Promise.all([
        consoleApi.listWarehouses(),
        consoleApi.getShippingStatus().catch(() => null),
      ]);
      setRows(wh);
      setStatus(ship);
      if (preferId) {
        const row = wh.find((w) => w.id === preferId);
        if (row) {
          startEdit(row);
          return;
        }
      }
      const keep = editingId ? wh.find((w) => w.id === editingId) : null;
      if (keep) {
        startEdit(keep);
        return;
      }
      const primary = wh.find((w) => w.isActive && w.isPrimary) ?? wh[0];
      if (primary) {
        startEdit(primary);
      } else {
        setEditingId(null);
        setForm(emptyForm);
        setCreating(true);
      }
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function startEdit(w: ApiWarehouse) {
    setCreating(false);
    setEditingId(w.id);
    setForm({
      code: w.code,
      name: w.name,
      phone: w.phone || "",
      email: w.email || "",
      line1: w.line1,
      line2: w.line2 || "",
      city: w.city,
      state: w.state,
      pincode: w.pincode,
      shiprocketPickupName: w.shiprocketPickupName || w.name,
      contactPersonName: w.contactPersonName || "",
      registeredName: w.registeredName || "",
      returnSameAsPickup: w.returnSameAsPickup ?? true,
      returnLine1: w.returnLine1 || "",
      returnPincode: w.returnPincode || "",
      returnCity: w.returnCity || "",
      returnState: w.returnState || "",
      isPrimary: w.isPrimary,
      isActive: w.isActive,
    });
  }

  function setName(name: string) {
    setForm((f) => {
      const keepLinked =
        !f.shiprocketPickupName.trim() ||
        f.shiprocketPickupName.trim() === f.name.trim();
      return {
        ...f,
        name,
        shiprocketPickupName: keepLinked ? name : f.shiprocketPickupName,
      };
    });
  }

  function startNew() {
    setCreating(true);
    setEditingId(null);
    setForm(emptyForm);
  }

  async function save() {
    setBusy(true);
    try {
      const payload = {
        name: form.name,
        phone: form.phone || null,
        email: form.email || null,
        line1: form.line1,
        line2: form.line2 || null,
        city: form.city,
        state: form.state,
        pincode: form.pincode,
        shiprocketPickupName: pickup || null,
        contactPersonName: form.contactPersonName || null,
        registeredName: form.registeredName || null,
        returnSameAsPickup: form.returnSameAsPickup,
        returnLine1: form.returnSameAsPickup ? null : form.returnLine1 || null,
        returnPincode: form.returnSameAsPickup
          ? null
          : form.returnPincode || null,
        returnCity: form.returnSameAsPickup ? null : form.returnCity || null,
        returnState: form.returnSameAsPickup ? null : form.returnState || null,
      };
      if (!editingId) {
        const created = await consoleApi.createWarehouse({
          ...payload,
          code: form.code.trim().toUpperCase(),
        });
        await load(created.id);
        toast.success(
          created.isActive
            ? "Location saved"
            : "Location created — transfer stock, then activate to ship from here",
        );
        return;
      }
      const updated = await consoleApi.updateWarehouse(editingId, payload);
      await load(updated.id);
      toast.success("Location saved");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function activate() {
    if (!editingId) return;
    setBusy(true);
    try {
      const res = await consoleApi.activateWarehouse(editingId);
      await load(res.warehouse.id);
      const leftover = res.leftoverByWarehouse;
      if (leftover.length) {
        toast.success(
          `${res.warehouse.code} is now the ship origin. Move leftover stock from ${leftover.map((l) => `${l.code} (${l.available})`).join(", ")} under Inventory → Transfer.`,
        );
      } else {
        toast.success(`${res.warehouse.code} is now the active origin`);
      }
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function registerDelhivery() {
    if (!editingId) return;
    setSyncing(true);
    try {
      const res = await consoleApi.syncWarehouseDelhivery(editingId);
      await load(res.warehouse.id);
      const label =
        res.delhivery.action === "created"
          ? "Registered on Delhivery"
          : res.delhivery.action === "updated"
            ? "Delhivery pickup updated"
            : "Already on Delhivery";
      toast.success(`${label}: ${res.delhivery.pickupName}`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSyncing(false);
    }
  }

  const staging = (status?.baseUrl || "").includes("staging");
  const override = status?.pickupOverrideName?.trim() || "";

  return (
    <RequireRole permission="settings.store">
      <PageHeader
        eyebrow="Settings"
        title="Locations"
        description="Only one warehouse is active at a time — that is the ship origin. Create another, transfer stock, then activate it."
        actions={
          <Button variant="secondary" onClick={startNew}>
            New location
          </Button>
        }
      />

      <div className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile label="Locations" value={String(stats.total)} />
        <StatTile
          label="Active origin"
          value={stats.primary}
          hint={`${stats.active} active · only one at a time`}
        />
        <StatTile
          label="Delhivery"
          value={
            status?.delhiveryTokenConfigured
              ? staging
                ? "Staging"
                : "Live"
              : "Not connected"
          }
          tone={status?.delhiveryTokenConfigured ? "success" : "warning"}
          href={ROUTES.settingsShipping}
        />
        <StatTile
          label="Pickup keys"
          value={`${stats.mapped}/${stats.total || 0}`}
          hint="Mapped to ClientWarehouse name"
        />
      </div>

      {override ? (
        <p className="mt-3 rounded-[10px] border border-[var(--accent)]/35 bg-[rgba(196,92,62,0.06)] px-4 py-3 text-sm text-ink">
          This environment forces pickup{" "}
          <span className="font-medium">{override}</span>
          {status?.originPinOverride
            ? ` · origin PIN ${status.originPinOverride}`
            : ""}
          . AWBs ignore other location keys until{" "}
          <code className="text-xs">DELHIVERY_PICKUP_NAME</code> is cleared.
        </p>
      ) : null}

      <div className="mt-4 grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(24rem,30rem)]">
        <DataPanel title="Facilities">
          {loading ? (
            <TableSkeleton rows={4} />
          ) : (
            <table className="console-table">
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Pickup</th>
                  <th>PIN</th>
                  <th>Delhivery</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map((w) => {
                  const pickupName = w.shiprocketPickupName || w.name;
                  return (
                  <tr
                    key={w.id}
                    className={
                      editingId === w.id
                        ? "bg-[rgba(196,92,62,0.06)]"
                        : undefined
                    }
                  >
                    <td className="whitespace-nowrap font-mono text-[11px]">
                      <span className="inline-flex items-center gap-1">
                        {w.code}
                        {w.isPrimary || w.isActive ? (
                          <SoftBadge tone="terracotta">Active</SoftBadge>
                        ) : (
                          <SoftBadge>Standby</SoftBadge>
                        )}
                      </span>
                    </td>
                    <td className="max-w-[14rem] truncate text-sm" title={pickupName}>
                      {pickupName}
                    </td>
                    <td className="whitespace-nowrap font-mono text-sm">
                      {w.pincode}
                    </td>
                    <td className="whitespace-nowrap">
                      {override ? (
                        <SoftBadge tone="gold">Override</SoftBadge>
                      ) : mapped(w) ? (
                        <SoftBadge tone="olive">Mapped</SoftBadge>
                      ) : (
                        <SoftBadge>Needs key</SoftBadge>
                      )}
                    </td>
                    <td className="whitespace-nowrap text-right">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => startEdit(w)}
                      >
                        Edit
                      </Button>
                    </td>
                  </tr>
                  );
                })}
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="!py-8 text-center text-muted">
                      No pickup locations yet.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          )}
        </DataPanel>

        <Panel className="min-w-0">
          <PanelHeader
            title={editingId ? "Edit warehouse" : "New warehouse"}
            description="Pickup name is the Delhivery ClientWarehouse name. Extra locations start inactive — transfer stock, then activate."
          />
          <div className="grid gap-3">
            {editingId ? (
              <label className="block">
                <FieldLabel>Internal code</FieldLabel>
                <input className="field" value={form.code} disabled />
              </label>
            ) : (
              <label className="block">
                <FieldLabel required>Internal code</FieldLabel>
                <input
                  className="field font-mono uppercase"
                  value={form.code}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, code: e.target.value }))
                  }
                  placeholder="BLR-02"
                />
              </label>
            )}
            <label className="block">
              <FieldLabel>Display name</FieldLabel>
              <input
                className="field"
                value={form.name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>

            <div className="rounded-[10px] border border-[var(--accent)]/35 bg-[rgba(196,92,62,0.06)] p-3">
              <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-[var(--accent)]">
                Delhivery ClientWarehouse
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block sm:col-span-2">
                  <FieldLabel required>Pickup name</FieldLabel>
                  <input
                    className="field border-[var(--accent)]/40 font-medium"
                    value={form.shiprocketPickupName}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        shiprocketPickupName: e.target.value,
                      }))
                    }
                    placeholder="Exactly as registered on Delhivery"
                  />
                  <p className="mt-1 text-[11px] text-muted">
                    Sent as <code>pickup_location.name</code>. No underscores.
                    Case and spaces must match.
                  </p>
                  {pickup.includes("_") ? (
                    <p className="mt-1 text-[11px] text-[var(--accent)]">
                      Remove underscores — Delhivery rejects them on this
                      account.
                    </p>
                  ) : null}
                </label>
                <label className="block">
                  <FieldLabel required>Pincode</FieldLabel>
                  <input
                    className="field border-[var(--accent)]/40 font-mono font-medium"
                    value={form.pincode}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, pincode: e.target.value }))
                    }
                  />
                </label>
                <label className="block">
                  <FieldLabel>City</FieldLabel>
                  <input
                    className="field"
                    value={form.city}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, city: e.target.value }))
                    }
                  />
                </label>
              </div>
            </div>

            <label className="block">
              <FieldLabel>Address line 1</FieldLabel>
              <input
                className="field"
                value={form.line1}
                onChange={(e) =>
                  setForm((f) => ({ ...f, line1: e.target.value }))
                }
              />
            </label>
            <label className="block">
              <FieldLabel>Address line 2</FieldLabel>
              <input
                className="field"
                value={form.line2}
                onChange={(e) =>
                  setForm((f) => ({ ...f, line2: e.target.value }))
                }
              />
            </label>
            <label className="block">
              <FieldLabel>State</FieldLabel>
              <input
                className="field"
                value={form.state}
                onChange={(e) =>
                  setForm((f) => ({ ...f, state: e.target.value }))
                }
              />
            </label>
            <div className="grid gap-3 md:grid-cols-2">
              <label className="block">
                <FieldLabel required>Phone</FieldLabel>
                <input
                  className="field"
                  value={form.phone}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, phone: e.target.value }))
                  }
                />
              </label>
              <label className="block">
                <FieldLabel>Email</FieldLabel>
                <input
                  className="field"
                  value={form.email}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, email: e.target.value }))
                  }
                />
              </label>
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              <label className="block">
                <FieldLabel>Contact person</FieldLabel>
                <input
                  className="field"
                  value={form.contactPersonName}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      contactPersonName: e.target.value,
                    }))
                  }
                />
              </label>
              <label className="block">
                <FieldLabel>Registered account name</FieldLabel>
                <input
                  className="field"
                  value={form.registeredName}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, registeredName: e.target.value }))
                  }
                  placeholder="Delhivery registered_name (optional)"
                />
              </label>
            </div>
            <label className="inline-flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={form.returnSameAsPickup}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    returnSameAsPickup: e.target.checked,
                  }))
                }
              />
              Return address same as pickup
            </label>
            {!form.returnSameAsPickup ? (
              <div className="grid gap-3 rounded-[10px] border border-line p-3">
                <label className="block">
                  <FieldLabel>Return address</FieldLabel>
                  <input
                    className="field"
                    value={form.returnLine1}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, returnLine1: e.target.value }))
                    }
                  />
                </label>
                <div className="grid gap-3 md:grid-cols-3">
                  <input
                    className="field"
                    placeholder="Return city"
                    value={form.returnCity}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, returnCity: e.target.value }))
                    }
                  />
                  <input
                    className="field"
                    placeholder="Return state"
                    value={form.returnState}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, returnState: e.target.value }))
                    }
                  />
                  <input
                    className="field"
                    placeholder="Return PIN"
                    value={form.returnPincode}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, returnPincode: e.target.value }))
                    }
                  />
                </div>
              </div>
            ) : null}
            <p className="text-[11px] text-muted">
              Only one location ships. Create a second warehouse, move stock
              under Inventory → Transfer, then activate it here.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                loading={busy}
                disabled={!canSave}
                onClick={() => void save()}
              >
                {editingId ? "Save location" : "Create location"}
              </Button>
              {editingId && !form.isActive ? (
                <Button
                  variant="secondary"
                  loading={busy}
                  onClick={() => void activate()}
                >
                  Make active origin
                </Button>
              ) : null}
              <Button
                variant="secondary"
                loading={syncing}
                disabled={!canRegister || !status?.delhiveryTokenConfigured}
                onClick={() => void registerDelhivery()}
              >
                Register on Delhivery
              </Button>
            </div>
            {!status?.delhiveryTokenConfigured ? (
              <p className="text-[11px] text-muted">
                Connect Delhivery under Shipping before registering.
              </p>
            ) : editingId && !canRegister ? (
              <p className="text-[11px] text-muted">
                Pickup name, 6-digit PIN, and a 10-digit phone are required to
                register.
              </p>
            ) : null}
          </div>
        </Panel>
      </div>
      <p className="mt-3 text-xs text-muted">
        Stock levels and warehouse-to-warehouse moves:{" "}
        <a
          href={ROUTES.inventory}
          className="font-medium text-[var(--accent)] hover:underline"
        >
          Inventory →
        </a>
      </p>
    </RequireRole>
  );
}
