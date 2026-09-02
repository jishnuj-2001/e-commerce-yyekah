"use client";

import { useEffect, useState } from "react";
import {
  Button,
  FieldLabel,
  Panel,
  PanelHeader,
  TableSkeleton,
} from "@/components/ui-kit";
import { useToast } from "@/components/toast";
import { useConfirm } from "@/components/confirm-dialog";
import { ImageCropModal } from "@/components/image-crop-modal";
import { consoleApi, type ApiModelProfile } from "@/lib/api";

type CustomFieldRow = { key: string; value: string };

const emptyForm = {
  name: "",
  imageUrl: "",
  heightCm: "",
  contactEmail: "",
  contactPhone: "",
  customFields: [] as CustomFieldRow[],
};

function parseCustomFields(raw: unknown): CustomFieldRow[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((r): r is Record<string, unknown> => !!r && typeof r === "object")
    .map((r) => ({
      key: typeof r.key === "string" ? r.key : "",
      value: typeof r.value === "string" ? r.value : String(r.value ?? ""),
    }))
    .filter((r) => r.key || r.value);
}

export function FitRefsPanel() {
  const toast = useToast();
  const confirm = useConfirm();
  const [rows, setRows] = useState<ApiModelProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [cropOpen, setCropOpen] = useState(false);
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
    setForm({
      name: m.name,
      imageUrl: m.imageUrl || "",
      heightCm: m.heightCm != null ? String(m.heightCm) : "",
      contactEmail: m.contactEmail || "",
      contactPhone: m.contactPhone || "",
      customFields: parseCustomFields(m.customFieldsJson),
    });
  }

  async function uploadBlob(blob: Blob) {
    const presign = await consoleApi.presignMedia({
      contentType: "image/jpeg",
      folder: "models",
      filename: `fit-ref-${Date.now()}.jpg`,
    });
    if (!presign.uploadUrl) throw new Error("Upload URL missing");
    const put = await fetch(presign.uploadUrl, {
      method: "PUT",
      headers: { "Content-Type": "image/jpeg" },
      body: blob,
    });
    if (!put.ok) throw new Error("Upload failed");
    return presign.publicUrl;
  }

  async function save() {
    if (!form.name.trim()) {
      toast.error("Name is required");
      return;
    }
    setBusy(true);
    try {
      const customFieldsJson = form.customFields
        .map((r) => ({
          key: r.key.trim(),
          value: r.value.trim(),
        }))
        .filter((r) => r.key.length > 0);
      const body = {
        name: form.name.trim(),
        imageUrl: form.imageUrl.trim() || null,
        heightCm: form.heightCm.trim()
          ? Math.round(Number(form.heightCm))
          : null,
        contactEmail: form.contactEmail.trim() || null,
        contactPhone: form.contactPhone.trim() || null,
        customFieldsJson: customFieldsJson.length ? customFieldsJson : null,
      };
      if (editingId) {
        await consoleApi.updateModel(editingId, body);
        toast.success("Fit ref updated");
      } else {
        await consoleApi.createModel(body);
        toast.success("Fit ref created");
      }
      startCreate();
      await load();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(m: ApiModelProfile) {
    const ok = await confirm({
      title: "Delete fit ref?",
      description: `Remove “${m.name}”? This is ops-only and not shown on the storefront.`,
      confirmLabel: "Delete",
      tone: "danger",
    });
    if (!ok) return;
    setBusy(true);
    try {
      await consoleApi.deleteModel(m.id);
      toast.success("Deleted");
      if (editingId === m.id) startCreate();
      await load();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(280px,360px)]">
      <Panel>
        <PanelHeader
          title="Fit refs"
          info="Ops-only reference people for sizing. Not shown on the storefront."
          actions={
            <Button size="sm" variant="ghost" onClick={startCreate}>
              New
            </Button>
          }
        />
        {loading ? (
          <TableSkeleton rows={4} cols={3} />
        ) : rows.length === 0 ? (
          <p className="text-sm text-muted">No fit refs yet.</p>
        ) : (
          <ul className="divide-y divide-line">
            {rows.map((m) => (
              <li
                key={m.id}
                className="flex items-center gap-3 py-3 first:pt-0 last:pb-0"
              >
                <div className="h-12 w-12 shrink-0 overflow-hidden rounded-md border border-line bg-paper-deep">
                  {m.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={m.imageUrl}
                      alt=""
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <span className="flex h-full w-full items-center justify-center text-[11px] text-muted">
                      —
                    </span>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-ink">
                    {m.name}
                  </p>
                  <p className="text-[11px] text-muted">
                    {m.heightCm != null ? `${m.heightCm} cm` : "No height"}
                    {m.contactEmail || m.contactPhone
                      ? ` · ${[m.contactEmail, m.contactPhone].filter(Boolean).join(" · ")}`
                      : ""}
                  </p>
                </div>
                <div className="flex shrink-0 gap-1">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => startEdit(m)}
                  >
                    Edit
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-[var(--danger)]"
                    disabled={busy}
                    onClick={() => void remove(m)}
                  >
                    Delete
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel>
        <PanelHeader
          title={editingId ? "Edit fit ref" : "New fit ref"}
          info="Name, height, square photo, optional contacts, and custom attributes."
        />
        <div className="space-y-4">
          <div>
            <FieldLabel>Name</FieldLabel>
            <input
              className="field mt-1.5"
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              placeholder="e.g. Ananya"
            />
          </div>
          <div>
            <FieldLabel>Height (cm)</FieldLabel>
            <input
              className="field mt-1.5"
              inputMode="numeric"
              value={form.heightCm}
              onChange={(e) =>
                setForm((f) => ({ ...f, heightCm: e.target.value }))
              }
              placeholder="168"
            />
          </div>
          <div>
            <FieldLabel>Photo (square)</FieldLabel>
            <div className="mt-1.5 flex items-start gap-3">
              <div className="h-20 w-20 shrink-0 overflow-hidden rounded-md border border-line bg-paper-deep">
                {form.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={form.imageUrl}
                    alt=""
                    className="h-full w-full object-cover"
                  />
                ) : null}
              </div>
              <div className="flex flex-col gap-1.5">
                <Button
                  size="sm"
                  type="button"
                  onClick={() => setCropOpen(true)}
                >
                  Upload & crop
                </Button>
                {form.imageUrl ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    type="button"
                    onClick={() => setForm((f) => ({ ...f, imageUrl: "" }))}
                  >
                    Remove
                  </Button>
                ) : null}
              </div>
            </div>
          </div>
          <div>
            <FieldLabel>Contact email (optional)</FieldLabel>
            <input
              className="field mt-1.5"
              type="email"
              value={form.contactEmail}
              onChange={(e) =>
                setForm((f) => ({ ...f, contactEmail: e.target.value }))
              }
              placeholder="talent@example.com"
            />
          </div>
          <div>
            <FieldLabel>Contact phone (optional)</FieldLabel>
            <input
              className="field mt-1.5"
              value={form.contactPhone}
              onChange={(e) =>
                setForm((f) => ({ ...f, contactPhone: e.target.value }))
              }
              placeholder="+91…"
            />
          </div>
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <FieldLabel>Custom attributes</FieldLabel>
              <Button
                size="sm"
                variant="ghost"
                type="button"
                onClick={() =>
                  setForm((f) => ({
                    ...f,
                    customFields: [...f.customFields, { key: "", value: "" }],
                  }))
                }
              >
                Add
              </Button>
            </div>
            {form.customFields.length === 0 ? (
              <p className="text-[11px] text-muted">
                Optional key/value rows (not name or height).
              </p>
            ) : (
              <div className="space-y-2">
                {form.customFields.map((row, i) => (
                  <div key={i} className="flex gap-2">
                    <input
                      className="field flex-1"
                      placeholder="Key"
                      value={row.key}
                      onChange={(e) => {
                        const key = e.target.value;
                        setForm((f) => ({
                          ...f,
                          customFields: f.customFields.map((r, j) =>
                            j === i ? { ...r, key } : r,
                          ),
                        }));
                      }}
                    />
                    <input
                      className="field flex-1"
                      placeholder="Value"
                      value={row.value}
                      onChange={(e) => {
                        const value = e.target.value;
                        setForm((f) => ({
                          ...f,
                          customFields: f.customFields.map((r, j) =>
                            j === i ? { ...r, value } : r,
                          ),
                        }));
                      }}
                    />
                    <Button
                      size="sm"
                      variant="ghost"
                      type="button"
                      onClick={() =>
                        setForm((f) => ({
                          ...f,
                          customFields: f.customFields.filter(
                            (_, j) => j !== i,
                          ),
                        }))
                      }
                    >
                      ×
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
          <div className="flex gap-2 pt-1">
            <Button loading={busy} onClick={() => void save()}>
              {editingId ? "Save" : "Create"}
            </Button>
            {editingId ? (
              <Button variant="ghost" onClick={startCreate}>
                Cancel
              </Button>
            ) : null}
          </div>
        </div>
      </Panel>

      {cropOpen ? (
        <ImageCropModal
          defaultAspectId="1-1"
          lockAspect
          onCancel={() => setCropOpen(false)}
          onCropped={async (blob) => {
            try {
              const url = await uploadBlob(blob);
              setForm((f) => ({ ...f, imageUrl: url }));
              toast.success("Photo uploaded");
            } catch (e) {
              toast.error((e as Error).message);
            }
          }}
          onComplete={() => setCropOpen(false)}
        />
      ) : null}
    </div>
  );
}

/** @deprecated use FitRefsPanel */
export const ProfilesPanel = FitRefsPanel;
export const ModelsPanel = FitRefsPanel;
