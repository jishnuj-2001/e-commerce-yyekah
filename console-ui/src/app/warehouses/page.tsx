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
    <RequireRole roles={["OWNER", "ADMIN", "OPS"]}>
      <PageHeader
        eyebrow="Operations"
        title="Warehouses"
        description="Pickup locations and stock homes. Primary warehouse is the default for goods-in."
        actions={
          <Button size="sm" variant="secondary" onClick={startCreate}>
            New warehouse
          </Button>
        }
      />

      <div className="console-split">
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
                  <th>Flags</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map((w) => (
                  <tr key={w.id}>
                    <td className="font-mono text-[11px]">{w.code}</td>
                    <td>{w.name}</td>
                    <td className="text-muted">
                      {w.city} · {w.pincode}
                    </td>
                    <td>
                      <div className="flex flex-wrap gap-1">
                        {w.isPrimary ? (
                          <SoftBadge tone="terracotta">Primary</SoftBadge>
                        ) : null}
                        {!w.isActive ? (
                          <SoftBadge>Inactive</SoftBadge>
                        ) : null}
                      </div>
                    </td>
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
                    <td colSpan={5} className="!py-8 text-center text-muted">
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
            description="Shiprocket pickup name is used by the simulator / live provider."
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
            <div className="grid gap-3 md:grid-cols-3">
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
              <label className="block">
                <FieldLabel>Pincode</FieldLabel>
                <input
                  className="field"
                  value={form.pincode}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, pincode: e.target.value }))
                  }
                />
              </label>
            </div>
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
                <FieldLabel>Shiprocket pickup name</FieldLabel>
                <input
                  className="field"
                  value={form.shiprocketPickupName}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      shiprocketPickupName: e.target.value,
                    }))
                  }
                />
              </label>
            </div>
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
              {editingId ? "Save warehouse" : "Create warehouse"}
            </Button>
          </div>
        </Panel>
      </div>
    </RequireRole>
  );
}
