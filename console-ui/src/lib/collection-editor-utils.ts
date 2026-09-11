/** Shared helpers for seasonal template collection editor */

import type {
  CollectionLook,
  CollectionSection,
  CollectionStatus,
} from "@/lib/api";
import {
  buildDefaultSections,
  getTemplate,
  normalizeSectionsToTemplate,
  type CollectionTemplateId,
} from "@/lib/collection-templates";

export const DEFAULT_LOOK: CollectionLook = {
  accent: "#0A0A0A",
  background: "#FFFFFF",
  typography: "Calm",
  ctaLabel: "",
  badgeStrip: "",
  templateId: "default",
  featuredProductIds: [],
  announcementEnabled: true,
  announcementText: "",
};

export type EditorForm = {
  title: string;
  slug: string;
  subtitle: string;
  status: CollectionStatus;
  /** Season identifier (e.g. AW26) */
  periodCode: string;
  publishAt: string;
  featuredOnHome: boolean;
  coverImageUrl: string;
  heroImageUrl: string;
  mobileHeroImageUrl: string;
  navLabel: string;
  sortOrder: string;
  productIds: string[];
  featuredProductIds: string[];
  templateId: CollectionTemplateId;
  look: CollectionLook;
  sections: CollectionSection[];
};

export function emptyEditorForm(): EditorForm {
  return {
    title: "",
    slug: "",
    subtitle: "",
    status: "DRAFT",
    periodCode: "",
    publishAt: "",
    featuredOnHome: false,
    coverImageUrl: "",
    heroImageUrl: "",
    mobileHeroImageUrl: "",
    navLabel: "",
    sortOrder: "0",
    productIds: [],
    featuredProductIds: [],
    templateId: "default",
    look: { ...DEFAULT_LOOK },
    sections: buildDefaultSections("default", { title: "" }),
  };
}

/** datetime-local value in Asia/Kolkata (IST). */
export function toIstDatetimeLocal(iso: string | null | undefined): string {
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
export function fromIstDatetimeLocal(local: string): string | null {
  const v = local.trim();
  if (!v) return null;
  const d = new Date(`${v}:00+05:30`);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}

export function parseSections(raw: unknown): CollectionSection[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((s) => {
    const row = (s && typeof s === "object" ? s : {}) as CollectionSection;
    return {
      ...row,
      type: typeof row.type === "string" ? row.type : "editorial",
      key: typeof row.key === "string" ? row.key : undefined,
      title: typeof row.title === "string" ? row.title : "",
      body: typeof row.body === "string" ? row.body : "",
      imageUrl: typeof row.imageUrl === "string" ? row.imageUrl : "",
      visible: row.visible === undefined ? true : Boolean(row.visible),
      videoUrl: typeof row.videoUrl === "string" ? row.videoUrl : "",
      mobileVideoUrl:
        typeof row.mobileVideoUrl === "string" ? row.mobileVideoUrl : "",
      galleryUrls: Array.isArray(row.galleryUrls)
        ? row.galleryUrls.filter((u): u is string => typeof u === "string")
        : [],
      cards: Array.isArray(row.cards) ? row.cards : [],
      textSlides: Array.isArray(row.textSlides) ? row.textSlides : [],
      buttons: Array.isArray(row.buttons)
        ? (row.buttons as { label: string; href: string }[])
        : [],
      productIds: Array.isArray(row.productIds)
        ? (row.productIds as string[])
        : [],
    };
  });
}

export function parseLook(raw: unknown): CollectionLook {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_LOOK };
  const o = raw as CollectionLook;
  const featured = Array.isArray(o.featuredProductIds)
    ? (o.featuredProductIds as unknown[]).filter(
        (id): id is string => typeof id === "string" && id.length > 0,
      )
    : [];
  const templateId = "default";
  return {
    accent: typeof o.accent === "string" ? o.accent : DEFAULT_LOOK.accent,
    background:
      typeof o.background === "string" ? o.background : DEFAULT_LOOK.background,
    typography:
      typeof o.typography === "string" ? o.typography : DEFAULT_LOOK.typography,
    ctaLabel: typeof o.ctaLabel === "string" ? o.ctaLabel : "",
    badgeStrip: typeof o.badgeStrip === "string" ? o.badgeStrip : "",
    templateId,
    featuredProductIds: featured,
    announcementEnabled:
      o.announcementEnabled === undefined
        ? true
        : Boolean(o.announcementEnabled),
    announcementText:
      typeof o.announcementText === "string" ? o.announcementText : "",
  };
}

