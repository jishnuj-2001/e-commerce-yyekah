"use client";

import { useEffect, useMemo, useState, Suspense, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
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
import { useConfirm } from "@/components/confirm-dialog";
import {
  consoleApi,
  type ApiCollection,
  type CollectionLook,
  type CollectionSection,
  type CollectionStatus,
} from "@/lib/api";
import { S3ImageField } from "@/components/s3-image-field";
import { CollectionProductPicker } from "@/components/collection-product-picker";
import { SectionPresetPicker } from "@/components/section-preset-picker";
import {
  applyPreset,
  defaultPresetId,
  findPreset,
  HERO_PRESETS,
  STORY_PRESETS,
  MID_PRESETS,
  CRAFT_PRESETS,
} from "@/lib/collection-presets";

const STOREFRONT_URL = (
  process.env.NEXT_PUBLIC_STOREFRONT_URL || "http://localhost:3000"
).replace(/\/$/, "");

const STATUSES: CollectionStatus[] = [
  "DRAFT",
  "SCHEDULED",
  "LIVE",
  "ARCHIVED",
];

const DEFAULT_LOOK: CollectionLook = {
  accent: "#0A0A0A",
  background: "#FFFFFF",
  typography: "Calm",
  ctaLabel: "",
  badgeStrip: "",
};

type FormState = {
  title: string;
  slug: string;
  subtitle: string;
  status: CollectionStatus;
  periodCode: string;
  publishAt: string;
  featuredOnHome: boolean;
  coverImageUrl: string;
  heroImageUrl: string;
  navLabel: string;
  sortOrder: string;
  productIdsText: string;
  look: CollectionLook;
  sections: CollectionSection[];
};

const emptyForm = (): FormState => ({
  title: "",
  slug: "",
  subtitle: "",
  status: "DRAFT",
  periodCode: "",
  publishAt: "",
  featuredOnHome: false,
  coverImageUrl: "",
  heroImageUrl: "",
  navLabel: "",
  sortOrder: "0",
  productIdsText: "",
  look: { ...DEFAULT_LOOK },
  sections: [],
});

/** datetime-local value in Asia/Kolkata (IST). */
function toIstDatetimeLocal(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(d);
  const get = (type: string) =>
    parts.find((p) => p.type === type)?.value || "00";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}

/** Interpret datetime-local as IST → UTC ISO. */
function fromIstDatetimeLocal(local: string): string | null {
  const v = local.trim();
  if (!v) return null;
  const d = new Date(`${v}:00+05:30`);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}

function parseSections(raw: unknown): CollectionSection[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((s) => {
    const row = (s && typeof s === "object" ? s : {}) as CollectionSection;
    return {
      ...row,
      type: typeof row.type === "string" ? row.type : "editorial",
      title: typeof row.title === "string" ? row.title : "",
      body: typeof row.body === "string" ? row.body : "",
      imageUrl: typeof row.imageUrl === "string" ? row.imageUrl : "",
    };
  });
}

function parseLook(raw: unknown): CollectionLook {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_LOOK };
  const o = raw as CollectionLook;
  return {
    accent: typeof o.accent === "string" ? o.accent : DEFAULT_LOOK.accent,
    background:
      typeof o.background === "string" ? o.background : DEFAULT_LOOK.background,
    typography:
      typeof o.typography === "string" ? o.typography : DEFAULT_LOOK.typography,
    ctaLabel: typeof o.ctaLabel === "string" ? o.ctaLabel : "",
    badgeStrip: typeof o.badgeStrip === "string" ? o.badgeStrip : "",
  };
}

function statusTone(
  status: CollectionStatus,
): "olive" | "terracotta" | "neutral" | "gold" {
  if (status === "LIVE") return "olive";
  if (status === "ARCHIVED") return "terracotta";
  if (status === "SCHEDULED") return "gold";
  return "neutral";
}

