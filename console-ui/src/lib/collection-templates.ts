/**
 * Seasonal collection templates — fixed section set, layout/motion vary by template.
 * Content is editable; structure is not free-form.
 */

import type { CollectionSection } from "@/lib/api";

export type CollectionTemplateId = "default";

export type SectionKey =
  | "hero"
  | "stories"
  | "overview"
  | "reels"
  | "lookbook"
  | "shop"
  | "craft"
  | "close";

export type TemplateSectionDef = {
  key: SectionKey;
  type: string;
  label: string;
  description: string;
  defaultVisible: boolean;
  layout: Partial<CollectionSection>;
};

export type CollectionTemplate = {
  id: CollectionTemplateId;
  name: string;
  tagline: string;
  aesthetic: string;
  sections: TemplateSectionDef[];
};

export const CRAFT_HEADING_MAX = 48;
export const CRAFT_BODY_MAX = 280;

export const TEMPLATE_DEFAULT: CollectionTemplate = {
  id: "default",
  name: "Atelier magazine",
  tagline: "Hero, looks, overview, frames, lookbook, shop, craft, close",
    aesthetic:
    "One magazine layout. Edit copy, stills, video, and product links — layout stays the same.",
  sections: [
    {
      key: "hero",
      type: "hero",
      label: "Hero",
      description:
        "Full-bleed film with still fallback. Season, title, and shop link.",
      defaultVisible: true,
      layout: {
        contentPosition: "bottom-left",
        imageFit: "cover",
        imagePosition: "center",
        titleMode: "text",
        titleInImage: true,
        viewportHeightPct: 100,
        reveal: "fade",
        revealText: "fade",
        revealMedia: "fade",
        gradientSides: {
          top: false,
          bottom: true,
          left: false,
          right: false,
          intensity: 42,
        },
      },
    },
    {
      key: "stories",
      type: "stories",
      label: "Looks",
      description: "Portrait looks on a slow marquee. Each still can open a product.",
      defaultVisible: true,
      layout: {
        reveal: "fade-up",
        revealText: "fade-up",
        revealMedia: "fade",
      },
    },
    {
      key: "overview",
      type: "overview",
      label: "Overview",
      description: "Typographic masthead plus staggered still grid with captions.",
      defaultVisible: true,
      layout: {
        reveal: "fade-up",
        revealText: "fade-up",
        revealMedia: "fade",
      },
    },
    {
      key: "reels",
      type: "reels",
      label: "Frames",
      description:
        "Full-bleed collage like the hero: 16:9, two 9:16 flush beside each other, 16:9. No gaps. Each frame can open a product.",
      defaultVisible: true,
      layout: {
        reveal: "fade-up",
        revealText: "fade-up",
        revealMedia: "fade",
      },
    },
    {
      key: "lookbook",
      type: "lookbook",
      label: "Lookbook",
      description: "Instant-camera stills — abstract polaroids, pictures only.",
      defaultVisible: true,
      layout: {
        reveal: "fade-up",
        revealText: "fade-up",
        revealMedia: "fade",
      },
    },
    {
      key: "shop",
      type: "product_rail",
      label: "Shop",
      description: "Shoppable product rail from this collection.",
      defaultVisible: true,
      layout: {
        reveal: "fade-up",
        revealText: "fade-up",
        revealMedia: "fade",
      },
    },
    {
      key: "craft",
      type: "craft_notes",
      label: "Craft",
      description: "Card carousel of craft stills beside rotating notes.",
      defaultVisible: true,
      layout: {
        craftMode: "auto",
        reveal: "fade-up",
        revealText: "fade",
        revealMedia: "fade",
      },
    },
    {
      key: "close",
      type: "cta_band",
      label: "Close",
      description: "Pull-quote and rectangular CTA to shop.",
      defaultVisible: true,
      layout: {
        reveal: "fade-up",
        revealText: "fade-up",
        revealMedia: "fade",
      },
    },
  ],
};

export const COLLECTION_TEMPLATES: Record<
  CollectionTemplateId,
  CollectionTemplate
> = {
  default: TEMPLATE_DEFAULT,
};

export const TEMPLATE_LIST = [TEMPLATE_DEFAULT];

export function getTemplate(id?: string | null): CollectionTemplate {
  void id;
  return TEMPLATE_DEFAULT;
}

