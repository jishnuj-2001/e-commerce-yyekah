"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams, usePathname } from "next/navigation";
import { RequireRole } from "@/components/require-role";
import { Button, FieldLabel, Panel, PanelHeader } from "@/components/ui-kit";
import { useToast } from "@/components/toast";
import { useConfirm } from "@/components/confirm-dialog";
import { S3ImageField } from "@/components/s3-image-field";
import { CollectionProductPicker } from "@/components/collection-product-picker";
import { CsvImportImageGaps } from "@/components/csv-import-image-gaps";
import { CollectionSectionInspector } from "@/components/collection-section-inspector";
import { CollectionEditorTopbar } from "@/components/collection-editor-topbar";
import {
  CollectionPageRail,
  CollectionTemplateRail,
} from "@/components/collection-blueprint";
import {
  consoleApi,
  type ApiCollection,
  type CollectionSection,
} from "@/lib/api";
import {
  collectionDraftPayload,
  collectionEditorSnapshot,
  emptyEditorForm,
  fromIstDatetimeLocal,
  normalizeSectionsToTemplate,
  parseLook,
  parseSections,
  sectionLabel,
  toIstDatetimeLocal,
  applyTemplateSwitch,
  type EditorForm,
} from "@/lib/collection-editor-utils";
import { type CollectionTemplateId } from "@/lib/collection-templates";
import { formatINR } from "@/lib/mock-data";

const STOREFRONT_URL = (
  process.env.NEXT_PUBLIC_STOREFRONT_URL || "http://localhost:3000"
).replace(/\/$/, "");

type MemberRow = {
  id: string;
  name: string;
  status: string;
  imageUrl?: string;
  priceLabel?: string;
};

function FieldHint({ children }: { children: React.ReactNode }) {
  return (
    <p className="mt-1 text-[11px] leading-relaxed text-muted">{children}</p>
  );
}

function SettingsBlock({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="canva-settings-block">
      <p className="mb-2.5 text-[11px] font-medium uppercase tracking-[0.14em] text-muted">
        {title}
      </p>
      <div className="space-y-3">{children}</div>
    </div>
  );
}

function hydrateForm(c: ApiCollection): EditorForm {
  const draft =
    c.draftJson && typeof c.draftJson === "object"
      ? (c.draftJson as Record<string, unknown>)
      : null;
  const productIds = Array.isArray(draft?.productIds)
    ? (draft!.productIds as string[])
    : (c.products || []).map((p) => p.productId);
  const look = parseLook(draft?.lookJson ?? c.lookJson);
  const templateId = "default" as CollectionTemplateId;
  const featuredRaw = look.featuredProductIds;
  const featuredProductIds = Array.isArray(featuredRaw)
    ? featuredRaw.filter((id) => productIds.includes(id))
    : [];
  const rawSections = parseSections(draft?.sectionsJson ?? c.sectionsJson);
  const sections = normalizeSectionsToTemplate(templateId, rawSections, {
    title: String(draft?.title ?? c.title),
    subtitle: String(draft?.subtitle ?? c.subtitle ?? ""),
    periodCode: String(draft?.periodCode ?? c.periodCode ?? ""),
  });
  const hero = sections.find((s) => s.key === "hero" || s.type === "hero");
  return {
    title: String(draft?.title ?? c.title),
    slug: c.slug,
    subtitle: String(draft?.subtitle ?? c.subtitle ?? ""),
    status: (draft?.status as EditorForm["status"]) || c.status,
    periodCode: String(draft?.periodCode ?? c.periodCode ?? ""),
    publishAt: toIstDatetimeLocal(
      (draft?.publishAt as string | null | undefined) ?? c.publishAt,
    ),
    featuredOnHome:
      draft?.featuredOnHome !== undefined
        ? Boolean(draft.featuredOnHome)
        : c.featuredOnHome,
    coverImageUrl: String(draft?.coverImageUrl ?? c.coverImageUrl ?? ""),
    heroImageUrl: String(
      hero?.imageUrl || draft?.heroImageUrl || c.heroImageUrl || "",
    ),
    mobileHeroImageUrl: String(
      hero?.mobileImageUrl ||
        draft?.mobileHeroImageUrl ||
        (c as { mobileHeroImageUrl?: string | null }).mobileHeroImageUrl ||
        "",
    ),
    navLabel: String(draft?.navLabel ?? c.navLabel ?? ""),
    sortOrder: String(c.sortOrder ?? 0),
    productIds,
    featuredProductIds,
    templateId,
    look: { ...look, templateId },
    sections,
  };
}