/** Slots the live magazine actually reads from sectionsJson. */
function magazineSlots(sections: CollectionSection[], heroFallback: string) {
  const hero = sections.find((s) => s.type === "hero");
  const heroSrc = String(hero?.imageUrl || heroFallback || "");
  const story = sections.find(
    (s) =>
      s.type === "editorial" &&
      (!s.imageUrl || String(s.imageUrl) !== heroSrc),
  );
  const mid = sections.find(
    (s) =>
      s.type === "lookbook" ||
      s.type === "lookbook_grid" ||
      (s.type === "editorial" &&
        s !== story &&
        String(s.imageUrl || "") !== heroSrc),
  );
  const crafts = sections.filter((s) => s.type === "craft_story");
  const kept = sections.filter(
    (s) =>
      s.type !== "hero" &&
      s.type !== "craft_story" &&
      s !== story &&
      s !== mid,
  );
  return { hero, story, mid, crafts, kept };
}

function CategoryCard({
  step,
  title,
  blurb,
  children,
}: {
  step: string;
  title: string;
  blurb: string;
  children: ReactNode;
}) {
  return (
    <div className="border border-ink/10 bg-white">
      <div className="border-b border-ink/10 bg-[#fafafa] px-4 py-3">
        <p className="text-[10px] font-medium uppercase tracking-[0.16em] text-ink/45">
          {step}
        </p>
        <h3 className="mt-0.5 font-serif text-lg text-ink">{title}</h3>
        <p className="mt-1 text-[12px] leading-relaxed text-ink/55">{blurb}</p>
      </div>
      <div className="space-y-3 p-4">{children}</div>
    </div>
  );
}

