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
  heightLabel: "",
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

function displayHeight(m: ApiModelProfile): string {
  if (m.heightLabel?.trim()) return m.heightLabel.trim();
  if (m.heightCm != null) return `${m.heightCm} cm`;
  return "No height";
}

export function ModelsPanel() {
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
      heightLabel:
        m.heightLabel?.trim() ||
        (m.heightCm != null ? `${m.heightCm} cm` : ""),
      contactEmail: m.contactEmail || "",
      contactPhone: m.contactPhone || "",
      customFields: parseCustomFields(m.customFieldsJson),
    });
  }

  async function uploadBlob(blob: Blob) {
    const presign = await consoleApi.presignMedia({
      contentType: "image/jpeg",
      folder: "models",
      filename: `model-${Date.now()}.jpg`,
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
        heightLabel: form.heightLabel.trim() || null,
        heightCm: null as number | null,
        contactEmail: form.contactEmail.trim() || null,
        contactPhone: form.contactPhone.trim() || null,
        customFieldsJson: customFieldsJson.length ? customFieldsJson : null,
      };
      if (editingId) {
        await consoleApi.updateModel(editingId, body);
        toast.success("Model updated");
      } else {
        await consoleApi.createModel(body);
        toast.success("Model created");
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
      title: "Delete model?",
      description: `Remove “${m.name}”? Contact details stay internal; storefront only shows public profile fields.`,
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
    <div className="console-split console-split--action-wide">
      <Panel>
        <PanelHeader
          title="Models"
          info="Reusable profiles for PDP “On model”. Contacts are ops-only."
          actions={
            <Button size="sm" variant="ghost" onClick={startCreate}>
              New
            </Button>
          }
        />
        {loading ? (
          <TableSkeleton rows={4} cols={2} />
        ) : rows.length === 0 ? (
          <p className="text-sm text-muted">No models yet.</p>
        ) : (
          <ul className="divide-y divide-line">
            {rows.map((m) => (
              <li key={m.id}>
                <button
                  type="button"
                  onClick={() => startEdit(m)}
                  className={`flex w-full items-center gap-2.5 py-2.5 text-left first:pt-0 last:pb-0 ${
                    editingId === m.id ? "opacity-100" : "hover:opacity-90"
                  }`}
                >
                  <div className="h-9 w-9 shrink-0 overflow-hidden rounded-md border border-line bg-paper-deep">
                    {m.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={m.imageUrl}
                        alt=""
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <span className="flex h-full w-full items-center justify-center text-[10px] text-muted">
                        {(m.name?.[0] || "M").toUpperCase()}
                      </span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-ink">
                      {m.name}
                    </p>
                    <p className="truncate text-[11px] text-muted">
                      {displayHeight(m)}
                    </p>
                  </div>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel>
        <PanelHeader
          title={editingId ? "Edit model" : "New model"}
          info="Name, height, square photo, optional contacts (internal), and attributes shown on storefront."
          actions={
            editingId ? (
              <Button
                size="sm"
                variant="ghost"
                className="text-[var(--danger)]"
                disabled={busy}
                onClick={() => {
                  const m = rows.find((r) => r.id === editingId);
                  if (m) void remove(m);
                }}
              >
                Delete
              </Button>
            ) : null
          }
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <FieldLabel>Name</FieldLabel>
            <input
              className="field mt-1.5"
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              placeholder="e.g. Ananya"
            />
          </div>
          <div className="sm:col-span-2">
            <FieldLabel>Height</FieldLabel>
            <input
              className="field mt-1.5"
              value={form.heightLabel}
              onChange={(e) =>
                setForm((f) => ({ ...f, heightLabel: e.target.value }))
              }
              placeholder={`172 cm or 5'8"`}
            />
            <p className="mt-1 text-[11px] text-muted">
              Free text as shown on the storefront.
            </p>
          </div>
          <div className="sm:col-span-2">
            <FieldLabel>Photo (square)</FieldLabel>
            <div className="mt-1.5 flex items-start gap-3">
              <div className="h-24 w-24 shrink-0 overflow-hidden rounded-md border border-line bg-paper-deep">
                {form.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={form.imageUrl}
                    alt=""
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <span className="flex h-full w-full items-center justify-center text-xs text-muted">
                    Avatar
                  </span>
                )}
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
            <FieldLabel>Contact email (internal)</FieldLabel>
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
            <FieldLabel>Contact phone (internal)</FieldLabel>
            <input
              className="field mt-1.5"
              value={form.contactPhone}
              onChange={(e) =>
                setForm((f) => ({ ...f, contactPhone: e.target.value }))
              }
              placeholder="+91…"
            />
          </div>
          <div className="sm:col-span-2">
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
                Optional key/value rows shown on storefront (not name or height).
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
          <div className="flex gap-2 pt-1 sm:col-span-2">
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

/** @deprecated */
export const FitRefsPanel = ModelsPanel;
/** @deprecated */
export const ProfilesPanel = ModelsPanel;
