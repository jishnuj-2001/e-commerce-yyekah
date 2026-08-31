const API_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api";

export type CollectionSection = {
  type: string;
  title?: string;
  body?: string;
  imageUrl?: string;
  height?: "full" | "tall" | "medium" | "short" | "auto";
  aspect?: "full" | "21/9" | "16/9" | "4/5" | "3/4" | "1/1" | "auto";
  orientation?: "image-left" | "image-right" | "stack" | "overlay";
  width?: "full" | "contained" | "narrow";
  align?: "left" | "center" | "right";
  titleMode?: "text" | "image" | "none";
  titleImageUrl?: string;
  titleInImage?: boolean;
  ctaLabel?: string;
  ctaHref?: string;
  preset?: string;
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
  sections: CollectionSection[];
  look: {
    accent?: string;
    background?: string;
    typography?: string;
    ctaLabel?: string;
    badgeStrip?: string;
  };
  navLabel: string;
  products: {
    id: string;
    name: string;
    slug: string;
    price: number;
    compareAt: number | null;
    images: string[];
    sizes: string[];
    stock?: Record<string, number>;
    badges: { slug: string; label: string; iconUrl: string | null }[];
  }[];
};

async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    next: { revalidate: 30 },
  });
  if (!res.ok) {
    throw new Error(`Failed to load ${path} (${res.status})`);
  }
  return res.json() as Promise<T>;
}

export function getFeaturedCollection() {
  return getJson<PublicCollection | null>("/collections/featured");
}

/** Client-side featured fetch (no Next cache tags). */
export async function getFeaturedCollectionClient(): Promise<PublicCollection | null> {
  try {
    const res = await fetch(`${API_URL}/collections/featured`, {
      cache: "no-store",
    });
    if (!res.ok) return null;
    return (await res.json()) as PublicCollection | null;
  } catch {
    return null;
  }
}

export function listCollections() {
  return getJson<PublicCollection[]>("/collections");
}

/** Client-side list (no Next cache). */
export async function listCollectionsClient(): Promise<PublicCollection[]> {
  try {
    const res = await fetch(`${API_URL}/collections`, { cache: "no-store" });
    if (!res.ok) return [];
    return (await res.json()) as PublicCollection[];
  } catch {
    return [];
  }
}

export function getCollectionBySlug(slug: string) {
  return getJson<PublicCollection>(`/collections/${encodeURIComponent(slug)}`);
}

export async function submitInterest(input: {
  email: string;
  productId: string;
  size?: string;
  collectionId?: string;
  note?: string;
}) {
  const res = await fetch(`${API_URL}/interest`, {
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
