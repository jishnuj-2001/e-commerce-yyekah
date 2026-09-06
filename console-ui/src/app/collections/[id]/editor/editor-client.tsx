"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams, usePathname } from "next/navigation";
import { RequireRole } from "@/components/require-role";
import { Button, FieldLabel, SoftBadge } from "@/components/ui-kit";
import { useToast } from "@/components/toast";
import { useConfirm } from "@/components/confirm-dialog";
import { S3ImageField } from "@/components/s3-image-field";
import { CollectionProductPicker } from "@/components/collection-product-picker";
import { CollectionSectionInspector } from "@/components/collection-section-inspector";
import {
  CollectionBlueprint,
  CollectionPageRail,
} from "@/components/collection-blueprint";
import {
  consoleApi,
  type ApiCollection,
  type CollectionSection,
} from "@/lib/api";
import {
  applyTemplateSwitch,
  emptyEditorForm,
  fromIstDatetimeLocal,
  normalizeSectionsForSave,
  normalizeSectionsToTemplate,
  parseLook,
  parseSections,
  sectionLabel,
  toIstDatetimeLocal,
  type EditorForm,
} from "@/lib/collection-editor-utils";
import {
  TEMPLATE_LIST,
  type CollectionTemplateId,
} from "@/lib/collection-templates";
import { formatINR } from "@/lib/mock-data";

const STOREFRONT_URL = (
  process.env.NEXT_PUBLIC_STOREFRONT_URL || "http://localhost:3000"
).replace(/\/$/, "");

type SideTab = "sections" | "products" | "settings";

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

