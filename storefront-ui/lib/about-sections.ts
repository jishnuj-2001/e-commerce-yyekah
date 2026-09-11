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

export function isSafeAboutImage(raw: string): boolean {
  const v = raw.trim();
  if (!v || v.length > 2000) return false;
  if (v.startsWith("/") && !v.startsWith("//") && !v.includes("://")) {
    return !v.includes("\\");
  }
  try {
    const u = new URL(v);
    if (u.protocol !== "https:") return false;
    const host = u.hostname.toLowerCase();
    return (
      host === "assets.yyekah.com" ||
      /^assets\.[a-z0-9-]+\.yyekah\.com$/.test(host) ||
      host.endsWith(".cloudfront.net")
    );
  } catch {
    return false;
  }
}

export function parseAboutSections(raw: string | undefined | null): AboutSection[] {
  if (!raw?.trim()) return DEFAULT_ABOUT_SECTIONS;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return DEFAULT_ABOUT_SECTIONS;
    const out: AboutSection[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== "object") continue;
      const title = String((item as { title?: unknown }).title || "")
        .trim()
        .slice(0, 80);
      const body = String((item as { body?: unknown }).body || "")
        .trim()
        .slice(0, 2000);
      const image = String((item as { image?: unknown }).image || "").trim();
      if (!title || !body || !isSafeAboutImage(image)) continue;
      out.push({ title, body, image });
      if (out.length >= 12) break;
    }
    return out.length ? out : DEFAULT_ABOUT_SECTIONS;
  } catch {
    return DEFAULT_ABOUT_SECTIONS;
  }
}

export const DEFAULT_ABOUT_SECTIONS_JSON = JSON.stringify(
  DEFAULT_ABOUT_SECTIONS,
  null,
  2,
);