export const REVEAL_OPTIONS = [
  { value: "fade-up", label: "Fade up" },
  { value: "fade-down", label: "Fade down" },
  { value: "fade-left", label: "Fade left" },
  { value: "fade-right", label: "Fade right" },
  { value: "fade", label: "Fade" },
  { value: "none", label: "None" },
] as const;

export const HEIGHT_PCT_OPTIONS = [
  { value: 25, label: "25% screen" },
  { value: 40, label: "40% screen" },
  { value: 50, label: "50% screen" },
  { value: 70, label: "70% screen" },
  { value: 85, label: "85% screen" },
  { value: 100, label: "Full screen" },
] as const;

export const IMAGE_POSITION_OPTIONS = [
  { value: "center", label: "Center" },
  { value: "top", label: "Top" },
  { value: "bottom", label: "Bottom" },
  { value: "left", label: "Left" },
  { value: "right", label: "Right" },
] as const;

export const CONTENT_POSITION_OPTIONS = [
  { value: "top-left", label: "Top left" },
  { value: "top-center", label: "Top center" },
  { value: "top-right", label: "Top right" },
  { value: "left", label: "Middle left" },
  { value: "center", label: "Middle center" },
  { value: "right", label: "Middle right" },
  { value: "bottom-left", label: "Bottom left" },
  { value: "bottom-center", label: "Bottom center" },
  { value: "bottom-right", label: "Bottom right" },
] as const;

export function sectionLabel(
  s: CollectionSection,
  index: number,
  templateId?: CollectionTemplateId | string,
): string {
  const tpl = getTemplate(templateId);
  const key = String(s.key || "");
  const def = tpl.sections.find((d) => d.key === key);
  const title = String(s.title || "").trim();
  const base = def?.label || String(s.type || "section");
  if (title) return `${base}: ${title}`;
  return `${base} #${index + 1}`;
}

/** Strip unknown free-form junk; keep template sections as authored. */
export function normalizeSectionsForSave(
  sections: CollectionSection[],
): CollectionSection[] {
  return sections.map((s) => ({
    ...s,
    key: typeof s.key === "string" ? s.key : undefined,
    type: typeof s.type === "string" ? s.type : "editorial",
    visible: s.visible === false ? false : true,
    title: typeof s.title === "string" ? s.title : "",
    body: typeof s.body === "string" ? s.body : "",
    imageUrl: typeof s.imageUrl === "string" ? s.imageUrl : "",
    mobileImageUrl:
      typeof s.mobileImageUrl === "string" ? s.mobileImageUrl : "",
    videoUrl: typeof s.videoUrl === "string" ? s.videoUrl : "",
    mobileVideoUrl:
      typeof s.mobileVideoUrl === "string" ? s.mobileVideoUrl : "",
    galleryUrls: Array.isArray(s.galleryUrls)
      ? s.galleryUrls.filter((id): id is string => typeof id === "string")
      : [],
    cards: Array.isArray(s.cards) ? s.cards : [],
    textSlides: Array.isArray(s.textSlides) ? s.textSlides : [],
    copyMode: s.copyMode === "perImage" ? "perImage" : "single",
    productIds: Array.isArray(s.productIds)
      ? s.productIds.filter((id): id is string => typeof id === "string")
      : [],
    buttons: Array.isArray(s.buttons)
      ? s.buttons
          .filter(
            (b): b is { label: string; href: string } =>
              !!b &&
              typeof b === "object" &&
              typeof (b as { label?: unknown }).label === "string" &&
              typeof (b as { href?: unknown }).href === "string",
          )
          .map((b) => ({ label: b.label, href: b.href }))
      : [],
  }));
}

export function collectionDraftPayload(form: EditorForm) {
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
      String(hero?.mobileImageUrl || form.mobileHeroImageUrl).trim() || null,
    navLabel: form.navLabel.trim() || null,
    lookJson: look,
    sectionsJson: sections,
    productIds: form.productIds,
  };
}

export function collectionEditorSnapshot(form: EditorForm): string {
  return JSON.stringify({
    ...collectionDraftPayload(form),
    slug: form.slug,
    sortOrder: form.sortOrder,
  });
}

export function applyTemplateSwitch(
  form: EditorForm,
  nextId: CollectionTemplateId,
): EditorForm {
  const sections = normalizeSectionsToTemplate(
    nextId,
    form.sections,
    {
      title: form.title,
      subtitle: form.subtitle,
      periodCode: form.periodCode,
    },
    { applyLayout: true },
  );
  return {
    ...form,
    templateId: nextId,
    look: { ...form.look, templateId: nextId },
    sections,
  };
}

export { buildDefaultSections, normalizeSectionsToTemplate, getTemplate };
