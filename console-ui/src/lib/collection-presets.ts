import type { CollectionSection } from "@/lib/api";

export type SectionPreset = {
  id: string;
  label: string;
  hint: string;
  /** Layout fields baked into the section when this preset is selected. */
  layout: Partial<CollectionSection>;
};

export const HERO_PRESETS: SectionPreset[] = [
  {
    id: "hero-fullbleed",
    label: "Full screen",
    hint: "Fills phone and desktop · two models / unisex lookbook art",
    layout: {
      aspect: "full",
      height: "full",
      orientation: "overlay",
      align: "center",
      titleMode: "text",
      titleInImage: true,
    },
  },
  {
    id: "hero-cinematic",
    label: "Cinematic",
    hint: "Wide 21:9 · same full-screen frame · title on image",
    layout: {
      aspect: "21/9",
      height: "full",
      orientation: "overlay",
      align: "center",
      titleMode: "text",
      titleInImage: true,
    },
  },
  {
    id: "hero-portrait",
    label: "Portrait band",
    hint: "Shorter hero · not full viewport",
    layout: {
      aspect: "4/5",
      height: "tall",
      orientation: "overlay",
      align: "center",
      titleMode: "text",
      titleInImage: true,
    },
  },
];

export const STORY_PRESETS: SectionPreset[] = [
  {
    id: "story-aside",
    label: "Story aside",
    hint: "Serif copy beside product slides",
    layout: {
      orientation: "image-right",
      align: "left",
      width: "contained",
    },
  },
  {
    id: "story-stack",
    label: "Story stack",
    hint: "Copy above slides on all sizes",
    layout: {
      orientation: "stack",
      align: "left",
      width: "contained",
    },
  },
];

export const MID_PRESETS: SectionPreset[] = [
  {
    id: "mid-wide",
    label: "Wide look",
    hint: "Full-bleed landscape · add title & body below the photo",
    layout: {
      aspect: "21/9",
      orientation: "overlay",
      align: "center",
      width: "full",
    },
  },
  {
    id: "mid-tall",
    label: "Tall look",
    hint: "Portrait 3:4 · photoshoot with text below",
    layout: {
      aspect: "3/4",
      orientation: "overlay",
      align: "center",
      width: "contained",
    },
  },
  {
    id: "mid-square",
    label: "Square look",
    hint: "Centered 1:1 · photoshoot with text below",
    layout: {
      aspect: "1/1",
      orientation: "overlay",
      align: "center",
      width: "narrow",
    },
  },
];

export const CRAFT_PRESETS: SectionPreset[] = [
  {
    id: "craft-alternate",
    label: "Alternate",
    hint: "Image L/R flips each row",
    layout: {
      aspect: "1/1",
      orientation: "image-left",
      align: "left",
    },
  },
  {
    id: "craft-stack",
    label: "Stack",
    hint: "Image above copy always",
    layout: {
      aspect: "4/5",
      orientation: "stack",
      align: "left",
    },
  },
  {
    id: "craft-overlay",
    label: "Overlay",
    hint: "Title on image · body below",
    layout: {
      aspect: "3/4",
      orientation: "overlay",
      align: "center",
    },
  },
];

export function presetsForType(
  type: "hero" | "story" | "mid" | "craft",
): SectionPreset[] {
  if (type === "hero") return HERO_PRESETS;
  if (type === "story") return STORY_PRESETS;
  if (type === "mid") return MID_PRESETS;
  return CRAFT_PRESETS;
}

export function defaultPresetId(
  type: "hero" | "story" | "mid" | "craft",
): string {
  return presetsForType(type)[0]!.id;
}

export function findPreset(
  type: "hero" | "story" | "mid" | "craft",
  id?: string | null,
): SectionPreset {
  const list = presetsForType(type);
  return list.find((p) => p.id === id) || list[0]!;
}

/** Merge preset layout onto a section (keeps title/body/image/cta content). */
export function applyPreset(
  section: CollectionSection,
  type: "hero" | "story" | "mid" | "craft",
  presetId: string,
): CollectionSection {
  const preset = findPreset(type, presetId);
  return {
    ...section,
    ...preset.layout,
    preset: preset.id,
    type: section.type,
    title: section.title,
    body: section.body,
    imageUrl: section.imageUrl,
    mobileImageUrl: section.mobileImageUrl,
    titleImageUrl: section.titleImageUrl,
    ctaLabel: section.ctaLabel,
    ctaHref: section.ctaHref,
    productIds: section.productIds,
    reveal: section.reveal,
  };
}