/** Inspector labels that must not print on the live magazine. */
export function magazineBandHeading(raw?: string | null): string {
  const t = String(raw || "").trim();
  if (!t) return "";
  if (
    /^(looks?|frames?|lookbook|overview|stories|on camera|the season|hero|craft|close)$/i.test(
      t,
    )
  ) {
    return "";
  }
  return t;
}

export function defaultShopHref(periodCode: string): string {
  const code = periodCode.trim();
  if (code) return `/shop?collection=${encodeURIComponent(code)}`;
  return "/shop";
}

export function mapPanelAlign(
  raw: unknown,
):
  | "left"
  | "center"
  | "right"
  | "top-left"
  | "top-center"
  | "top-right"
  | "bottom-left"
  | "bottom-center"
  | "bottom-right" {
  const v = String(raw || "left").toLowerCase().trim();
  const allowed = new Set([
    "left",
    "center",
    "right",
    "top-left",
    "top-center",
    "top-right",
    "bottom-left",
    "bottom-center",
    "bottom-right",
  ]);
  if (allowed.has(v)) {
    return v as ReturnType<typeof mapPanelAlign>;
  }
  if (v.includes("top") && v.includes("left")) return "top-left";
  if (v.includes("top") && v.includes("right")) return "top-right";
  if (v.includes("top")) return "top-center";
  if (v.includes("bottom") && v.includes("left")) return "bottom-left";
  if (v.includes("bottom") && v.includes("right")) return "bottom-right";
  if (v.includes("bottom")) return "bottom-center";
  if (v.includes("left")) return "left";
  if (v.includes("right")) return "right";
  return "center";
}

function emptySection(
  def: TemplateSectionDef,
): CollectionSection {
  return {
    ...def.layout,
    key: def.key,
    type: def.type,
    visible: def.defaultVisible,
    title: "",
    body: "",
    imageUrl: "",
    mobileImageUrl: "",
    videoUrl: "",
    mobileVideoUrl: "",
    galleryUrls: [],
    productIds: [],
    buttons: [],
    ctaLabel: "",
    ctaHref: "",
    cards: [],
    textSlides: [],
  };
}

/** Build default sectionsJson for a new collection from a template. */
export function buildDefaultSections(
  templateId: CollectionTemplateId | string,
  opts: {
    title: string;
    subtitle?: string;
    periodCode?: string;
  },
): CollectionSection[] {
  const tpl = getTemplate(templateId);
  const shop = defaultShopHref(opts.periodCode || "");
  return tpl.sections.map((def) => {
    const base = emptySection(def);
    if (def.key === "hero") {
      return {
        ...base,
        title: opts.title,
        body: opts.subtitle || "",
        ctaLabel: "Explore Collection",
        ctaHref: shop,
        contentPosition: "bottom-left",
      };
    }
    if (def.key === "stories") {
      return {
        ...base,
        title: "",
        cards: [
          { title: "", body: "", imageUrl: "" },
          { title: "", body: "", imageUrl: "" },
          { title: "", body: "", imageUrl: "" },
        ],
      };
    }
    if (def.key === "overview") {
      return {
        ...base,
        title: "The season",
        body: "Cloth from vat and loom — paced for the people who make each piece.",
        galleryUrls: [],
      };
    }
    if (def.key === "reels") {
      return {
        ...base,
        title: "Frames",
        body: "",
        cards: [
          { imageUrl: "", videoUrl: "" },
          { imageUrl: "", videoUrl: "" },
          { imageUrl: "", videoUrl: "" },
          { imageUrl: "", videoUrl: "" },
        ],
      };
    }
    if (def.key === "lookbook") {
      return {
        ...base,
        title: "Lookbook",
        galleryUrls: [],
      };
    }
    if (def.key === "shop") {
      return {
        ...base,
        title: "The drop",
        ctaLabel: "Shop the collection",
        ctaHref: shop,
      };
    }
    if (def.key === "craft") {
      return {
        ...base,
        title: "Made once",
        body: "When a size sells through, it stays gone. We produce once per season.",
        craftMode: "auto",
        cards: [
          {
            imageUrl: "",
            title: "Handloom",
            body: "Cloth from loom and dye vat — paced for the people who make each piece.",
          },
        ],
      };
    }
    if (def.key === "close") {
      return {
        ...base,
        title: "Buy less. Choose better. Wear longer.",
        body: opts.subtitle || "",
        ctaLabel: "Shop the collection",
        ctaHref: shop,
      };
    }
    return base;
  });
}

