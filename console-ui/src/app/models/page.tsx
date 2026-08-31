"use client";

import { useEffect, useState } from "react";
import { RequireRole } from "@/components/require-role";
import {
  Button,
  FieldLabel,
  PageHeader,
  Panel,
  PanelHeader,
  TableSkeleton,
} from "@/components/ui-kit";
import { useToast } from "@/components/toast";
import { useConfirm } from "@/components/confirm-dialog";
import { consoleApi, type ApiModelProfile } from "@/lib/api";

const emptyForm = {
  name: "",
  imageUrl: "",
  description: "",
  badgeLabel: "",
  presentation: "female",
  heightCm: "",
  chest: "",
  waist: "",
  hips: "",
  notes: "",
};

export default function ModelsPage() {
  const toast = useToast();
  const confirm = useConfirm();
  const [rows, setRows] = useState<ApiModelProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);

  async function load() {
    setLoading(true);
    try {
      setRows(await consoleApi.listModels());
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

  function startEdit(m: ApiModelProfile) {
    setEditingId(m.id);
    const profile = (m.profileJson || {}) as Record<string, string>;
    setForm({
      name: m.name,
      imageUrl: m.imageUrl || "",
      description: m.description || "",
      badgeLabel: m.badgeLabel || "",
      presentation: m.presentation || "female",
      heightCm: m.heightCm != null ? String(m.heightCm) : "",
      chest: profile.chest || "",
      waist: profile.waist || "",
      hips: profile.hips || "",
      notes: profile.notes || "",
    });
  }

  async function save() {
    if (!form.name.trim()) {
      toast.error("Name is required");
      return;
    }
    setBusy(true);
    try {
      const payload = {
        name: form.name.trim(),
        imageUrl: form.imageUrl.trim() || null,
        description: form.description.trim() || null,
        badgeLabel: form.badgeLabel.trim() || null,
        presentation: form.presentation.trim() || null,
        heightCm: form.heightCm.trim() ? Number(form.heightCm) : null,
        profileJson: {
          chest: form.chest.trim() || undefined,
          waist: form.waist.trim() || undefined,
          hips: form.hips.trim() || undefined,
          notes: form.notes.trim() || undefined,
        },
      };
      if (editingId) {
        await consoleApi.updateModel(editingId, payload);
        toast.success("Model updated");
      } else {
        await consoleApi.createModel(payload);
        toast.success("Model created");
      }
      setEditingId(null);
      setForm(emptyForm);
      await load();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    const ok = await confirm({
      title: "Delete model?",
      description: "Removes this profile from products that reference it.",
    });
    if (!ok) return;
    setBusy(true);
    try {
      await consoleApi.deleteModel(id);
      toast.success("Deleted");
      await load();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <RequireRole roles={["OWNER", "ADMIN"]}>
      <main className="mx-auto max-w-5xl px-6 py-8">
        <PageHeader
          title="Models"
          description="Lookbook profiles — presentation (male/female), height, and measurements for PDP fit confidence. Pair unisex products with male image first, female second."
          actions={
            <Button size="sm" onClick={startCreate}>
              New model
            </Button>
          }
        />

        <Panel className="mt-6">
          <PanelHeader title={editingId ? "Edit model" : "New model"} />
          <div className="grid gap-3 p-4 sm:grid-cols-2">
            <div>
              <FieldLabel>Name</FieldLabel>
              <input
                className="mt-1 w-full rounded-lg border border-neutral-200 px-3 py-2 text-sm"
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              />
            </div>
            <div>
              <FieldLabel>Presentation</FieldLabel>
              <select
                className="mt-1 w-full rounded-lg border border-neutral-200 px-3 py-2 text-sm"
                value={form.presentation}
                onChange={(e) =>
                  setForm((f) => ({ ...f, presentation: e.target.value }))
                }
              >
                <option value="male">Male</option>
                <option value="female">Female</option>
                <option value="unisex">Unisex</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <FieldLabel>Image URL</FieldLabel>
              <input
                className="mt-1 w-full rounded-lg border border-neutral-200 px-3 py-2 text-sm"
                value={form.imageUrl}
                onChange={(e) =>
                  setForm((f) => ({ ...f, imageUrl: e.target.value }))
                }
              />
            </div>
            <div>
              <FieldLabel>Height (cm)</FieldLabel>
              <input
                className="mt-1 w-full rounded-lg border border-neutral-200 px-3 py-2 text-sm"
                value={form.heightCm}
                onChange={(e) =>
                  setForm((f) => ({ ...f, heightCm: e.target.value }))
                }
              />
            </div>
            <div>
              <FieldLabel>Badge label</FieldLabel>
              <input
                className="mt-1 w-full rounded-lg border border-neutral-200 px-3 py-2 text-sm"
                value={form.badgeLabel}
                onChange={(e) =>
                  setForm((f) => ({ ...f, badgeLabel: e.target.value }))
                }
              />
            </div>
            <div>
              <FieldLabel>Chest</FieldLabel>
              <input
                className="mt-1 w-full rounded-lg border border-neutral-200 px-3 py-2 text-sm"
                value={form.chest}
                onChange={(e) =>
                  setForm((f) => ({ ...f, chest: e.target.value }))
                }
              />
            </div>
            <div>
              <FieldLabel>Waist</FieldLabel>
              <input
                className="mt-1 w-full rounded-lg border border-neutral-200 px-3 py-2 text-sm"
                value={form.waist}
                onChange={(e) =>
                  setForm((f) => ({ ...f, waist: e.target.value }))
                }
              />
            </div>
            <div>
              <FieldLabel>Hips</FieldLabel>
              <input
                className="mt-1 w-full rounded-lg border border-neutral-200 px-3 py-2 text-sm"
                value={form.hips}
                onChange={(e) =>
                  setForm((f) => ({ ...f, hips: e.target.value }))
                }
              />
            </div>
            <div className="sm:col-span-2">
              <FieldLabel>Description</FieldLabel>
              <textarea
                className="mt-1 w-full rounded-lg border border-neutral-200 px-3 py-2 text-sm"
                rows={2}
                value={form.description}
                onChange={(e) =>
                  setForm((f) => ({ ...f, description: e.target.value }))
                }
              />
            </div>
            <div className="sm:col-span-2">
              <FieldLabel>Notes</FieldLabel>
              <input
                className="mt-1 w-full rounded-lg border border-neutral-200 px-3 py-2 text-sm"
                value={form.notes}
                onChange={(e) =>
                  setForm((f) => ({ ...f, notes: e.target.value }))
                }
              />
            </div>
            <div className="flex gap-2 sm:col-span-2">
              <Button loading={busy} onClick={() => void save()}>
                {editingId ? "Save" : "Create"}
              </Button>
              {editingId ? (
                <Button
                  variant="secondary"
                  onClick={() => {
                    setEditingId(null);
                    setForm(emptyForm);
                  }}
                >
                  Cancel
                </Button>
              ) : null}
            </div>
          </div>
        </Panel>

        {loading ? (
          <div className="mt-8">
            <TableSkeleton rows={4} />
          </div>
        ) : (
          <ul className="mt-8 divide-y divide-neutral-100 border border-neutral-200">
            {rows.map((m) => (
              <li
                key={m.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
              >
                <div>
                  <p className="font-medium text-neutral-900">
                    {m.name}
                    {m.presentation ? (
                      <span className="ml-2 text-xs font-normal uppercase tracking-wide text-neutral-400">
                        {m.presentation}
                      </span>
                    ) : null}
                  </p>
                  <p className="text-sm text-neutral-500">
                    {m.heightCm ? `${m.heightCm} cm` : "—"}
                    {m.badgeLabel ? ` · ${m.badgeLabel}` : ""}
                    {m._count?.products != null
                      ? ` · ${m._count.products} products`
                      : ""}
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => startEdit(m)}
                  >
                    Edit
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={busy}
                    onClick={() => void remove(m.id)}
                  >
                    Delete
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </main>
    </RequireRole>
  );
}