function CollectionEditorInner({ id }: { id: string }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [form, setForm] = useState<EditorForm>(emptyEditorForm());
  const [liveStatus, setLiveStatus] = useState<string>("DRAFT");
  const [currentHomeTitle, setCurrentHomeTitle] = useState<string | null>(
    null,
  );
  const [slugLocked, setSlugLocked] = useState(false);
  const [hasPendingDraft, setHasPendingDraft] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [csvBusy, setCsvBusy] = useState(false);
  const [csvGaps, setCsvGaps] = useState<{
    missingImages: { id: string; name: string; slug: string }[];
    errors: { row: number; message: string }[];
  } | null>(null);
  const [autosaving, setAutosaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [lastSavedSnapshot, setLastSavedSnapshot] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const autosaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const skipAutosave = useRef(true);
  const [memberRows, setMemberRows] = useState<MemberRow[]>([]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const next: MemberRow[] = [];
      for (const pid of form.productIds) {
        try {
          const p = await consoleApi.getProduct(pid);
          if (cancelled) return;
          next.push({
            id: p.id,
            name: p.name,
            status: p.status,
            imageUrl: p.images?.[0]?.url,
            priceLabel: formatINR(p.pricePaise),
          });
        } catch {
          next.push({ id: pid, name: "(missing)", status: "?" });
        }
      }
      if (!cancelled) setMemberRows(next);
    })();
    return () => {
      cancelled = true;
    };
  }, [form.productIds.join("|")]);

  const load = useCallback(async () => {
    setLoading(true);
    skipAutosave.current = true;
    try {
      const c = await consoleApi.getCollection(id);
      const hydrated = hydrateForm(c);
      setForm(hydrated);
      setLastSavedSnapshot(collectionEditorSnapshot(hydrated));
      setSaveFailed(false);
      setLiveStatus(c.status);
      try {
        const all = await consoleApi.listCollections();
        const home = all.find(
          (row) =>
            row.status === "LIVE" &&
            row.featuredOnHome &&
            row.id !== id,
        );
        setCurrentHomeTitle(home?.title || null);
      } catch {
        setCurrentHomeTitle(null);
      }
      setSlugLocked(
        c.status === "LIVE" ||
          c.status === "SCHEDULED" ||
          c.status === "ARCHIVED",
      );
      setHasPendingDraft(Boolean(c.draftJson));
      const session = await consoleApi.beginCollectionEditSession(id);
      setHasPendingDraft(session.hasPendingDraft);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setLoading(false);
      window.setTimeout(() => {
        skipAutosave.current = false;
      }, 800);
    }
  }, [id, toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const selected: CollectionSection | null =
    form.sections[selectedIdx] ?? null;

  function updateSection(idx: number, next: CollectionSection) {
    setForm((f) => {
      const sections = [...f.sections];
      sections[idx] = next;
      let heroImageUrl = f.heroImageUrl;
      let mobileHeroImageUrl = f.mobileHeroImageUrl;
      if (next.type === "hero" || next.key === "hero") {
        heroImageUrl = String(next.imageUrl || "");
        mobileHeroImageUrl = String(next.mobileImageUrl || "");
      }
      return { ...f, sections, heroImageUrl, mobileHeroImageUrl };
    });
  }

  const currentSnapshot = useMemo(
    () => collectionEditorSnapshot(form),
    [form],
  );
  const dirty =
    lastSavedSnapshot.length > 0 && currentSnapshot !== lastSavedSnapshot;

  useEffect(() => {
    if (loading || lastSavedSnapshot.length > 0) return;
    setLastSavedSnapshot(collectionEditorSnapshot(form));
  }, [loading, lastSavedSnapshot, form]);

  function buildDraftBody() {
    return collectionDraftPayload(form);
  }

  async function saveDraftQuiet() {
    const snapshot = collectionEditorSnapshot(form);
    const saved = await consoleApi.saveCollectionDraft(id, buildDraftBody());
    setHasPendingDraft(Boolean(saved.draftJson));
    setLiveStatus(saved.status);
    setLastSavedSnapshot(snapshot);
    setSaveFailed(false);
    return saved;
  }

  useEffect(() => {
    if (loading || skipAutosave.current) return;
    if (!dirty) return;
    if (!form.title.trim() && !form.sections.length) return;
    if (autosaveTimer.current) clearTimeout(autosaveTimer.current);
    autosaveTimer.current = setTimeout(() => {
      setAutosaving(true);
      void saveDraftQuiet()
        .catch(() => {
          setSaveFailed(true);
        })
        .finally(() => setAutosaving(false));
    }, 1500);
    return () => {
      if (autosaveTimer.current) clearTimeout(autosaveTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form, loading, dirty]);

  async function saveDraft() {
    if (!form.title.trim()) {
      toast.error("Title is required");
      return;
    }
    setBusy(true);
    try {
      await saveDraftQuiet();
      if (!slugLocked && form.slug.trim()) {
        await consoleApi.updateCollection(id, {
          slug: form.slug.trim(),
          sortOrder: Number(form.sortOrder) || 0,
        });
        setLastSavedSnapshot(collectionEditorSnapshot(form));
      }
      toast.success("Draft saved");
    } catch (e) {
      setSaveFailed(true);
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function discard() {
    const live = liveStatus === "LIVE";
    const ok = await confirm({
      title: live ? "Reset to live?" : "Discard draft?",
      description: live
        ? "Reverts the working copy to the last published magazine. Live storefront is unchanged."
        : "Clears unpublished edits and reloads the last saved copy.",
      confirmLabel: live ? "Reset to live" : "Discard draft",
      tone: "danger",
    });
    if (!ok) return;
    setBusy(true);
    try {
      await consoleApi.clearCollectionEdit(id);
      toast.success("Discarded");
      await load();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function preview() {
    setBusy(true);
    try {
      await saveDraftQuiet();
      window.open(
        `${STOREFRONT_URL}/staff/preview/collection/${encodeURIComponent(id)}`,
        "_blank",
        "noopener,noreferrer",
      );
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function publish(opts: {
    status: "LIVE" | "SCHEDULED" | "ARCHIVED";
    publishAt?: string | null;
    featuredOnHome?: boolean;
  }) {
    const nextForm =
      opts.featuredOnHome !== undefined
        ? { ...form, featuredOnHome: opts.featuredOnHome }
        : form;
    const draftCount = memberRows.filter((m) => m.status === "DRAFT").length;
    const hero = form.sections.find(
      (s) => s.key === "hero" || s.type === "hero",
    );
    const noHeroImage = !String(
      hero?.imageUrl || form.heroImageUrl || "",
    ).trim();
    const ist =
      opts.status === "SCHEDULED" && nextForm.publishAt
        ? new Date(fromIstDatetimeLocal(nextForm.publishAt) || nextForm.publishAt).toLocaleString(
            "en-IN",
            { timeZone: "Asia/Kolkata" },
          )
        : "";
    const timing =
      opts.status === "LIVE"
        ? "Shoppers see this magazine on the site immediately."
        : opts.status === "SCHEDULED"
          ? `Shoppers see this magazine at ${ist || "the scheduled time"}.`
          : "";
    const replaceNote = nextForm.featuredOnHome
      ? currentHomeTitle
        ? ` It replaces “${currentHomeTitle}” on home.`
        : " It becomes the home magazine."
      : "";
    const featureNote =
      opts.status === "LIVE" || opts.status === "SCHEDULED"
        ? `${timing}${replaceNote}`
        : "";
    const ok = await confirm({
      title:
        opts.status === "SCHEDULED"
          ? "Schedule collection?"
          : opts.status === "ARCHIVED"
            ? "Archive collection?"
            : "Publish now?",
      description:
        opts.status === "LIVE" || opts.status === "SCHEDULED"
          ? `${featureNote} ${draftCount} draft product(s) will go live with this collection.${
              noHeroImage
                ? " Warning: hero has no image — live magazine may look empty."
                : ""
            }`
          : "Collection will be archived.",
      confirmLabel: opts.status === "SCHEDULED" ? "Schedule" : "Publish",
    });
    if (!ok) return;
    setBusy(true);
    try {
      if (opts.featuredOnHome !== undefined) {
        setForm(nextForm);
      }
      const snapshot = collectionEditorSnapshot(nextForm);
      const saved = await consoleApi.saveCollectionDraft(
        id,
        collectionDraftPayload(nextForm),
      );
      setHasPendingDraft(Boolean(saved.draftJson));
      setLiveStatus(saved.status);
      setLastSavedSnapshot(snapshot);
      setSaveFailed(false);
      await consoleApi.republishCollection(id, {
        status: opts.status,
        publishAt: opts.publishAt ?? fromIstDatetimeLocal(nextForm.publishAt),
      });
      setHasPendingDraft(false);
      toast.success(opts.status === "SCHEDULED" ? "Scheduled" : "Published");
      await load();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function onCsvImport(file: File) {
    setCsvBusy(true);
    try {
      const text = await file.text();
      const result = await consoleApi.importCollectionProductsCsv(id, text);
      const missingImages = result.missingImages ?? [];
      toast.success(
        `Imported ${result.created} product(s)${
          result.errors.length ? ` · ${result.errors.length} row error(s)` : ""
        }`,
      );
      setSelectedIdx(0);
      if (missingImages.length || result.errors.length) {
        setCsvGaps({ missingImages, errors: result.errors });
      } else {
        setCsvGaps(null);
      }
      await load();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setCsvBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  function downloadCsvTemplate() {
    const header =
      "name,slug,price,compareAt,sizes,category,fabric,description,imageUrl\n";
    const sample =
      "Sample Kurta,,4500,5500,\"S,M,L\",Kurta,Cotton,Handwoven cotton kurta,\n";
    const blob = new Blob([header + sample], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "collection-products-template.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  const saveDraftRef = useRef(saveDraft);
  saveDraftRef.current = saveDraft;
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void saveDraftRef.current();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-muted">
        Loading editor…
      </div>
    );
  }

  const mediaFolder = form.slug.trim()
    ? `collections/${form.slug.trim()}`
    : "collections";

  return (
    <div className="flex h-[100dvh] flex-col bg-[var(--paper)] text-ink">
      <CollectionEditorTopbar
        title={form.title}
        slug={form.slug}
        liveStatus={liveStatus}
        hasPendingDraft={hasPendingDraft}
        dirty={dirty}
        saving={autosaving || busy}
        saveFailed={saveFailed}
        busy={busy}
        publishAt={form.publishAt}
        featuredOnHome={form.featuredOnHome}
        currentHomeTitle={currentHomeTitle}
        onTitleChange={(title) => setForm((f) => ({ ...f, title }))}
        onPublishAtChange={(publishAt) =>
          setForm((f) => ({ ...f, publishAt }))
        }
        onSave={() => void saveDraft()}
        onPreview={() => void preview()}
        onPublish={() =>
          void publish({ status: "LIVE", publishAt: null })
        }
        onSchedule={(featuredOnHome) =>
          void publish({
            status: "SCHEDULED",
            publishAt: fromIstDatetimeLocal(form.publishAt),
            featuredOnHome,
          })
        }
        onReset={() => void discard()}
      />

      <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[9.75rem_14.5rem_minmax(0,1fr)]">
        <aside className="hidden min-h-0 flex-col border-r border-line bg-[var(--surface)] lg:flex">
          <CollectionTemplateRail
            templateId={form.templateId}
            onChange={(id) => {
              setForm((f) => applyTemplateSwitch(f, id));
              setSelectedIdx(0);
            }}
          />
        </aside>

        <aside className="flex max-h-[42vh] min-h-0 flex-col border-b border-line bg-[var(--surface)] lg:max-h-none lg:border-b-0 lg:border-r">
          <CollectionPageRail
            templateId={form.templateId}
            sections={form.sections}
            selectedIdx={selectedIdx}
            onSelect={setSelectedIdx}
          />
        </aside>

        <main className="flex min-h-0 flex-col bg-[var(--paper)]">
          <div className="shrink-0 border-b border-line bg-[var(--surface)] px-4 py-3 sm:px-6">
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted">
              3 · Configure
            </p>
            <p className="mt-0.5 truncate text-[15px] font-semibold text-ink">
              {selected
                ? sectionLabel(selected, selectedIdx, form.templateId)
                : "Collection"}
            </p>
            <p className="mt-0.5 text-[12px] text-muted">
              Section content, products, and collection settings in one place.
            </p>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto">
            <div className="mx-auto grid max-w-[88rem] gap-4 p-4 lg:p-6 xl:grid-cols-[minmax(0,1fr)_minmax(20rem,26rem)] xl:items-start">
              <div className="min-w-0 space-y-4">
                <Panel>
                  <PanelHeader
                    title="Content"
                    description="Copy, media, and links for this band."
                  />
                  {selected ? (
                    <CollectionSectionInspector
                      section={selected}
                      templateId={form.templateId}
                      onChange={(next) => updateSection(selectedIdx, next)}
                      members={memberRows}
                      mediaFolder={mediaFolder}
                    />
                  ) : (
                    <p className="text-[12px] text-muted">
                      Select a section on the left.
                    </p>
                  )}
                </Panel>
              </div>

              <div className="min-w-0 space-y-4">
                <Panel>
                  <PanelHeader
                    title="Products"
                    description="Members of this collection. CSV imports start as drafts and go live on publish."
                  />
                  <div className="space-y-5">
                    <CollectionProductPicker
                      productIds={form.productIds}
                      onChange={(productIds) =>
                        setForm((f) => ({
                          ...f,
                          productIds,
                          featuredProductIds: f.featuredProductIds.filter((x) =>
                            productIds.includes(x),
                          ),
                        }))
                      }
                      label="Collection members"
                    />
                    <CollectionProductPicker
                      mode="members"
                      members={memberRows}
                      productIds={form.featuredProductIds}
                      onChange={(featuredProductIds) =>
                        setForm((f) => ({ ...f, featuredProductIds }))
                      }
                      label="Looks"
                      hint="Shown as the Looks band. Leave empty to hide it."
                    />
                    <div className="space-y-2 border-t border-line pt-4">
                      <p className="text-[11px] font-medium uppercase tracking-wide text-muted">
                        CSV import
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={downloadCsvTemplate}
                        >
                          Download template
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={csvBusy}
                          onClick={() => fileRef.current?.click()}
                        >
                          Upload CSV
                        </Button>
                        <input
                          ref={fileRef}
                          type="file"
                          accept=".csv,text/csv"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) void onCsvImport(f);
                          }}
                        />
                      </div>
                      <p className="text-[11px] leading-relaxed text-muted">
                        Imported products stay draft until you publish or
                        schedule. Archived products are not published.
                      </p>
                      {csvGaps ? (
                        <CsvImportImageGaps
                          products={csvGaps.missingImages}
                          errors={csvGaps.errors}
                          onDismiss={() => setCsvGaps(null)}
                          onProductFilled={(productId, imageUrl) => {
                            setMemberRows((rows) =>
                              rows.map((r) =>
                                r.id === productId ? { ...r, imageUrl } : r,
                              ),
                            );
                          }}
                        />
                      ) : null}
                    </div>
                  </div>
                </Panel>
              </div>
            </div>
            <div className="mx-auto max-w-[88rem] px-4 pb-4 lg:px-6 lg:pb-6">
              <Panel>
                  <PanelHeader
                    title="Collection"
                    description="Identity, cover, home placement, and schedule."
                  />
                  <SettingsBlock title="Identity">
                    <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block">
                      <FieldLabel>Name</FieldLabel>
                      <input
                        className="field mt-1"
                        value={form.title}
                        onChange={(e) =>
                          setForm((f) => ({ ...f, title: e.target.value }))
                        }
                      />
                      <FieldHint>
                        Collection name (not the season code).
                      </FieldHint>
                    </label>
                    <label className="block">
                      <FieldLabel>Season identifier</FieldLabel>
                      <input
                        className="field mt-1 font-mono uppercase"
                        value={form.periodCode}
                        onChange={(e) =>
                          setForm((f) => ({
                            ...f,
                            periodCode: e.target.value.toUpperCase(),
                          }))
                        }
                        placeholder="AW26"
                      />
                    </label>
                    <label className="block">
                      <FieldLabel>
                        Handle / slug {slugLocked ? "(locked)" : ""}
                      </FieldLabel>
                      <input
                        className="field mt-1 font-mono text-sm"
                        value={form.slug}
                        disabled={slugLocked}
                        onChange={(e) =>
                          setForm((f) => ({ ...f, slug: e.target.value }))
                        }
                      />
                    </label>
                    <label className="block sm:col-span-2">
                      <FieldLabel>Subtitle</FieldLabel>
                      <input
                        className="field mt-1"
                        value={form.subtitle}
                        onChange={(e) =>
                          setForm((f) => ({ ...f, subtitle: e.target.value }))
                        }
                      />
                    </label>
                    <label className="block">
                      <FieldLabel>Nav label</FieldLabel>
                      <input
                        className="field mt-1"
                        value={form.navLabel}
                        onChange={(e) =>
                          setForm((f) => ({ ...f, navLabel: e.target.value }))
                        }
                      />
                    </label>
                    </div>
                  </SettingsBlock>
                  <SettingsBlock title="Placement">
                    <label className="flex items-start gap-2 text-sm">
                      <input
                        type="checkbox"
                        className="mt-0.5"
                        checked={form.featuredOnHome}
                        onChange={(e) =>
                          setForm((f) => ({
                            ...f,
                            featuredOnHome: e.target.checked,
                          }))
                        }
                      />
                      <span>
                        Feature on home
                        <FieldHint>
                          {liveStatus === "LIVE" && form.featuredOnHome
                            ? "This magazine is on the storefront home. Uncheck and publish to fall back to the latest live edition (or an empty home if none)."
                            : form.featuredOnHome && currentHomeTitle
                              ? `Will replace “${currentHomeTitle}” on home when this edition goes live.`
                              : form.featuredOnHome
                                ? "Becomes the home magazine when this edition goes live."
                                : "Publish or schedule with this checked to put the magazine on home."}
                        </FieldHint>
                      </span>
                    </label>
                    {form.featuredOnHome ? (
                      <div className="space-y-3 rounded-[8px] border border-line bg-[var(--paper-deep)]/40 p-3">
                        <label className="flex items-start gap-2 text-sm">
                          <input
                            type="checkbox"
                            className="mt-0.5"
                            checked={form.look.announcementEnabled !== false}
                            onChange={(e) =>
                              setForm((f) => ({
                                ...f,
                                look: {
                                  ...f.look,
                                  announcementEnabled: e.target.checked,
                                },
                              }))
                            }
                          />
                          <span>Show in announcement bar</span>
                        </label>
                        <label className="block">
                          <FieldLabel>Announcement text</FieldLabel>
                          <input
                            className="field mt-1"
                            value={String(form.look.announcementText || "")}
                            onChange={(e) =>
                              setForm((f) => ({
                                ...f,
                                look: {
                                  ...f.look,
                                  announcementText: e.target.value,
                                },
                              }))
                            }
                            placeholder="Now showing · The Look · SS26"
                          />
                        </label>
                      </div>
                    ) : null}
                  </SettingsBlock>
                  <SettingsBlock title="Cover">
                    <S3ImageField
                      label="Cover thumbnail"
                      value={form.coverImageUrl}
                      folder="collections"
                      onChange={(url) =>
                        setForm((f) => ({ ...f, coverImageUrl: url }))
                      }
                    />
                  </SettingsBlock>
                  <SettingsBlock title="Publishing">
                    <p className="text-[12px] text-ink">
                      Storefront:{" "}
                      <span className="font-medium">{liveStatus}</span>
                      {hasPendingDraft ? " · unpublished draft" : ""}
                    </p>
                    <label className="block">
                      <FieldLabel>Schedule (IST)</FieldLabel>
                      <input
                        type="datetime-local"
                        className="field mt-1"
                        value={form.publishAt}
                        onChange={(e) =>
                          setForm((f) => ({
                            ...f,
                            publishAt: e.target.value,
                          }))
                        }
                      />
                    </label>
                  </SettingsBlock>
              </Panel>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}

export default function CollectionEditorPage() {
  const params = useParams();
  const pathname = usePathname();
  // Static export serves /collections/_/editor.html; CloudFront keeps the real URL.
  // Prefer pathname so hard-refresh on deployed console loads the real collection id.
  const parts = pathname.split("/").filter(Boolean);
  const idFromPath =
    parts[0] === "collections" && parts[2] === "editor" ? parts[1] : "";
  const id =
    idFromPath && idFromPath !== "_"
      ? idFromPath
      : String(params?.id || "").replace(/^_$/, "");
  return (
    <RequireRole permission="catalog">
      {id ? <CollectionEditorInner id={id} /> : null}
    </RequireRole>
  );
}