function statusTone(
  status: string,
): "olive" | "terracotta" | "neutral" | "gold" {
  if (status === "LIVE") return "olive";
  if (status === "ARCHIVED") return "terracotta";
  if (status === "SCHEDULED") return "gold";
  return "neutral";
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
  const [slugLocked, setSlugLocked] = useState(false);
  const [hasPendingDraft, setHasPendingDraft] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [sideTab, setSideTab] = useState<SideTab>("sections");
  const [showSchedule, setShowSchedule] = useState(false);
  const [csvBusy, setCsvBusy] = useState(false);
  const [autosaving, setAutosaving] = useState(false);
  const [mobileInspectorOpen, setMobileInspectorOpen] = useState(false);
  const [zoom, setZoom] = useState(100);
  const [device, setDevice] = useState<"desktop" | "mobile">("desktop");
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
      setForm(hydrateForm(c));
      setLiveStatus(c.status);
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

  function toggleVisible(idx: number) {
    setForm((f) => {
      const sections = [...f.sections];
      const cur = sections[idx];
      if (!cur) return f;
      sections[idx] = { ...cur, visible: cur.visible === false };
      return { ...f, sections };
    });
  }

  function switchTemplate(nextId: CollectionTemplateId) {
    if (nextId === form.templateId) return;
    setForm((f) => applyTemplateSwitch(f, nextId));
    setSelectedIdx(0);
  }

  function buildDraftBody() {
    const sections = normalizeSectionsForSave(form.sections);
    const hero = sections.find((s) => s.key === "hero" || s.type === "hero");
    const look = {
      ...form.look,
      templateId: form.templateId,
      featuredProductIds: form.featuredProductIds,
      announcementEnabled:
        form.look.announcementEnabled === undefined
          ? true
          : Boolean(form.look.announcementEnabled),
      announcementText: String(form.look.announcementText || ""),
    };
    return {
      title: form.title.trim(),
      subtitle: form.subtitle.trim() || null,
      status: form.status,
      periodCode: form.periodCode.trim() || null,
      publishAt: fromIstDatetimeLocal(form.publishAt),
      featuredOnHome: form.featuredOnHome,
      coverImageUrl: form.coverImageUrl.trim() || null,
      heroImageUrl:
        String(hero?.imageUrl || form.heroImageUrl).trim() || null,
      mobileHeroImageUrl:
        String(hero?.mobileImageUrl || form.mobileHeroImageUrl).trim() ||
        null,
      navLabel: form.navLabel.trim() || null,
      lookJson: look,
      sectionsJson: sections,
      productIds: form.productIds,
    };
  }

  async function saveDraftQuiet() {
    const saved = await consoleApi.saveCollectionDraft(id, buildDraftBody());
    setHasPendingDraft(Boolean(saved.draftJson));
    setLiveStatus(saved.status);
    return saved;
  }

  useEffect(() => {
    if (loading || skipAutosave.current) return;
    if (!form.title.trim() && !form.sections.length) return;
    if (autosaveTimer.current) clearTimeout(autosaveTimer.current);
    autosaveTimer.current = setTimeout(() => {
      setAutosaving(true);
      void saveDraftQuiet()
        .catch(() => {})
        .finally(() => setAutosaving(false));
    }, 1500);
    return () => {
      if (autosaveTimer.current) clearTimeout(autosaveTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form, loading]);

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
      }
      toast.success("Draft saved");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function discard() {
    const ok = await confirm({
      title: "Discard unpublished changes?",
      description:
        "Reverts the working copy to the last published magazine. Live storefront is unchanged.",
      confirmLabel: "Discard",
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
  }) {
    const draftCount = memberRows.filter((m) => m.status === "DRAFT").length;
    const hero = form.sections.find(
      (s) => s.key === "hero" || s.type === "hero",
    );
    const noHeroImage = !String(
      hero?.imageUrl || form.heroImageUrl || "",
    ).trim();
    const ok = await confirm({
      title:
        opts.status === "SCHEDULED"
          ? "Schedule collection?"
          : opts.status === "ARCHIVED"
            ? "Archive collection?"
            : "Publish now?",
      description:
        opts.status === "LIVE" || opts.status === "SCHEDULED"
          ? `${draftCount} draft product(s) will go live with this collection.${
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
      await saveDraftQuiet();
      await consoleApi.republishCollection(id, {
        status: opts.status,
        publishAt: opts.publishAt ?? fromIstDatetimeLocal(form.publishAt),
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
      toast.success(
        `Imported ${result.created} product(s)${
          result.errors.length ? ` · ${result.errors.length} row error(s)` : ""
        }`,
      );
      if (result.errors.length) {
        console.warn("CSV import errors", result.errors);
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

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-muted">
        Loading editor…
      </div>
    );
  }

  return (
    <div className="canva-editor flex h-[100dvh] flex-col bg-[#1a1a1a]">
      <header className="canva-editor-topbar flex shrink-0 flex-wrap items-center gap-2 px-3 py-2">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-white">
            {form.title || "Untitled collection"}
          </p>
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
            <SoftBadge tone={statusTone(liveStatus)}>{liveStatus}</SoftBadge>
            {hasPendingDraft ? (
              <SoftBadge tone="gold">Unpublished changes</SoftBadge>
            ) : null}
            {autosaving ? (
              <span className="text-[10px] text-white/45">Saving…</span>
            ) : null}
            <span className="font-mono text-[10px] text-white/45">
              /{form.slug}
            </span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            size="sm"
            variant="secondary"
            disabled={busy}
            onClick={() => void saveDraft()}
          >
            Save draft
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={busy || !hasPendingDraft}
            onClick={() => void discard()}
            className="!text-white/70 hover:!text-white"
          >
            Discard
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={busy}
            onClick={() => void preview()}
            className="!text-white/70 hover:!text-white"
          >
            Preview
          </Button>
          <Button
            size="sm"
            disabled={busy}
            onClick={() => void publish({ status: "LIVE", publishAt: null })}
          >
            Publish
          </Button>
          <Button
            size="sm"
            variant="secondary"
            disabled={busy}
            onClick={() => setShowSchedule((v) => !v)}
          >
            Schedule
          </Button>
        </div>
      </header>

      {showSchedule ? (
        <div className="flex flex-wrap items-end gap-2 border-b border-white/10 bg-[#222] px-3 py-2">
          <label className="block">
            <span className="field-label text-white/50">Publish at (IST)</span>
            <input
              type="datetime-local"
              className="field mt-1"
              value={form.publishAt}
              onChange={(e) =>
                setForm((f) => ({ ...f, publishAt: e.target.value }))
              }
            />
          </label>
          <Button
            size="sm"
            disabled={busy || !form.publishAt}
            onClick={() =>
              void publish({
                status: "SCHEDULED",
                publishAt: fromIstDatetimeLocal(form.publishAt),
              })
            }
          >
            Schedule publish
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setShowSchedule(false)}
            className="!text-white/70"
          >
            Close
          </Button>
        </div>
      ) : null}

      <div className="grid min-h-0 flex-1 lg:grid-cols-[200px_minmax(0,1fr)_340px]">
        <aside className="flex min-h-0 flex-col border-r border-white/10 bg-[#141414]">
          <div className="flex border-b border-white/10">
            {(
              [
                ["sections", "Pages"],
                ["products", "Products"],
                ["settings", "File"],
              ] as const
            ).map(([idTab, label]) => (
              <button
                key={idTab}
                type="button"
                onClick={() => setSideTab(idTab)}
                className={`flex-1 px-2 py-2.5 text-[10px] font-medium uppercase tracking-wide ${
                  sideTab === idTab
                    ? "border-b-2 border-white text-white"
                    : "text-white/40 hover:text-white/70"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="min-h-0 flex-1 overflow-hidden bg-[#1c1c1c] text-ink">
            {sideTab === "sections" ? (
              <div className="flex h-full min-h-0 flex-col bg-white">
                <CollectionPageRail
                  templateId={form.templateId}
                  sections={form.sections}
                  selectedIdx={selectedIdx}
                  onSelect={(i) => {
                    setSelectedIdx(i);
                    setMobileInspectorOpen(true);
                  }}
                />
                <div className="shrink-0 border-t border-line p-2.5">
                  <p className="mb-1.5 text-[10px] font-medium uppercase tracking-wide text-muted">
                    Template
                  </p>
                  {TEMPLATE_LIST.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => switchTemplate(t.id)}
                      className={`mb-1 w-full rounded-[8px] border px-2.5 py-2 text-left ${
                        form.templateId === t.id
                          ? "border-ink bg-ink text-white"
                          : "border-line hover:border-ink/40"
                      }`}
                    >
                      <p className="text-[11px] font-medium">{t.name}</p>
                      <p
                        className={`mt-0.5 text-[10px] ${
                          form.templateId === t.id
                            ? "text-white/70"
                            : "text-muted"
                        }`}
                      >
                        {t.tagline}
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            {sideTab === "products" ? (
              <div className="h-full overflow-y-auto bg-white p-3">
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
                    label="Featured carousel"
                    hint="Default product order when a section has no explicit picks."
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
                  </div>
                </div>
              </div>
            ) : null}

            {sideTab === "settings" ? (
              <div className="h-full overflow-y-auto bg-white p-3">
                <div className="space-y-3">
                  <label className="block">
                    <FieldLabel>Name</FieldLabel>
                    <input
                      className="field mt-1"
                      value={form.title}
                      onChange={(e) =>
                        setForm((f) => ({ ...f, title: e.target.value }))
                      }
                    />
                    <FieldHint>Collection name (not the season code).</FieldHint>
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
                  <label className="block">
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
                        Publish to take effect when LIVE.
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
                  <S3ImageField
                    label="Cover thumbnail"
                    value={form.coverImageUrl}
                    folder="collections"
                    onChange={(url) =>
                      setForm((f) => ({ ...f, coverImageUrl: url }))
                    }
                  />
                </div>
              </div>
            ) : null}
          </div>
        </aside>

        <main className="flex min-h-0 flex-col bg-[#2a2a2a]">
          <div className="flex items-center justify-between gap-2 border-b border-white/10 bg-[#222] px-2 py-1.5 lg:hidden">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setMobileInspectorOpen(true)}
              disabled={!selected}
            >
              Edit page
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() => void preview()}
              className="!text-white/70"
            >
              Preview
            </Button>
          </div>
          <CollectionBlueprint
            templateId={form.templateId}
            sections={form.sections}
            selectedIdx={selectedIdx}
            onSelect={(i) => {
              setSelectedIdx(i);
              setSideTab("sections");
            }}
            onToggleVisible={toggleVisible}
            title={form.title}
            subtitle={form.subtitle}
            periodCode={form.periodCode}
            products={memberRows}
            zoom={zoom}
            onZoomChange={setZoom}
            device={device}
            onDeviceChange={setDevice}
          />
        </main>

        <aside className="hidden min-h-0 flex-col border-l border-white/10 bg-white lg:flex">
          <div className="border-b border-line px-3 py-2.5">
            <p className="text-[11px] font-medium uppercase tracking-wide text-muted">
              Properties
            </p>
            <p className="mt-0.5 truncate text-[12px] text-ink">
              {selected
                ? sectionLabel(selected, selectedIdx, form.templateId)
                : "Nothing selected"}
            </p>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-3">
            {selected ? (
              <CollectionSectionInspector
                section={selected}
                templateId={form.templateId}
                onChange={(next) => updateSection(selectedIdx, next)}
                members={memberRows}
                mediaFolder={
                  form.slug.trim()
                    ? `collections/${form.slug.trim()}`
                    : "collections"
                }
              />
            ) : (
              <p className="text-[12px] text-muted">
                Select a page on the left or artboard.
              </p>
            )}
          </div>
        </aside>
      </div>

      {mobileInspectorOpen && selected ? (
        <div className="fixed inset-0 z-[80] flex flex-col bg-white lg:hidden">
          <div className="flex items-center justify-between border-b border-line px-3 py-2">
            <p className="text-[11px] font-medium uppercase tracking-wide text-muted">
              Properties
            </p>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setMobileInspectorOpen(false)}
            >
              Done
            </Button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-3">
            <CollectionSectionInspector
              section={selected}
              templateId={form.templateId}
              onChange={(next) => updateSection(selectedIdx, next)}
              members={memberRows}
              mediaFolder={
                form.slug.trim()
                  ? `collections/${form.slug.trim()}`
                  : "collections"
              }
            />
          </div>
        </div>
      ) : null}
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
    <RequireRole roles={["OWNER", "ADMIN"]}>
      {id ? <CollectionEditorInner id={id} /> : null}
    </RequireRole>
  );
}
