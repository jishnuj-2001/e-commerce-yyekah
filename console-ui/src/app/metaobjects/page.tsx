"use client";

import Link from "next/link";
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
import {
  consoleApi,
  type ApiMetaobject,
  type ApiMetaobjectDefinition,
} from "@/lib/api";

export default function MetaobjectsPage() {
  const toast = useToast();
  const [defs, setDefs] = useState<ApiMetaobjectDefinition[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [newType, setNewType] = useState("");
  const [newLabel, setNewLabel] = useState("");
  const [newFacet, setNewFacet] = useState("");
  const [entryDraft, setEntryDraft] = useState<
    Record<string, { handle: string; title: string }>
  >({});

  async function load() {
    setLoading(true);
    try {
      setDefs(await consoleApi.listMetaobjectDefinitions(true));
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

  async function createDefinition() {
    if (!newType.trim() || !newLabel.trim()) {
      toast.error("Type and label required");
      return;
    }
    setBusy(true);
    try {
      await consoleApi.createMetaobjectDefinition({
        type: newType.trim(),
        label: newLabel.trim(),
        facetKey: newFacet.trim() || null,
        fieldSchema: [
          { key: "note", label: "Note", fieldType: "text" },
        ],
      });
      setNewType("");
      setNewLabel("");
      setNewFacet("");
      toast.success("Definition created");
      await load();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function addEntry(definitionId: string) {
    const draft = entryDraft[definitionId] || { handle: "", title: "" };
    if (!draft.title.trim()) {
      toast.error("Entry title required");
      return;
    }
    setBusy(true);
    try {
      const handle =
        draft.handle.trim() ||
        draft.title
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, "");
      await consoleApi.createMetaobject({
        definitionId,
        handle,
        title: draft.title.trim(),
      });
      setEntryDraft((d) => ({
        ...d,
        [definitionId]: { handle: "", title: "" },
      }));
      toast.success("Entry created");
      await load();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function toggleEntry(e: ApiMetaobject) {
    setBusy(true);
    try {
      await consoleApi.updateMetaobject(e.id, { active: !e.active });
      await load();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <RequireRole roles={["OWNER", "ADMIN"]}>
      <main className="mx-auto max-w-5xl px-6 py-8">
        <PageHeader
          title="Metaobjects"
          description="Shopify-style typed entries used when creating products — instead of flat master-data attributes. Taxonomy (category / seasonal collection) stays separate."
          actions={
            <Link
              href="/catalog"
              className="text-sm text-neutral-600 underline-offset-2 hover:underline"
            >
              ← Catalog
            </Link>
          }
        />

        <Panel className="mt-6">
          <PanelHeader title="New definition" />
          <div className="grid gap-3 p-4 sm:grid-cols-4">
            <div>
              <FieldLabel>Type key</FieldLabel>
              <input
                className="mt-1 w-full rounded-lg border border-neutral-200 px-3 py-2 text-sm"
                placeholder="audience"
                value={newType}
                onChange={(e) => setNewType(e.target.value)}
              />
            </div>
            <div>
              <FieldLabel>Label</FieldLabel>
              <input
                className="mt-1 w-full rounded-lg border border-neutral-200 px-3 py-2 text-sm"
                placeholder="Audience"
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
              />
            </div>
            <div>
              <FieldLabel>Facet key (optional)</FieldLabel>
              <input
                className="mt-1 w-full rounded-lg border border-neutral-200 px-3 py-2 text-sm"
                placeholder="gender"
                value={newFacet}
                onChange={(e) => setNewFacet(e.target.value)}
              />
            </div>
            <div className="flex items-end">
              <Button loading={busy} onClick={() => void createDefinition()}>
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
                    <span className="text-xs text-neutral-500">
                      {def.facetKey ? `facet → ${def.facetKey}` : "no facet"} ·{" "}
                      {def.entries?.length || 0} entries
                    </span>
                  }
                />
                <ul className="divide-y divide-neutral-100">
                  {(def.entries || []).map((e) => (
                    <li
                      key={e.id}
                      className="flex items-center justify-between gap-3 px-4 py-3 text-sm"
                    >
                      <div>
                        <p className="font-medium text-neutral-900">{e.title}</p>
                        <p className="text-xs text-neutral-500">{e.handle}</p>
                      </div>
                      <Button
                        size="sm"
                        variant="secondary"
                        loading={busy}
                        onClick={() => void toggleEntry(e)}
                      >
                        {e.active ? "Disable" : "Enable"}
                      </Button>
                    </li>
                  ))}
                </ul>
                <div className="grid gap-2 border-t border-neutral-100 p-4 sm:grid-cols-3">
                  <input
                    className="rounded-lg border border-neutral-200 px-3 py-2 text-sm"
                    placeholder="Title (e.g. Unisex)"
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
                    className="rounded-lg border border-neutral-200 px-3 py-2 text-sm"
                    placeholder="Handle (optional)"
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
                    loading={busy}
                    onClick={() => void addEntry(def.id)}
                  >
                    Add entry
                  </Button>
                </div>
              </Panel>
            ))}
          </div>
        )}
      </main>
    </RequireRole>
  );
}