function keyFromLegacy(s: CollectionSection): SectionKey | null {
  const k = String(s.key || "");
  if (
    k === "hero" ||
    k === "stories" ||
    k === "overview" ||
    k === "reels" ||
    k === "lookbook" ||
    k === "shop" ||
    k === "craft" ||
    k === "close"
  ) {
    return k;
  }
  if (k === "photoshoot") return "lookbook";
  const t = String(s.type || "");
  if (t === "hero") return "hero";
  if (t === "stories") return "stories";
  if (t === "overview") return "overview";
  if (t === "reels" || t === "video") return "reels";
  if (t === "lookbook" || t === "lookbook_grid" || t === "photoshoot") {
    return "lookbook";
  }
  if (t === "product_rail") return "shop";
  if (t === "craft_notes" || t === "craft_story") return "craft";
  if (t === "cta_band" || t === "quote") return "close";
  return null;
}

/** Ensure sections match template keys (migrate free-form / old templates → default). */
export function normalizeSectionsToTemplate(
  templateId: CollectionTemplateId | string,
  sections: CollectionSection[],
  meta: { title: string; subtitle?: string; periodCode?: string },
  opts?: { applyLayout?: boolean },
): CollectionSection[] {
  const tpl = getTemplate(templateId);
  const applyLayout = opts?.applyLayout === true;
  const byKey = new Map<SectionKey, CollectionSection>();
  for (const s of sections) {
    const mapped = keyFromLegacy(s);
    if (mapped && !byKey.has(mapped)) {
      byKey.set(mapped, { ...s, key: mapped });
    }
  }

  const defaults = buildDefaultSections("default", meta);
  return tpl.sections.map((def, i) => {
    const existing = byKey.get(def.key);
    const fallback = defaults[i];
    if (!existing) return fallback;

    const galleryUrls = Array.isArray(existing.galleryUrls)
      ? existing.galleryUrls.filter(
          (u): u is string => typeof u === "string" && u.length > 0,
        )
      : [
          String(existing.imageUrl || ""),
          String(existing.mobileImageUrl || ""),
        ].filter(Boolean);

    const cards = Array.isArray(existing.cards)
      ? existing.cards
      : existing.type === "craft_story"
        ? [
            {
              imageUrl: String(existing.imageUrl || ""),
              title: String(existing.title || ""),
              body: String(existing.body || ""),
            },
          ]
        : fallback.cards;

    const merged: CollectionSection = {
      ...existing,
      key: def.key,
      type: def.type,
      contentPosition: mapPanelAlign(existing.contentPosition),
      galleryUrls,
      cards,
      textSlides: Array.isArray(existing.textSlides)
        ? existing.textSlides
        : fallback.textSlides,
      craftMode: existing.craftMode === "manual" ? "manual" : "auto",
      visible:
        existing.visible === undefined
          ? def.defaultVisible
          : Boolean(existing.visible),
    };

    if (applyLayout) {
      return {
        ...merged,
        ...def.layout,
        title: merged.title,
        body: merged.body,
        imageUrl: merged.imageUrl,
        mobileImageUrl: merged.mobileImageUrl,
        videoUrl: merged.videoUrl,
        mobileVideoUrl: merged.mobileVideoUrl,
        galleryUrls: merged.galleryUrls,
        productIds: merged.productIds,
        ctaLabel: merged.ctaLabel,
        ctaHref: merged.ctaHref,
        buttons: merged.buttons,
        cards: merged.cards,
        textSlides: merged.textSlides,
        craftMode: merged.craftMode,
        gradientSides: merged.gradientSides ?? def.layout.gradientSides,
        contentPosition: mapPanelAlign(
          merged.contentPosition || def.layout.contentPosition,
        ),
        visible: merged.visible,
        key: def.key,
        type: def.type,
      };
    }

    return {
      ...def.layout,
      ...merged,
      key: def.key,
      type: def.type,
      contentPosition: mapPanelAlign(
        merged.contentPosition || def.layout.contentPosition,
      ),
    };
  });
}

export function sectionVisible(s: CollectionSection): boolean {
  return s.visible !== false;
}

export const SHARED_KEYS: SectionKey[] = TEMPLATE_DEFAULT.sections.map(
  (s) => s.key,
);
