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
import {
  consoleApi,
  type ApiMetaobject,
  type ApiMetaobjectDefinition,
} from "@/lib/api";

export function MetaobjectsPanel() {
  const toast = useToast();
  const [defs, setDefs] = useState<ApiMetaobjectDefinition[]>([]);
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState<string | null>(null);
  const [newType, setNewType] = useState("");
  const [newLabel, setNewLabel] = useState("");
  const [newFacet, setNewFacet] = useState("");
  const [entryDraft, setEntryDraft] = useState<
    Record<string, { handle: string; title: string }>
  >({});
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState({ handle: "", title: "" });

  async function load() {
    setLoading(true);
    try {
      await consoleApi.ensureMetaobjectDefinitions().catch(() => undefined);
      setDefs(await consoleApi.listMetaobjectDefinitions(true));
    } catch (e) {
      toast.error({
        title: "Could not load metadata",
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

  async function createDefinition() {
    if (!newType.trim() || !newLabel.trim()) {
      toast.error({
        title: "Type and label required",
        message: "Use a type key like audience and a display label.",
      });
      return;
    }
    setPending("create-def");
    try {
      await consoleApi.createMetaobjectDefinition({
        type: newType.trim(),
        label: newLabel.trim(),
        facetKey: newFacet.trim() || null,
        fieldSchema: [{ key: "note", label: "Note", fieldType: "text" }],
      });
      setNewType("");
      setNewLabel("");
      setNewFacet("");
      toast.success({
        title: "Metadata type created",
        message: `“${newLabel.trim()}” is ready for product details.`,
      });
      await load();
    } catch (e) {
      toast.error({
        title: "Could not create type",
        message: (e as Error).message,
      });
    } finally {
      setPending(null);
    }
  }

  async function addEntry(definitionId: string) {
    const draft = entryDraft[definitionId] || { handle: "", title: "" };
    if (!draft.title.trim()) {
      toast.error({
        title: "Entry title required",
        message: "Give the metadata entry a display name.",
      });
      return;
    }
    setPending(`add:${definitionId}`);
    try {
      const handle = slugHandle(draft.title, draft.handle);
      await consoleApi.createMetaobject({
        definitionId,
        handle,
        title: draft.title.trim(),
      });
      setEntryDraft((d) => ({
        ...d,
        [definitionId]: { handle: "", title: "" },
      }));
      toast.success({
        title: "Entry created",
        message: `“${draft.title.trim()}” can be linked on products.`,
      });
      await load();
    } catch (e) {
      toast.error({
        title: "Could not create entry",
        message: (e as Error).message,
      });
    } finally {
      setPending(null);
    }
  }

  async function toggleEntry(e: ApiMetaobject) {
    setPending(`toggle:${e.id}`);
    try {
      await consoleApi.updateMetaobject(e.id, { active: !e.active });
      await load();
    } catch (err) {
      toast.error({
        title: "Could not update entry",
        message: (err as Error).message,
      });
    } finally {
      setPending(null);
    }
  }

  function startEdit(e: ApiMetaobject) {
    setEditingId(e.id);
    setEditDraft({ handle: e.handle, title: e.title });
  }

  async function saveEdit(id: string) {
    if (!editDraft.title.trim()) {
      toast.error({
        title: "Title required",
        message: "Give the entry a display name.",
      });
      return;
    }
    setPending(`save:${id}`);
    try {
      await consoleApi.updateMetaobject(id, {
        title: editDraft.title.trim(),
        handle: editDraft.handle.trim() || undefined,
      });
      setEditingId(null);
      toast.success({ title: "Entry updated", message: editDraft.title.trim() });
      await load();
    } catch (err) {
      toast.error({
        title: "Could not update entry",
        message: (err as Error).message,
      });
    } finally {
      setPending(null);
    }
  }

  async function removeEntry(e: ApiMetaobject) {
    if (
      !window.confirm(
        `Delete “${e.title}”? Products linked to this entry will lose the link.`,
      )
    ) {
      return;
    }
    setPending(`delete:${e.id}`);
    try {
      await consoleApi.deleteMetaobject(e.id);
      if (editingId === e.id) setEditingId(null);
      toast.success({ title: "Entry deleted", message: e.title });
      await load();
    } catch (err) {
      toast.error({
        title: "Could not delete entry",
        message: (err as Error).message,
      });
    } finally {
      setPending(null);
    }
  }

  function slugHandle(title: string, handle?: string) {
    const raw = handle?.trim() || title.trim();
    return raw
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
  }

  return (
    <>
      <Panel className="mt-2">
        <PanelHeader
          title="New metadata type"
          description="Required types (Audience, Fit, Fabric, Craft, Models) are seeded automatically. Each entry has a Title (display name) and Handle (stable slug for filters and APIs — e.g. title “One size”, handle one-size)."
        />
        <div className="grid gap-3 p-4 sm:grid-cols-4">
          <div>
            <FieldLabel>Type key</FieldLabel>
            <input
              className="field mt-1"
              placeholder="audience"
              value={newType}
              onChange={(e) => setNewType(e.target.value)}
            />
          </div>
          <div>
            <FieldLabel>Label</FieldLabel>
            <input
              className="field mt-1"
              placeholder="Audience"
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
            />
          </div>
          <div>
            <FieldLabel>Facet key (shop filter)</FieldLabel>
            <input
              className="field mt-1"
              placeholder="audience"
              value={newFacet}
              onChange={(e) => setNewFacet(e.target.value)}
            />
          </div>
          <div className="flex items-end">
            <Button
              loading={pending === "create-def"}
              onClick={() => void createDefinition()}
            >
              Create type
            </Button>
          </div>
        </div>
      </Panel>

      {loading ? (
        <div className="mt-8">
          <TableSkeleton rows={4} />
        </div>
      ) : (
        <div className="mt-8 space-y-6">
          {defs.map((def) => (
            <Panel key={def.id}>
              <PanelHeader
                title={`${def.label} · ${def.type}`}
                actions={
                  <span className="text-xs text-muted">
                    {def.facetKey ? `filter → ${def.facetKey}` : "no filter"} ·{" "}
                    {def.entries?.length || 0} entries
                  </span>
                }
              />
              <ul className="divide-y divide-line">
                {(def.entries || []).map((e) => (
                  <li key={e.id} className="px-4 py-3 text-sm">
                    {editingId === e.id ? (
                      <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto_auto]">
                        <input
                          className="field"
                          placeholder="Title"
                          value={editDraft.title}
                          onChange={(ev) =>
                            setEditDraft((d) => ({
                              ...d,
                              title: ev.target.value,
                            }))
                          }
                        />
                        <input
                          className="field font-mono text-xs"
                          placeholder="Handle"
                          value={editDraft.handle}
                          onChange={(ev) =>
                            setEditDraft((d) => ({
                              ...d,
                              handle: ev.target.value,
                            }))
                          }
                        />
                        <Button
                          size="sm"
                          loading={pending === `save:${e.id}`}
                          onClick={() => void saveEdit(e.id)}
                        >
                          Save
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => setEditingId(null)}
                        >
                          Cancel
                        </Button>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <p className="font-medium text-ink">{e.title}</p>
                          <p className="font-mono text-xs text-muted">
                            {e.handle}
                            {!e.active ? " · disabled" : ""}
                          </p>
                        </div>
                        <div className="flex shrink-0 flex-wrap gap-2">
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => startEdit(e)}
                          >
                            Edit
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            loading={pending === `toggle:${e.id}`}
                            onClick={() => void toggleEntry(e)}
                          >
                            {e.active ? "Disable" : "Enable"}
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            loading={pending === `delete:${e.id}`}
                            onClick={() => void removeEntry(e)}
                          >
                            Delete
                          </Button>
                        </div>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
              <div className="grid gap-2 border-t border-line p-4 sm:grid-cols-3">
                <input
                  className="field"
                  placeholder="Title (e.g. One size)"
                  value={entryDraft[def.id]?.title || ""}
                  onChange={(e) =>
                    setEntryDraft((d) => ({
                      ...d,
                      [def.id]: {
                        handle: d[def.id]?.handle || "",
                        title: e.target.value,
                      },
                    }))
                  }
                />
                <input
                  className="field font-mono text-xs"
                  placeholder="Handle (optional, e.g. one-size)"
                  value={entryDraft[def.id]?.handle || ""}
                  onChange={(e) =>
                    setEntryDraft((d) => ({
                      ...d,
                      [def.id]: {
                        title: d[def.id]?.title || "",
                        handle: e.target.value,
                      },
                    }))
                  }
                />
                <Button
                  loading={pending === `add:${def.id}`}
                  onClick={() => void addEntry(def.id)}
                >
                  Add entry
                </Button>
              </div>
            </Panel>
          ))}
        </div>
      )}
    </>
  );
}
