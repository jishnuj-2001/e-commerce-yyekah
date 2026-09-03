/**
 * Seasonal collection templates — fixed section set, layout/motion vary by template.
 * Content is editable; structure is not free-form.
 */

import type { CollectionSection } from "@/lib/api";

export type CollectionTemplateId = "default";

export type SectionKey = "hero" | "overview" | "photoshoot" | "craft";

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
  name: "Default template",
  tagline: "Hero, overview, photoshoot, cards",
  aesthetic:
    "Full-screen hero under nav, wide overview carousel, bordered photoshoot, and larger craft cards.",
  sections: [
    {
      key: "hero",
      type: "hero",
      label: "Hero",
      description:
        "Full-screen video with image fallback. Glass panel: season, name, explore.",
      defaultVisible: true,
      layout: {
        contentPosition: "left",
        imageFit: "cover",
        imagePosition: "center",
        titleMode: "text",
        titleInImage: true,
        viewportHeightPct: 100,
        reveal: "fade",
        revealText: "fade",
        revealMedia: "fade",
        gradientSides: {
          top: true,
          bottom: true,
          left: true,
          right: true,
          intensity: 55,
        },
      },
    },
    {
      key: "overview",
      type: "overview",
      label: "Overview",
      description:
        "Wide auto image carousel (~75%) with editable title and body on glass.",
      defaultVisible: true,
      layout: {
        reveal: "fade-up",
        revealText: "fade-up",
        revealMedia: "fade",
      },
    },
    {
      key: "photoshoot",
      type: "photoshoot",
      label: "Photoshoot",
      description:
        "3:4 campaign slideshow with an animated product tile on the right.",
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
      label: "Cards",
      description:
        "Square stacked cards with on-image copy, plus an auto text carousel beside them.",
      defaultVisible: true,
      layout: {
        craftMode: "auto",
        reveal: "fade-up",
        revealText: "fade",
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
    const base: CollectionSection = {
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
    if (def.key === "hero") {
      return {
        ...base,
        title: opts.title,
        body: opts.subtitle || "",
        ctaLabel: "Explore Collection",
        ctaHref: shop,
        contentPosition: "left",
      };
    }
    if (def.key === "overview") {
      return {
        ...base,
        title: "The season",
        body: opts.subtitle || "Campaign stills — paced looks across the drop.",
        galleryUrls: [],
      };
    }
    if (def.key === "photoshoot") {
      return {
        ...base,
        title: "",
        galleryUrls: [],
      };
    }
    if (def.key === "craft") {
      return {
        ...base,
        title: "",
        craftMode: "auto",
        cards: [
          {
            imageUrl: "",
            title: "Handloom",
            body: "Cloth from loom and dye vat — paced for the people who make each piece.",
          },
        ],
        textSlides: [
          {
            heading: "Made once",
            body: "When a size sells through, it stays gone. We produce once per season.",
          },
          {
            heading: "Unisex cut",
            body: "One pattern, two references — so you can read the drape both ways.",
          },
        ],
      };
    }
    return base;
  });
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
  const byKey = new Map<string, CollectionSection>();
  for (const s of sections) {
    const k = String(s.key || "");
    if (
      k === "hero" ||
      k === "overview" ||
      k === "photoshoot" ||
      k === "craft"
    ) {
      byKey.set(k, s);
    } else if (s.type === "hero" && !byKey.has("hero")) byKey.set("hero", s);
    else if (s.type === "overview" && !byKey.has("overview")) {
      byKey.set("overview", { ...s, key: "overview", type: "overview" });
    } else if (
      (s.type === "lookbook" ||
        s.type === "lookbook_grid" ||
        s.type === "photoshoot") &&
      !byKey.has("photoshoot")
    ) {
      byKey.set("photoshoot", { ...s, key: "photoshoot", type: "photoshoot" });
    } else if (
      (s.type === "craft_notes" || s.type === "craft_story") &&
      !byKey.has("craft")
    ) {
      byKey.set("craft", { ...s, key: "craft", type: "craft_notes" });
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

export const SHARED_KEYS: SectionKey[] = [
  "hero",
  "overview",
  "photoshoot",
  "craft",
];
