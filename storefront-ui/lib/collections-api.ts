import { getCatalogMarketHandle, isMarketsEnabled } from "@/lib/markets";
import { getApiUrl } from "@/lib/runtime-config";

export type CollectionSection = {
  type: string;
  key?: string;
  visible?: boolean;
  title?: string;
  body?: string;
  imageUrl?: string;
  mobileImageUrl?: string;
  videoUrl?: string;
  mobileVideoUrl?: string;
  galleryUrls?: string[];
  height?: "full" | "tall" | "medium" | "short" | "auto";
  viewportHeightPct?: number;
  aspect?: "full" | "21/9" | "16/9" | "9/16" | "4/5" | "3/4" | "1/1" | "auto";
  orientation?: "image-left" | "image-right" | "stack" | "overlay";
  width?: "full" | "contained" | "narrow";
  align?: "left" | "center" | "right";
  contentPosition?: string;
  imageFit?: string;
  imagePosition?: string;
  titleMode?: "text" | "image" | "none";
  titleImageUrl?: string;
  titleInImage?: boolean;
  ctaLabel?: string;
  ctaHref?: string;
  buttons?: { label: string; href: string }[];
  preset?: string;
  productIds?: string[];
  reveal?: string;
  revealText?: string;
  revealMedia?: string;
  gradientSides?: {
    top?: boolean;
    bottom?: boolean;
    left?: boolean;
    right?: boolean;
    intensity?: number;
  };
  cards?: {
    imageUrl?: string;
    videoUrl?: string;
    title?: string;
    body?: string;
    productId?: string;
  }[];
  textSlides?: { heading?: string; body?: string }[];
  copyMode?: "single" | "perImage" | string;
  craftMode?: string;
  [key: string]: unknown;
};

export type PublicCollection = {
  id: string;
  slug: string;
  title: string;
  subtitle: string | null;
  status: string;
  periodCode: string | null;
  publishAt: string | null;
  featuredOnHome: boolean;
  coverImageUrl: string | null;
  heroImageUrl: string | null;
  mobileHeroImageUrl?: string | null;
  sections: CollectionSection[];
  look: {
    accent?: string;
    background?: string;
    typography?: string;
    ctaLabel?: string;
    badgeStrip?: string;
    templateId?: string;
    featuredProductIds?: string[];
    announcementEnabled?: boolean;
    announcementText?: string;
  };
  navLabel: string;
  products: {
    id: string;
    name: string;
    slug: string;
    price: number;
    compareAt: number | null;
    currencyCode?: string;
    images: string[];
    sizes: string[];
    stock?: Record<string, number>;
    badges: { slug: string; label: string; iconUrl: string | null }[];
  }[];
  otherCollections?: PublicCollectionSibling[];
};

export type PublicCollectionSibling = {
  slug: string;
  title: string;
  subtitle: string | null;
  periodCode: string | null;
  navLabel?: string | null;
  coverImageUrl: string | null;
  heroImageUrl: string | null;
  mobileHeroImageUrl?: string | null;
  stillImageUrl?: string | null;
  productCount?: number | null;
};

async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(`${getApiUrl()}${path}`, {
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(`Failed to load ${path} (${res.status})`);
  }
  return res.json() as Promise<T>;
}

function marketQuery(handle?: string | null): string {
  if (!isMarketsEnabled()) return "";
  const market = handle?.trim() || getCatalogMarketHandle();
  return market ? `?market=${encodeURIComponent(market)}` : "";
}

function withMarket(path: string, handle?: string | null): string {
  const q = marketQuery(handle);
  if (!q) return path;
  return path.includes("?") ? `${path}&${q.slice(1)}` : `${path}${q}`;
}

export function getFeaturedCollection(market?: string) {
  return getJson<PublicCollection | null>(
    withMarket("/collections/featured", market),
  );
}

/** Client-side featured fetch (no Next cache tags). */
export async function getFeaturedCollectionClient(
  market?: string,
): Promise<PublicCollection | null> {
  try {
    const res = await fetch(
      `${getApiUrl()}${withMarket("/collections/featured", market)}`,
      { cache: "no-store" },
    );
    if (!res.ok) return null;
    return (await res.json()) as PublicCollection | null;
  } catch {
    return null;
  }
}

export function listCollections(market?: string) {
  return getJson<PublicCollection[]>(withMarket("/collections", market));
}

/** Client-side list (no Next cache). */
export async function listCollectionsClient(
  market?: string,
): Promise<PublicCollection[]> {
  try {
    const res = await fetch(
      `${getApiUrl()}${withMarket("/collections", market)}`,
      { cache: "no-store" },
    );
    if (!res.ok) return [];
    return (await res.json()) as PublicCollection[];
  } catch {
    return [];
  }
}

export function getCollectionBySlug(slug: string, market?: string) {
  return getJson<PublicCollection>(
    withMarket(`/collections/${encodeURIComponent(slug)}`, market),
  );
}

export async function getCollectionBySlugClient(
  slug: string,
  market?: string,
): Promise<PublicCollection | null> {
  try {
    const res = await fetch(
      `${getApiUrl()}${withMarket(`/collections/${encodeURIComponent(slug)}`, market)}`,
      { cache: "no-store" },
    );
    if (!res.ok) return null;
    return (await res.json()) as PublicCollection;
  } catch {
    return null;
  }
}

/** Shop PLP banner — single collection by slug or period code, no product payload. */
export async function getCollectionBannerClient(
  slugOrPeriod: string,
): Promise<PublicCollection | null> {
  const key = slugOrPeriod.trim();
  if (!key) return null;
  try {
    const res = await fetch(
      `${getApiUrl()}/collections/${encodeURIComponent(key)}/banner`,
      { cache: "no-store" },
    );
    if (!res.ok) return null;
    return (await res.json()) as PublicCollection;
  } catch {
    return null;
  }
}

export async function submitInterest(input: {
  email: string;
  productId: string;
  size?: string;
  collectionId?: string;
  note?: string;
}) {
  const res = await fetch(`${getApiUrl()}/interest`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(
      (err as { message?: string }).message || "Could not save interest",
    );
  }
  return res.json();
}