function CollectionsEditorPage() {
  const toast = useToast();
  const confirm = useConfirm();
  const [rows, setRows] = useState<ApiCollection[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [baseline, setBaseline] = useState<FormState | null>(null);
  const [editToken, setEditToken] = useState<string | null>(null);
  const [hasPendingDraft, setHasPendingDraft] = useState(false);

  async function load() {
    setLoading(true);
    try {
      setRows(await consoleApi.listCollections());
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
    const blank = emptyForm();
    setForm(blank);
    setBaseline(blank);
    setEditToken(null);
    setHasPendingDraft(false);
  }

  async function startEdit(c: ApiCollection) {
    setEditingId(c.id);
    const draft =
      c.draftJson && typeof c.draftJson === "object"
        ? (c.draftJson as Record<string, unknown>)
        : null;
    const next: FormState = {
      title: String(draft?.title ?? c.title),
      slug: c.slug,
      subtitle: String(draft?.subtitle ?? c.subtitle ?? ""),
      status: (draft?.status as CollectionStatus) || c.status,
      periodCode: String(draft?.periodCode ?? c.periodCode ?? ""),
      publishAt: toIstDatetimeLocal(
        (draft?.publishAt as string | null | undefined) ?? c.publishAt,
      ),
      featuredOnHome:
        draft?.featuredOnHome !== undefined
          ? Boolean(draft.featuredOnHome)
          : c.featuredOnHome,
      coverImageUrl: String(draft?.coverImageUrl ?? c.coverImageUrl ?? ""),
      heroImageUrl: String(draft?.heroImageUrl ?? c.heroImageUrl ?? ""),
      navLabel: String(draft?.navLabel ?? c.navLabel ?? ""),
      sortOrder: String(c.sortOrder ?? 0),
      productIdsText: Array.isArray(draft?.productIds)
        ? (draft.productIds as string[]).join("\n")
        : (c.products || []).map((p) => p.productId).join("\n"),
      look: parseLook(draft?.lookJson ?? c.lookJson),
      sections: parseSections(draft?.sectionsJson ?? c.sectionsJson),
    };
    const liveBaseline: FormState = {
      title: c.title,
      slug: c.slug,
      subtitle: c.subtitle || "",
      status: c.status,
      periodCode: c.periodCode || "",
      publishAt: toIstDatetimeLocal(c.publishAt),
      featuredOnHome: c.featuredOnHome,
      coverImageUrl: c.coverImageUrl || "",
      heroImageUrl: c.heroImageUrl || "",
      navLabel: c.navLabel || "",
      sortOrder: String(c.sortOrder ?? 0),
      productIdsText: (c.products || []).map((p) => p.productId).join("\n"),
      look: parseLook(c.lookJson),
      sections: parseSections(c.sectionsJson),
    };
    setForm(next);
    setBaseline(liveBaseline);
    setHasPendingDraft(Boolean(c.draftJson));
    try {
      const session = await consoleApi.beginCollectionEditSession(c.id);
      setEditToken(session.editToken);
      setHasPendingDraft(session.hasPendingDraft);
    } catch (e) {
      toast.error((e as Error).message);
      setEditToken(c.editToken || null);
    }
  }

  function resetToBeforeEdit() {
    if (!baseline) return;
    setForm(structuredClone(baseline));
    toast.info("Reset to live magazine (before this edit)");
  }

  const slots = useMemo(
    () => magazineSlots(form.sections, form.heroImageUrl),
    [form.sections, form.heroImageUrl],
  );

  const hero = slots.hero || {
    type: "hero" as const,
    title: form.title,
    imageUrl: form.heroImageUrl || "",
    ...findPreset("hero", defaultPresetId("hero")).layout,
    preset: defaultPresetId("hero"),
    ctaLabel: String(form.look.ctaLabel || ""),
  };

  const story = slots.story || {
    type: "editorial" as const,
    title: "",
    body: "",
    imageUrl: "",
    ...findPreset("story", defaultPresetId("story")).layout,
    preset: defaultPresetId("story"),
  };

  const mid = slots.mid || {
    type: "lookbook_grid" as const,
    title: "",
    body: "",
    imageUrl: "",
    ...findPreset("mid", defaultPresetId("mid")).layout,
    preset: defaultPresetId("mid"),
  };

  const crafts =
    slots.crafts.length > 0
      ? slots.crafts.map((c) =>
          c.preset
            ? c
            : applyPreset(c, "craft", defaultPresetId("craft")),
        )
      : [
          applyPreset(
            { type: "craft_story", title: "", body: "", imageUrl: "" },
            "craft",
            defaultPresetId("craft"),
          ),
        ];

  function writeSlots(next: {
    hero?: CollectionSection;
    story?: CollectionSection;
    mid?: CollectionSection;
    crafts?: CollectionSection[];
  }) {
    setForm((f) => {
      const cur = magazineSlots(f.sections, f.heroImageUrl);
      const h = next.hero ?? cur.hero ?? {
        type: "hero",
        title: f.title,
        imageUrl: f.heroImageUrl,
        ...findPreset("hero", defaultPresetId("hero")).layout,
        preset: defaultPresetId("hero"),
      };
      const st = next.story ?? cur.story ?? {
        type: "editorial",
        body: "",
        ...findPreset("story", defaultPresetId("story")).layout,
        preset: defaultPresetId("story"),
      };
      const m = next.mid ?? cur.mid;
      const cr = next.crafts ?? (cur.crafts.length ? cur.crafts : []);
      const sections: CollectionSection[] = [
        { ...h, type: "hero" },
        { ...st, type: "editorial" },
      ];
      if (m) {
        sections.push({ ...m, type: "lookbook_grid" });
      }
      for (const c of cr) {
        sections.push({ ...c, type: "craft_story" });
      }
      sections.push(...cur.kept);
      const heroUrl = String(h.imageUrl || f.heroImageUrl || "");
      return {
        ...f,
        heroImageUrl: heroUrl || f.heroImageUrl,
        sections,
      };
    });
  }

  function patchHero(patch: Partial<CollectionSection>) {
    writeSlots({ hero: { ...hero, ...patch, type: "hero" } });
  }

  function patchStory(patch: Partial<CollectionSection>) {
    writeSlots({ story: { ...story, ...patch, type: "editorial" } });
  }

  function patchMid(patch: Partial<CollectionSection>) {
    writeSlots({
      mid: { ...mid, ...patch, type: "lookbook_grid" },
    });
  }

  function patchCraft(index: number, patch: Partial<CollectionSection>) {
    const list = [...crafts];
    while (list.length <= index) {
      list.push({ type: "craft_story", title: "", body: "", imageUrl: "" });
    }
    list[index] = { ...list[index], ...patch, type: "craft_story" };
    writeSlots({ crafts: list });
  }

  function addCraft() {
    if (crafts.length >= 4) {
      toast.info("Magazine shows up to 4 craft stories");
      return;
    }
    writeSlots({
      crafts: [
        ...crafts,
        applyPreset(
          { type: "craft_story", title: "", body: "", imageUrl: "" },
          "craft",
          String(crafts[0]?.preset || defaultPresetId("craft")),
        ),
      ],
    });
  }

  function removeCraft(index: number) {
    writeSlots({ crafts: crafts.filter((_, i) => i !== index) });
  }

  const livePreviewHref = editingId
    ? `${STOREFRONT_URL}/staff/preview/collection/${encodeURIComponent(editingId)}`
    : null;

  function buildMagazineSections() {
    const h = applyPreset(
      { ...hero, type: "hero" },
      "hero",
      String(hero.preset || defaultPresetId("hero")),
    );
    const st = applyPreset(
      { ...story, type: "editorial" },
      "story",
      String(story.preset || defaultPresetId("story")),
    );
    const built: CollectionSection[] = [h, st];
    if (mid.imageUrl || mid.preset) {
      built.push(
        applyPreset(
          { ...mid, type: "lookbook_grid" },
          "mid",
          String(mid.preset || defaultPresetId("mid")),
        ),
      );
    }
    for (const c of crafts) {
      if (c.title || c.body || c.imageUrl) {
        built.push(
          applyPreset(
            { ...c, type: "craft_story" },
            "craft",
            String(c.preset || defaultPresetId("craft")),
          ),
        );
      }
    }
    built.push(...slots.kept);
    return { built, h };
  }

  async function saveDraftQuiet() {
    if (!editingId) return;
    const productIds = form.productIdsText
      .split(/[\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const { built, h } = buildMagazineSections();
    const publishAt = fromIstDatetimeLocal(form.publishAt);
    const saved = await consoleApi.saveCollectionDraft(editingId, {
      title: form.title.trim(),
      subtitle: form.subtitle.trim() || null,
      status: form.status,
      periodCode: form.periodCode.trim() || null,
      publishAt,
      featuredOnHome: form.featuredOnHome,
      coverImageUrl: form.coverImageUrl.trim() || null,
      heroImageUrl: String(h.imageUrl || form.heroImageUrl).trim() || null,
      navLabel: form.navLabel.trim() || null,
      lookJson: form.look,
      sectionsJson: built,
      productIds,
    });
    setEditToken(saved.editToken);
    setHasPendingDraft(Boolean(saved.draftJson));
  }

  async function saveDraft() {
    if (!form.title.trim()) {
      toast.error("Title is required");
      return;
    }
    setBusy(true);
    try {
      const productIds = form.productIdsText
        .split(/[\n,]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const { built, h } = buildMagazineSections();
      const publishAt = fromIstDatetimeLocal(form.publishAt);
      const draftBody = {
        title: form.title.trim(),
        subtitle: form.subtitle.trim() || null,
        status: form.status,
        periodCode: form.periodCode.trim() || null,
        publishAt,
        featuredOnHome: form.featuredOnHome,
        coverImageUrl: form.coverImageUrl.trim() || null,
        heroImageUrl: String(h.imageUrl || form.heroImageUrl).trim() || null,
        navLabel: form.navLabel.trim() || null,
        lookJson: form.look,
        sectionsJson: built,
        productIds,
      };

      if (!editingId) {
        const created = await consoleApi.createCollection({
          ...draftBody,
          slug: form.slug.trim() || undefined,
          sortOrder: Number(form.sortOrder) || 0,
        });
        toast.success("Collection created as draft");
        await load();
        await startEdit(created);
      } else {
        const saved = await consoleApi.saveCollectionDraft(
          editingId,
          draftBody,
        );
        setEditToken(saved.editToken);
        setHasPendingDraft(Boolean(saved.draftJson));
        const live =
          saved.status === "LIVE" || saved.status === "SCHEDULED";
        toast.success(
          live
            ? "Draft saved — preview, then Republish to update live"
            : "Saved",
        );
        await load();
      }
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function republish() {
    if (!editingId) {
      toast.error("Save the collection first");
      return;
    }
    setBusy(true);
    try {
      await saveDraftQuiet();
      const publishAt = fromIstDatetimeLocal(form.publishAt);
      await consoleApi.republishCollection(editingId, {
        status: form.status === "ARCHIVED" ? "ARCHIVED" : form.status,
        publishAt,
      });
      setHasPendingDraft(false);
      toast.success("Republished — magazine + linked products go live");
      await load();
      const row = (await consoleApi.listCollections()).find(
        (r) => r.id === editingId,
      );
      if (row) await startEdit(row);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(c: ApiCollection) {
    const ok = await confirm({
      title: "Delete collection?",
      description: `"${c.title}" will be removed. Products stay in the catalog.`,
      confirmLabel: "Delete",
      tone: "danger",
    });
    if (!ok) return;
    setBusy(true);
    try {
      await consoleApi.deleteCollection(c.id);
      if (editingId === c.id) startCreate();
      await load();
      toast.success("Collection deleted");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <RequireRole roles={["OWNER", "ADMIN"]}>
      <PageHeader
        eyebrow="Catalog"
        title="Collections"
        description="Magazine collections for Home and /collections — separate from Shop category filters on the product editor."
        actions={
          <Button size="sm" variant="secondary" onClick={startCreate}>
            New collection
          </Button>
        }
      />

      <div className="console-split console-split--action-wide">
        <Panel flush className="overflow-hidden">
          <div className="border-b border-line px-3 py-2.5">
            <p className="text-[11px] font-medium uppercase tracking-wide text-muted">
              Collections
            </p>
          </div>
          {loading ? (
            <TableSkeleton rows={5} />
          ) : (
            <ul className="divide-y divide-line">
              {rows.map((c) => {
                const active = editingId === c.id;
                return (
                  <li key={c.id}>
                    <button
                      type="button"
                      onClick={() => void startEdit(c)}
                      className={`flex w-full items-start gap-2.5 px-3 py-3 text-left transition ${
                        active
                          ? "bg-[var(--accent-soft)]"
                          : "hover:bg-[var(--paper-deep)]/50"
                      }`}
                    >
                      <div className="relative h-12 w-9 shrink-0 overflow-hidden rounded-[6px] border border-line bg-[var(--paper-deep)]">
                        {c.coverImageUrl || c.heroImageUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={c.coverImageUrl || c.heroImageUrl || ""}
                            alt=""
                            className="h-full w-full object-cover"
                          />
                        ) : null}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-ink">
                          {c.title}
                        </p>
                        <p className="mt-0.5 font-mono text-[10px] text-muted">
                          {c.periodCode || c.slug}
                        </p>
                        <div className="mt-1.5 flex flex-wrap items-center gap-1">
                          <SoftBadge tone={statusTone(c.status)}>
                            {c.status}
                          </SoftBadge>
                          {c.featuredOnHome ? (
                            <SoftBadge tone="terracotta">Home</SoftBadge>
                          ) : null}
                          <span className="text-[10px] text-muted">
                            {c.products?.length ?? 0} pcs
                          </span>
                        </div>
                      </div>
                    </button>
                    <div className="flex justify-end gap-1 px-3 pb-2">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => void remove(c)}
                      >
                        Delete
                      </Button>
                    </div>
                  </li>
                );
              })}
              {rows.length === 0 ? (
                <li className="px-3 py-8 text-center text-sm text-muted">
                  No collections yet.
                </li>
              ) : null}
            </ul>
          )}
        </Panel>

        <Panel>
          <PanelHeader
            title={editingId ? "Edit collection magazine" : "New collection magazine"}
            description="Yes — saving here updates the live Home / collection blog. Layout bands are fixed; fill each category below."
          />

          <div className="mb-4 border border-ink/10 bg-[#fafafa] px-4 py-3 text-[12px] leading-relaxed text-ink/65">
            <strong className="font-medium text-ink">Presets only:</strong> pick a
            layout preset per section, then edit text and images. Empty text stays
            empty (no placeholders). Save draft, open authenticated preview, then{" "}
            <strong className="font-medium text-ink">Republish</strong> to push
            live. Linked products go live with the collection.
          </div>

          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(260px,320px)] lg:items-start">
            <div className="min-w-0 space-y-4">
              <CategoryCard
                step="Basics"
                title="Collection identity"
                blurb="Name, period code, publish status — used in nav, shop filters, and the hero."
              >
                <label className="block">
                  <FieldLabel>Title</FieldLabel>
                  <input
                    className="field"
                    value={form.title}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, title: e.target.value }))
                    }
                  />
                </label>
                <label className="block">
                  <FieldLabel>Subtitle</FieldLabel>
                  <input
                    className="field"
                    value={form.subtitle}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, subtitle: e.target.value }))
                    }
                    placeholder="Shown under the hero title"
                  />
                </label>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block">
                    <FieldLabel>Slug</FieldLabel>
                    <input
                      className="field"
                      value={form.slug}
                      onChange={(e) =>
                        setForm((f) => ({ ...f, slug: e.target.value }))
                      }
                      placeholder="auto from title"
                    />
                  </label>
                  <label className="block">
                    <FieldLabel>Period code</FieldLabel>
                    <input
                      className="field font-mono uppercase"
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
                </div>
                <label className="block">
                  <FieldLabel>Staff preview</FieldLabel>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-muted">
                    Opens the storefront magazine for this collection. Requires
                    a signed-in console staff account (email must already be in
                    Users). Draft is shown when you have pending edits — never
                    a public share link.
                  </p>
                </label>
                <div>
                  <p className="mb-1.5 text-[11px] font-medium uppercase tracking-wide text-muted">
                    Status
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {STATUSES.map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setForm((f) => ({ ...f, status: s }))}
                        className={`border px-3 py-1 text-[11px] font-medium transition ${
                          form.status === s
                            ? "border-ink bg-ink text-white"
                            : "border-line bg-white text-ink hover:border-ink/40"
                        }`}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block">
                    <FieldLabel>Nav label</FieldLabel>
                    <input
                      className="field"
                      value={form.navLabel}
                      onChange={(e) =>
                        setForm((f) => ({ ...f, navLabel: e.target.value }))
                      }
                    />
                  </label>
                  <label className="block">
                    <FieldLabel>Sort order</FieldLabel>
                    <input
                      className="field"
                      value={form.sortOrder}
                      onChange={(e) =>
                        setForm((f) => ({ ...f, sortOrder: e.target.value }))
                      }
                    />
                  </label>
                </div>
                <label className="block">
                  <FieldLabel>Publish at (IST)</FieldLabel>
                  <input
                    type="datetime-local"
                    className="field"
                    value={form.publishAt}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, publishAt: e.target.value }))
                    }
                  />
                  <p className="mt-1.5 text-[11px] leading-relaxed text-muted">
                    India Standard Time. Leave empty to publish immediately when
                    you Republish / set LIVE. Future time → SCHEDULED, then auto
                    goes LIVE (products publish with it).
                  </p>
                </label>
                <label className="flex items-center gap-2 text-sm text-ink">
                  <input
                    type="checkbox"
                    checked={form.featuredOnHome}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        featuredOnHome: e.target.checked,
                      }))
                    }
                  />
                  Feature on home (homepage magazine)
                </label>
                <S3ImageField
                  label="Cover (list thumbnail)"
                  value={form.coverImageUrl}
                  folder="collections"
                  onChange={(url) =>
                    setForm((f) => ({ ...f, coverImageUrl: url }))
                  }
                />
              </CategoryCard>

              <CategoryCard
                step="1 · Hero"
                title="Banner"
                blurb="Full-screen banner on phone and desktop. Use one editorial shot with two models together (unisex lookbook) — not the list cover thumbnail. Like oshadi.in."
              >
                <SectionPresetPicker
                  presets={HERO_PRESETS}
                  value={String(hero.preset || defaultPresetId("hero"))}
                  onChange={(id) =>
                    writeSlots({
                      hero: applyPreset(
                        { ...hero, type: "hero" },
                        "hero",
                        id,
                      ),
                    })
                  }
                />
                <S3ImageField
                  label="Hero image (full-screen lookbook)"
                  hint="One image for mobile and desktop. Two models, unisex styling, centered composition — fills the screen under the nav."
                  value={String(hero.imageUrl || form.heroImageUrl || "")}
                  folder="collections"
                  onChange={(url) => {
                    setForm((f) => ({ ...f, heroImageUrl: url }));
                    patchHero({ imageUrl: url });
                  }}
                />
                <label className="block">
                  <FieldLabel>Hero title (optional override)</FieldLabel>
                  <input
                    className="field"
                    value={String(hero.title ?? "")}
                    onChange={(e) => patchHero({ title: e.target.value })}
                    placeholder={form.title || "Uses collection title"}
                  />
                </label>
                <label className="block">
                  <FieldLabel>Hero CTA label</FieldLabel>
                  <input
                    className="field"
                    value={String(hero.ctaLabel || form.look.ctaLabel || "")}
                    onChange={(e) => {
                      const ctaLabel = e.target.value;
                      patchHero({ ctaLabel });
                      setForm((f) => ({
                        ...f,
                        look: { ...f.look, ctaLabel },
                      }));
                    }}
                    placeholder="Shop the collection"
                  />
                </label>
              </CategoryCard>

              <CategoryCard
                step="2 · Story"
                title="Opening story"
                blurb="Preset controls how copy sits with product slides. Edit the text only."
              >
                <SectionPresetPicker
                  presets={STORY_PRESETS}
                  value={String(story.preset || defaultPresetId("story"))}
                  onChange={(id) =>
                    writeSlots({
                      story: applyPreset(
                        { ...story, type: "editorial" },
                        "story",
                        id,
                      ),
                    })
                  }
                />
                <label className="block">
                  <FieldLabel>Story body</FieldLabel>
                  <textarea
                    className="field field-textarea"
                    rows={5}
                    value={String(story.body ?? "")}
                    onChange={(e) => patchStory({ body: e.target.value })}
                    placeholder="Falls back to subtitle if empty"
                  />
                </label>
              </CategoryCard>

              <CategoryCard
                step="3 · Mid look"
                title="Full-bleed look"
                blurb="Preset sets image ratio and framing. Upload the look only."
              >
                <SectionPresetPicker
                  presets={MID_PRESETS}
                  value={String(mid.preset || defaultPresetId("mid"))}
                  onChange={(id) =>
                    writeSlots({
                      mid: applyPreset(
                        { ...mid, type: "lookbook_grid" },
                        "mid",
                        id,
                      ),
                    })
                  }
                />
                <S3ImageField
                  label="Mid look image"
                  value={String(mid.imageUrl ?? "")}
                  folder="collections"
                  onChange={(url) => patchMid({ imageUrl: url })}
                />
              </CategoryCard>

              <CategoryCard
                step="4 · Craft"
                title="Our Craft"
                blurb="One layout preset for all craft cards. Edit label, copy, and image per card."
              >
                <SectionPresetPicker
                  presets={CRAFT_PRESETS}
                  value={String(
                    crafts[0]?.preset || defaultPresetId("craft"),
                  )}
                  onChange={(id) =>
                    writeSlots({
                      crafts: crafts.map((c) =>
                        applyPreset({ ...c, type: "craft_story" }, "craft", id),
                      ),
                    })
                  }
                />
                <div className="space-y-4">
                  {crafts.map((c, index) => (
                    <div key={index} className="border border-ink/10 p-3">
                      <div className="mb-2 flex items-center justify-between">
                        <p className="text-[11px] font-medium uppercase tracking-wide text-muted">
                          Craft {index + 1}
                        </p>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => removeCraft(index)}
                        >
                          Remove
                        </Button>
                      </div>
                      <label className="mb-2 block">
                        <FieldLabel>Label on image</FieldLabel>
                        <input
                          className="field"
                          value={String(c.title ?? "")}
                          onChange={(e) =>
                            patchCraft(index, { title: e.target.value })
                          }
                          placeholder="DYEING"
                        />
                      </label>
                      <label className="mb-2 block">
                        <FieldLabel>Description</FieldLabel>
                        <textarea
                          className="field field-textarea"
                          rows={2}
                          value={String(c.body ?? "")}
                          onChange={(e) =>
                            patchCraft(index, { body: e.target.value })
                          }
                        />
                      </label>
                      <S3ImageField
                        label="Craft image"
                        value={String(c.imageUrl ?? "")}
                        folder="collections"
                        onChange={(url) =>
                          patchCraft(index, { imageUrl: url })
                        }
                      />
                    </div>
                  ))}
                </div>
                <Button size="sm" variant="secondary" onClick={addCraft}>
                  Add craft card
                </Button>
              </CategoryCard>

              <CategoryCard
                step="5 · Products"
                title="Shop tiles & slides"
                blurb="Products in this collection fill magazine carousels and the featured pair. Order is preserved."
              >
                <CollectionProductPicker
                  productIdsText={form.productIdsText}
                  onChange={(productIdsText) =>
                    setForm((f) => ({ ...f, productIdsText }))
                  }
                />
              </CategoryCard>

              <div className="sticky-save flex flex-wrap gap-2">
                <Button loading={busy} onClick={() => void saveDraft()}>
                  {editingId ? "Save draft" : "Create draft"}
                </Button>
                {editingId ? (
                  <Button
                    loading={busy}
                    variant="secondary"
                    onClick={() => void republish()}
                  >
                    Republish
                  </Button>
                ) : null}
                {editingId && baseline ? (
                  <Button
                    variant="ghost"
                    disabled={busy}
                    onClick={resetToBeforeEdit}
                  >
                    Reset
                  </Button>
                ) : null}
                {hasPendingDraft ? (
                  <span className="self-center text-[11px] text-amber-800">
                    Pending draft — live magazine is older
                  </span>
                ) : null}
              </div>
            </div>

            <div className="order-first space-y-3 lg:sticky lg:top-4 lg:order-none">
              <div className="border border-ink/10 bg-white p-4">
                <p className="text-[10px] font-medium uppercase tracking-[0.16em] text-ink/45">
                  Edit preview
                </p>
                <p className="mt-2 text-[12px] leading-relaxed text-ink/55">
                  Authenticated draft view — not{" "}
                  <span className="font-mono text-[11px]">/collections/…</span>.
                  Save draft first so the preview has your latest changes. Only
                  ACTIVE console staff can open it.
                </p>
                {livePreviewHref ? (
                  <button
                    type="button"
                    className="mt-4 inline-flex w-full items-center justify-center border border-ink bg-ink px-3 py-2.5 text-center text-[11px] font-medium uppercase tracking-[0.14em] text-white transition hover:bg-transparent hover:text-ink"
                    onClick={() => {
                      void (async () => {
                        try {
                          if (editingId) await saveDraftQuiet();
                          window.open(livePreviewHref, "_blank", "noreferrer");
                        } catch (e) {
                          toast.error((e as Error).message);
                        }
                      })();
                    }}
                  >
                    Open edit preview
                  </button>
                ) : (
                  <p className="mt-4 border border-dashed border-ink/20 px-3 py-3 text-[12px] text-ink/45">
                    {editingId
                      ? "Opening edit session…"
                      : "Create & save a draft to preview."}
                  </p>
                )}
              </div>
              <div className="border border-dashed border-ink/15 bg-[#fafafa] px-4 py-3 text-[12px] text-ink/50">
                <strong className="text-ink/70">Our Values</strong> — fixed on
                the live magazine. Not edited here.
              </div>
            </div>
          </div>
        </Panel>
      </div>
    </RequireRole>
  );
}

function CollectionsPageRouter() {
  const tab = useSearchParams().get("tab");
  const router = useRouter();
  useEffect(() => {
    if (tab === "models") router.replace("/fit-refs");
  }, [tab, router]);
  if (tab === "models") {
    return <TableSkeleton rows={6} />;
  }
  return <CollectionsEditorPage />;
}

export default function CollectionsPage() {
  return (
    <Suspense fallback={<TableSkeleton rows={6} />}>
      <CollectionsPageRouter />
    </Suspense>
  );
}
