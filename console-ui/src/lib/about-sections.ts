export type AboutSection = {
  title: string;
  body: string;
  image: string;
};

export const DEFAULT_ABOUT_SECTIONS: AboutSection[] = [
  {
    title: "Soil & seed",
    body: "We start with fibre that can return to the earth. Regenerative choices over endless restock — cotton, linen, and plant dyes chosen for breath and longevity.",
    image: "/editorial/values-cotton.png",
  },
  {
    title: "Dyeing",
    body: "Indigo and mineral baths set by hand. Colour that ages with you, not plastics that wash out in a season.",
    image: "/editorial/craft-dyeing.png",
  },
  {
    title: "Handloom",
    body: "Cloth woven once per edition with weaving communities. No mill overruns. Each yard is counted into a limited cut.",
    image: "/editorial/hero-lookbook.png",
  },
  {
    title: "Community",
    body: "Fair-paced work, living wages where we can influence them, and pieces made with people who know the loom — not anonymous factory lines.",
    image: "/editorial/values-cotton.png",
  },
  {
    title: "Wear longer",
    body: "When a size sells through, it stays gone. We would rather you repair and restyle than chase the next drop of the same SKU.",
    image: "/editorial/craft-dyeing.png",
  },
];

export function parseAboutSections(raw: string | undefined | null): AboutSection[] {
  if (!raw?.trim()) return DEFAULT_ABOUT_SECTIONS.map((s) => ({ ...s }));
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed) || !parsed.length) {
      return DEFAULT_ABOUT_SECTIONS.map((s) => ({ ...s }));
    }
    return parsed.slice(0, 12).map((item) => {
      const row = item && typeof item === "object" ? item : {};
      return {
        title: String((row as { title?: unknown }).title || "").slice(0, 80),
        body: String((row as { body?: unknown }).body || "").slice(0, 2000),
        image: String((row as { image?: unknown }).image || "").slice(0, 2000),
      };
    });
  } catch {
    return DEFAULT_ABOUT_SECTIONS.map((s) => ({ ...s }));
  }
}
