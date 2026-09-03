"use client";

import { useEffect, useState } from "react";
import {
  Button,
  FieldLabel,
  Panel,
  PanelHeader,
  SoftBadge,
  TableSkeleton,
} from "@/components/ui-kit";
import { useToast } from "@/components/toast";
import { useConfirm } from "@/components/confirm-dialog";
import { consoleApi, type ApiBadgeDef } from "@/lib/api";

const emptyForm = {
  label: "",
  iconUrl: "",
  sortOrder: "0",
  active: true,
};

export function BadgesPanel() {
  const toast = useToast();
  const confirm = useConfirm();
  const [rows, setRows] = useState<ApiBadgeDef[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);

  async function load() {
    setLoading(true);
    try {
      setRows(await consoleApi.listBadges());
    } catch (e) {
      toast.error({
        title: "Could not load craft badges",
        message: (e as Error).message,
      });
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

  function startEdit(b: ApiBadgeDef) {
    setEditingId(b.id);
    setForm({
      label: b.label,
      iconUrl: b.iconUrl || "",
      sortOrder: String(b.sortOrder ?? 0),
      active: b.active,
    });
  }

  async function save() {
    if (!form.label.trim()) {
      toast.error({
        title: "Label required",
        message: "Craft badges only need a display label.",
      });
      return;
    }
    setBusy(true);
    try {
      const payload = {
        label: form.label.trim(),
        iconUrl: form.iconUrl.trim() || null,
        sortOrder: Number(form.sortOrder) || 0,
        active: form.active,
      };
      if (editingId) {
        await consoleApi.updateBadge(editingId, payload);
        toast.success({
          title: "Craft updated",
          message: `“${payload.label}” saved.`,
        });
      } else {
        await consoleApi.createBadge(payload);
        toast.success({
          title: "Craft created",
          message: `“${payload.label}” is ready to attach on products.`,
        });
        startCreate();
      }
      await load();
    } catch (e) {
      toast.error({
        title: "Could not save craft",
        message: (e as Error).message,
      });
    } finally {
      setBusy(false);
    }
  }

  async function remove(b: ApiBadgeDef) {
    const ok = await confirm({
      title: `Delete craft “${b.label}”?`,
      description: "It will be unlinked from all products.",
      confirmLabel: "Delete",
      tone: "danger",
    });
    if (!ok) return;
    setBusy(true);
    try {
      await consoleApi.deleteBadge(b.id);
      if (editingId === b.id) startCreate();
      await load();
      toast.success({
        title: "Craft deleted",
        message: `“${b.label}” removed.`,
      });
    } catch (e) {
      toast.error({
        title: "Could not delete craft",
        message: (e as Error).message,
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="mb-4 flex justify-end">
        <Button size="sm" variant="secondary" onClick={startCreate}>
          New craft
        </Button>
      </div>
      <div className="console-split console-split--action-wide">
        <Panel flush>
          {loading ? (
            <TableSkeleton rows={5} />
          ) : (
            <table className="console-table">
              <thead>
                <tr>
                  <th>Label</th>
                  <th>Order</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map((b) => (
                  <tr key={b.id}>
                    <td className="font-medium text-ink">{b.label}</td>
                    <td className="text-muted">{b.sortOrder}</td>
                    <td>
                      {b.active ? (
                        <SoftBadge tone="olive">Active</SoftBadge>
                      ) : (
                        <SoftBadge>Inactive</SoftBadge>
                      )}
                    </td>
                    <td className="text-right">
                      <div className="flex justify-end gap-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => startEdit(b)}
                        >
                          Edit
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => void remove(b)}
                        >
                          Delete
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="!py-8 text-center text-muted">
                      No craft labels yet.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          )}
        </Panel>

        <Panel>
          <PanelHeader
            title={editingId ? "Edit craft" : "New craft"}
            description="Label only — used on the PDP and as a shop filter."
          />
          <div className="grid gap-3">
            <label className="block">
              <FieldLabel>Label</FieldLabel>
              <input
                className="field"
                value={form.label}
                onChange={(e) =>
                  setForm((f) => ({ ...f, label: e.target.value }))
                }
                placeholder="e.g. Handloom"
              />
            </label>
            <label className="block">
              <FieldLabel>Icon URL (optional)</FieldLabel>
              <input
                className="field"
                value={form.iconUrl}
                onChange={(e) =>
                  setForm((f) => ({ ...f, iconUrl: e.target.value }))
                }
              />
            </label>
            <label className="block">
              <FieldLabel>Sort order</FieldLabel>
              <input
                className="field"
                type="number"
                value={form.sortOrder}
                onChange={(e) =>
                  setForm((f) => ({ ...f, sortOrder: e.target.value }))
                }
              />
            </label>
            <label className="flex items-center gap-2 text-sm text-ink">
              <input
                type="checkbox"
                checked={form.active}
                onChange={(e) =>
                  setForm((f) => ({ ...f, active: e.target.checked }))
                }
              />
              Active
            </label>
            <div className="sticky-save">
              <Button loading={busy} onClick={() => void save()}>
                {editingId ? "Save craft" : "Create craft"}
              </Button>
            </div>
          </div>
        </Panel>
      </div>
    </>
  );
}
