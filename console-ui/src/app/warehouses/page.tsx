"use client";

import { useEffect, useState } from "react";
import { RequireRole } from "@/components/require-role";
import {
  Button,
  FieldLabel,
  PageHeader,
  Panel,
  PanelHeader,
  SoftBadge,
  TableSkeleton,
} from "@/components/ui-kit";
import { SettingsHubShell } from "@/components/ui/settings-hub-shell";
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
  isActive: true,
};

export default function WarehousesPage() {
  const toast = useToast();
  const [rows, setRows] = useState<ApiWarehouse[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);

  async function load() {
    setLoading(true);
    try {
      setRows(await consoleApi.listWarehouses());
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

  function startCreate() {
    setEditingId(null);
    setForm(emptyForm);
  }

  function startEdit(w: ApiWarehouse) {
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
      shiprocketPickupName: w.shiprocketPickupName || "",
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
        shiprocketPickupName: form.shiprocketPickupName || null,
        contactPersonName: form.contactPersonName || null,
        registeredName: form.registeredName || null,
        returnSameAsPickup: form.returnSameAsPickup,
        returnLine1: form.returnSameAsPickup ? null : form.returnLine1 || null,
        returnPincode: form.returnSameAsPickup ? null : form.returnPincode || null,
        returnCity: form.returnSameAsPickup ? null : form.returnCity || null,
        returnState: form.returnSameAsPickup ? null : form.returnState || null,
        isPrimary: form.isPrimary,
        isActive: form.isActive,
      };
      if (editingId) {
        await consoleApi.updateWarehouse(editingId, payload);
        await load();
        toast.success("Warehouse updated");
      } else {
        await consoleApi.createWarehouse({ ...payload, code: form.code });
        await load();
        toast.success("Warehouse created");
        startCreate();
      }
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <RequireRole roles={["OWNER", "ADMIN"]} permission="settings.store">
      <PageHeader
        eyebrow="Settings"
        title="Locations"
        description="Fulfillment origins for inventory and shipping. Delhivery location keys live here."
        actions={
          <Button size="sm" onClick={startCreate}>
            Add location
          </Button>
        }
      />

      <SettingsHubShell active="locations">
      <div className="console-split console-split--action-wide">
        <Panel flush>
          {loading ? (
            <TableSkeleton rows={4} />
          ) : (
            <table className="console-table">
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Name</th>
                  <th>City</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map((w) => (
                  <tr
                    key={w.id}
                    className={
                      editingId === w.id
                        ? "bg-[rgba(196,92,62,0.06)]"
                        : undefined
                    }
                  >
                    <td className="font-mono text-[11px]">
                      <span className="inline-flex flex-wrap items-center gap-1">
                        {w.code}
                        {w.isPrimary ? (
                          <SoftBadge tone="terracotta">Primary</SoftBadge>
                        ) : null}
                        {!w.isActive ? <SoftBadge>Off</SoftBadge> : null}
                      </span>
                    </td>
                    <td className="text-sm">{w.name}</td>
                    <td className="text-muted text-sm">{w.city}</td>
                    <td className="text-right">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => startEdit(w)}
                      >
                        Edit
                      </Button>
                    </td>
                  </tr>
                ))}
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="!py-8 text-center text-muted">
                      No warehouses yet.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          )}
        </Panel>

        <Panel>
          <PanelHeader
            title={editingId ? "Edit warehouse" : "New warehouse"}
            description="Location key and pincode must match Delhivery ClientWarehouse exactly."
          />
          <div className="grid gap-3">
            {!editingId ? (
              <label className="block">
                <FieldLabel>Code</FieldLabel>
                <input
                  className="field"
                  value={form.code}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, code: e.target.value }))
                  }
                  placeholder="BLR-02"
                />
              </label>
            ) : null}
            <label className="block">
              <FieldLabel>Name</FieldLabel>
              <input
                className="field"
                value={form.name}
                onChange={(e) =>
                  setForm((f) => ({ ...f, name: e.target.value }))
                }
              />
            </label>

            <div className="rounded-[10px] border border-[var(--accent)]/35 bg-[rgba(196,92,62,0.06)] p-3">
              <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-[var(--accent)]">
                Delhivery matching
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block sm:col-span-2">
                  <FieldLabel>Delhivery location key</FieldLabel>
                  <input
                    className="field border-[var(--accent)]/40 font-medium"
                    value={form.shiprocketPickupName}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        shiprocketPickupName: e.target.value,
                      }))
                    }
                    placeholder="Must match ClientWarehouse name"
                  />
                  <p className="mt-1 text-[11px] text-muted">
                    Must match Delhivery ClientWarehouse exactly (case-sensitive,
                    spaces preserved).
                  </p>
                </label>
                <label className="block">
                  <FieldLabel>Pincode</FieldLabel>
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
                <FieldLabel>Phone</FieldLabel>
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
                <FieldLabel>Registered business name (optional)</FieldLabel>
                <input
                  className="field"
                  value={form.registeredName}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, registeredName: e.target.value }))
                  }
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
              <div className="grid gap-3 border border-line p-3">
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
            <div className="flex flex-wrap gap-4 text-sm">
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={form.isPrimary}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, isPrimary: e.target.checked }))
                  }
                />
                Primary
              </label>
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, isActive: e.target.checked }))
                  }
                />
                Active
              </label>
            </div>
            <Button loading={busy} onClick={() => void save()}>
              {editingId ? "Save location" : "Create location"}
            </Button>
          </div>
        </Panel>
      </div>
      <p className="mt-3 text-xs text-muted">
        Stock levels by location:{" "}
        <a href={ROUTES.inventory} className="font-medium text-[var(--accent)] hover:underline">
          Inventory →
        </a>
      </p>
      </SettingsHubShell>
    </RequireRole>
  );
}
