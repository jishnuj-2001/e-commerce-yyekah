import { Product } from "@/types";
import { MOCK_PRODUCTS } from "@/lib/mock-data";
import { getCatalogMarketHandle } from "@/lib/markets";
import { getApiUrl, isApiCatalogConfigured } from "@/lib/runtime-config";

/** In-memory full-list cache — cart/currency sync only. */
let catalogCache: { at: number; market?: string; products: Product[] } | null =
  null;
const CATALOG_CACHE_MS = 60_000;
const CATALOG_SERVER_PAGE_MAX = 48;
const PAGE_CACHE_TTL_MS = 45_000;
const PAGE_CACHE_MAX = 24;

export function invalidateCatalogCache() {
  catalogCache = null;
  clearCatalogPageCache();
}

type ApiProduct = Product & {
  slug?: string;
  isOriginal?: boolean;
  onOffer?: boolean;
  badges?: string[];
  craftBadges?: Product["craftBadges"];
  models?: Product["models"];
  metaobjects?: Product["metaobjects"];
  collection?: string;
  occasion?: string;
  care?: string;
  colorHex?: string;
  attributes?: Product["attributes"];
  measurements?: Product["measurements"];
  lookProductIds?: string[];
  currencyCode?: string;
};

export type AttributeFacetOption = {
  value: string;
  label: string;
  hex?: string | null;
  count: number;
};

export type AttributeFacet = {
  key: string;
  label: string;
  uiType: "TEXT" | "SELECT" | "MULTI_SELECT" | "SWATCH" | "BOOLEAN";
  primary: boolean;
  group?: string | null;
  options: AttributeFacetOption[];
};

export type CatalogFacets = {
  categories: string[];
  collections: string[];
  occasions: string[];
  colors: string[];
  fabrics: string[];
  sizes: string[];
  price: { min: number; max: number };
  attributes?: AttributeFacet[];
  offerFilter?: {
    show: boolean;
    activeCount: number;
    offers?: { code: string; label: string; appliesTo?: string }[];
  };
};

export type CatalogPageParams = {
  category?: string;
  collection?: string;
  occasion?: string;
  badge?: string;
  q?: string;
  size?: string;
  color?: string;
  fabric?: string;
  /** Dynamic attribute filters keyed by definition key */
  attrs?: Record<string, string[]>;
  priceMin?: number;
  priceMax?: number;
  isOriginal?: boolean;
  onOffer?: boolean;
  /** Coupon code from `?offer=<code>` (not `1`). */
  offerCode?: string;
  sort?: "newest" | "price_asc" | "price_desc" | "name" | "featured";
  page?: number;
  pageSize?: number;
  /** Market handle — defaults to active cookie selection when markets enabled. */
  market?: string;
};

export type CatalogPageResult = {
  items: Product[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  facets?: CatalogFacets;
};

const pageCache = new Map<string, { at: number; result: CatalogPageResult }>();

function clearCatalogPageCache() {
  pageCache.clear();
}

function pageCacheKey(
  params: CatalogPageParams & { page: number; pageSize: number },
): string {
  return JSON.stringify({
    page: params.page,
    pageSize: params.pageSize,
    category: params.category ?? null,
    collection: params.collection ?? null,
    occasion: params.occasion ?? null,
    badge: params.badge ?? null,
    q: params.q ?? null,
    size: params.size ?? null,
    color: params.color ?? null,
    fabric: params.fabric ?? null,
    attrs: params.attrs ?? null,
    priceMin: params.priceMin ?? null,
    priceMax: params.priceMax ?? null,
    isOriginal: params.isOriginal ?? null,
    onOffer: params.onOffer ?? null,
    offerCode: params.offerCode ?? null,
    sort: params.sort ?? null,
    market: params.market ?? null,
  });
}

function readPageCache(key: string): CatalogPageResult | null {
  const hit = pageCache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.at > PAGE_CACHE_TTL_MS) {
    pageCache.delete(key);
    return null;
  }
  return hit.result;
}

function writePageCache(key: string, result: CatalogPageResult) {
  pageCache.set(key, { at: Date.now(), result });
  if (pageCache.size > PAGE_CACHE_MAX) {
    const oldest = [...pageCache.entries()].sort((a, b) => a[1].at - b[1].at)[0];
    if (oldest) pageCache.delete(oldest[0]);
  }
}

type ApiCatalogPage = {
  items: ApiProduct[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  facets?: CatalogFacets;
};

export function normalizeCatalogProduct(p: ApiProduct): Product {
  return {
    id: p.id,
    name: p.name,
    description: p.description,
    price: p.price,
    compareAtPrice: p.compareAtPrice,
    currencyCode: p.currencyCode?.trim().toUpperCase() || undefined,
    images: p.images ?? [],
    category: p.category,
    collection: p.collection,
    occasion: p.occasion,
    sizes: p.sizes ?? [],
    stock: p.stock ?? {},
    badge: p.badge,
    badges: p.badges ?? (p.badge ? [p.badge] : []),
    craftBadges: p.craftBadges ?? [],
    models: (p.models ?? []).map((m) => {
      const row = m as NonNullable<Product["models"]>[number];
      return {
        id: row.id,
        name: row.name,
        imageUrl: row.imageUrl ?? null,
        description: row.description ?? null,
        badgeLabel: row.badgeLabel ?? null,
        wearingSize: row.wearingSize ?? null,
        fitNote: row.fitNote ?? null,
        presentation: row.presentation ?? null,
        heightCm: row.heightCm ?? null,
        profileJson:
          row.profileJson && typeof row.profileJson === "object"
            ? row.profileJson
            : null,
        customFieldsJson:
          row.customFieldsJson && typeof row.customFieldsJson === "object"
            ? row.customFieldsJson
            : null,
        useGenericAvatar: row.useGenericAvatar ?? null,
      };
    }),
    metaobjects: p.metaobjects ?? [],
    rating: p.rating ?? 0,
    reviewCount: p.reviewCount ?? 0,
    fabric: p.fabric ?? "",
    color: p.color ?? "",
    colorHex: p.colorHex,
    shades: p.shades ?? [],
    care: p.care,
    measurements: p.measurements,
    lookProductIds: p.lookProductIds,
    attributes: (p.attributes ?? []).map((a) => ({
      key: a.key,
      label: a.label,
      values: a.values ?? [],
      group: a.group,
      showOnPdp: a.showOnPdp,
      showOnCard: a.showOnCard,
      uiType: a.uiType,
    })),
    isOriginal: p.isOriginal,
    onOffer: Boolean(p.onOffer),
  };
}

function mapSortToApi(
  sort?: CatalogPageParams["sort"],
): "newest" | "price_asc" | "price_desc" | "name" | "featured" | undefined {
  return sort;
}

function filterMockProducts(params: CatalogPageParams): Product[] {
  let list = [...MOCK_PRODUCTS];
  if (params.category?.trim() && params.category !== "All") {
    list = list.filter((p) => p.category === params.category);
  }
  if (params.collection?.trim() && params.collection !== "All") {
    list = list.filter((p) => p.collection === params.collection);
  }
  if (params.occasion?.trim() && params.occasion !== "All") {
    list = list.filter((p) => p.occasion === params.occasion);
  }
  if (params.badge?.trim()) {
    const want = params.badge.trim().toUpperCase();
    list = list.filter(
      (p) =>
        p.badges?.some((b) => b.toUpperCase() === want) ||
        p.badge?.toUpperCase() === want,
    );
  }
  if (params.isOriginal === true) {
    list = list.filter((p) => p.isOriginal);
  }
  if (params.isOriginal === false) {
    list = list.filter((p) => p.isOriginal === false);
  }
  if (params.onOffer === true) {
    list = list.filter((p) => p.onOffer);
  }
  if (params.fabric?.trim()) {
    list = list.filter((p) => p.fabric === params.fabric);
  }
  if (params.color?.trim()) {
    list = list.filter((p) => p.color === params.color);
  }
  if (params.attrs) {
    for (const [key, values] of Object.entries(params.attrs)) {
      if (!values?.length) continue;
      list = list.filter((p) =>
        (p.attributes || []).some(
          (a) =>
            a.key === key &&
            a.values.some((v) =>
              values.some((want) => v.toLowerCase() === want.toLowerCase()),
            ),
        ),
      );
    }
  }
  if (params.size?.trim()) {
    list = list.filter((p) =>
      p.sizes.some((s) => s.value === params.size),
    );
  }
  if (params.priceMin != null && !Number.isNaN(params.priceMin)) {
    list = list.filter((p) => p.price >= params.priceMin!);
  }
  if (params.priceMax != null && !Number.isNaN(params.priceMax)) {
    list = list.filter((p) => p.price <= params.priceMax!);
  }
  if (params.q?.trim()) {
    const tokens = params.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    list = list.filter((p) =>
      tokens.every((token) => {
        const haystack = [
          p.name,
          p.description,
          p.category,
          p.collection,
          p.occasion,
          p.fabric,
          p.color,
          p.care,
          ...(p.badges ?? []),
          ...(p.attributes ?? []).flatMap((a) => a.values),
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        return haystack.includes(token);
      }),
    );
  }
  const sort = params.sort ?? "featured";
  if (sort === "price_asc") {
    list = [...list].sort((a, b) => a.price - b.price);
  } else if (sort === "price_desc") {
    list = [...list].sort((a, b) => b.price - a.price);
  } else if (sort === "name") {
    list = [...list].sort((a, b) => a.name.localeCompare(b.name));
  }
  return list;
}

function mockFacets(items: Product[]): CatalogFacets {
  const categories = new Set<string>();
  const collections = new Set<string>();
  const occasions = new Set<string>();
  const colors = new Set<string>();
  const fabrics = new Set<string>();
  const sizes = new Set<string>();
  let min = Number.POSITIVE_INFINITY;
  let max = 0;
  for (const p of items) {
    if (p.category) categories.add(p.category);
    if (p.collection) collections.add(p.collection);
    if (p.occasion) occasions.add(p.occasion);
    if (p.color) colors.add(p.color);
    if (p.fabric) fabrics.add(p.fabric);
    for (const s of p.sizes) sizes.add(s.value);
    if (p.price < min) min = p.price;
    if (p.price > max) max = p.price;
  }
  return {
    categories: [...categories].sort(),
    collections: [...collections].sort(),
    occasions: [...occasions].sort(),
    colors: [...colors].sort(),
    fabrics: [...fabrics].sort(),
    sizes: [...sizes].sort(),
    price: {
      min: Number.isFinite(min) ? min : 0,
      max: max > 0 ? max : 0,
    },
    attributes: [],
  };
}

function paginateMock(
  items: Product[],
  page: number,
  pageSize: number,
  allForFacets: Product[],
): CatalogPageResult {
  const total = items.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * pageSize;
  return {
    items: items.slice(start, start + pageSize),
    total,
    page: safePage,
    pageSize,
    totalPages,
    facets: mockFacets(allForFacets),
  };
}

function buildCatalogQuery(params: CatalogPageParams): string {
  const q = new URLSearchParams();
  if (params.category?.trim() && params.category !== "All") {
    q.set("category", params.category.trim());
  }
  if (params.collection?.trim() && params.collection !== "All") {
    q.set("collection", params.collection.trim());
  }
  if (params.occasion?.trim() && params.occasion !== "All") {
    q.set("occasion", params.occasion.trim());
  }
  if (params.badge?.trim()) q.set("badge", params.badge.trim());
  if (params.q?.trim()) q.set("q", params.q.trim());
  if (params.size?.trim()) q.set("size", params.size.trim());
  if (params.color?.trim()) q.set("color", params.color.trim());
  if (params.fabric?.trim()) q.set("fabric", params.fabric.trim());
  if (params.attrs) {
    for (const [key, values] of Object.entries(params.attrs)) {
      for (const v of values) {
        if (v?.trim()) q.append(`attr.${key}`, v.trim());
      }
    }
  }
  if (params.priceMin != null && !Number.isNaN(params.priceMin)) {
    q.set("priceMin", String(params.priceMin));
  }
  if (params.priceMax != null && !Number.isNaN(params.priceMax)) {
    q.set("priceMax", String(params.priceMax));
  }
  if (params.isOriginal === true) q.set("isOriginal", "true");
  if (params.isOriginal === false) q.set("isOriginal", "false");
  if (params.onOffer === true) q.set("offer", "1");
  if (params.offerCode?.trim()) q.set("offer", params.offerCode.trim());
  const sort = mapSortToApi(params.sort);
  if (sort) q.set("sort", sort);
  if (params.page) q.set("page", String(params.page));
  if (params.pageSize) q.set("pageSize", String(params.pageSize));
  const market = params.market ?? getCatalogMarketHandle();
  if (market) q.set("market", market);
  const s = q.toString();
  return s ? `?${s}` : "";
}

function catalogProductQuery(market?: string): string {
  const handle = market ?? getCatalogMarketHandle();
  return handle
    ? `?market=${encodeURIComponent(handle)}`
    : "";
}

export async function getCatalogPage(
  params: CatalogPageParams = {},
): Promise<CatalogPageResult> {
  const page = Math.max(1, params.page ?? 1);
  const pageSize = Math.min(
    CATALOG_SERVER_PAGE_MAX,
    Math.max(1, params.pageSize ?? 24),
  );
  const market = params.market ?? getCatalogMarketHandle();
  const cacheParams = { ...params, page, pageSize, market };
  const cacheKey = pageCacheKey(cacheParams);

  if (!isApiCatalogConfigured()) {
    const filtered = filterMockProducts(params);
    return paginateMock(filtered, page, pageSize, MOCK_PRODUCTS);
  }

  const cached = readPageCache(cacheKey);
  if (cached) return cached;

  try {
    const res = await fetch(
      `${getApiUrl()}/catalog/products${buildCatalogQuery({ ...params, page, pageSize, market })}`,
      { cache: "no-store" },
    );
    if (!res.ok) {
      throw new Error(`Catalog API error (${res.status})`);
    }
    const data = (await res.json()) as ApiCatalogPage;
    if (!Array.isArray(data.items)) {
      throw new Error("Invalid catalog response");
    }
    const result: CatalogPageResult = {
      items: data.items.map(normalizeCatalogProduct),
      total: data.total ?? data.items.length,
      page: data.page ?? page,
      pageSize: data.pageSize ?? pageSize,
      totalPages: data.totalPages ?? 1,
      facets: data.facets,
    };
    writePageCache(cacheKey, result);
    return result;
  } catch (err) {
    console.error("[catalog] page fetch failed", err);
    throw err instanceof Error ? err : new Error("Catalog unavailable");
  }
}

export async function getCatalogProducts(market?: string): Promise<Product[]> {
  if (!isApiCatalogConfigured()) {
    return MOCK_PRODUCTS;
  }

  const marketKey = market ?? getCatalogMarketHandle() ?? "";

  if (
    catalogCache &&
    Date.now() - catalogCache.at < CATALOG_CACHE_MS &&
    catalogCache.products.length &&
    catalogCache.market === marketKey
  ) {
    return catalogCache.products;
  }

  try {
    const pageSize = CATALOG_SERVER_PAGE_MAX;
    const first = await getCatalogPage({
      page: 1,
      pageSize,
      market: market || undefined,
    });
    if (first.page >= first.totalPages) {
      catalogCache = {
        at: Date.now(),
        market: marketKey,
        products: first.items,
      };
      return first.items;
    }
    const all = [...first.items];
    // Cap fan-out — cart sync only needs a working price/stock sample, not infinite pages.
    const maxPages = Math.min(first.totalPages, 10);
    const rest = await Promise.all(
      Array.from({ length: maxPages - 1 }, (_, i) =>
        getCatalogPage({
          page: i + 2,
          pageSize,
          market: market || undefined,
        }),
      ),
    );
    for (const next of rest) {
      all.push(...next.items);
    }
    catalogCache = {
      at: Date.now(),
      market: marketKey,
      products: all,
    };
    return all;
  } catch (err) {
    console.error("[catalog] fetch failed", err);
    throw err instanceof Error ? err : new Error("Catalog unavailable");
  }
}

export async function getCatalogProduct(
  id: string,
  market?: string,
): Promise<Product | undefined> {
  if (!isApiCatalogConfigured()) {
    return MOCK_PRODUCTS.find((p) => p.id === id);
  }

  try {
    const res = await fetch(
      `${getApiUrl()}/catalog/products/${id}${catalogProductQuery(market)}`,
      { cache: "no-store" },
    );
    if (res.status === 404) return undefined;
    if (!res.ok) {
      throw new Error(`Product API error (${res.status})`);
    }
    return normalizeCatalogProduct((await res.json()) as ApiProduct);
  } catch (err) {
    console.error("[catalog] product fetch failed", err);
    throw err instanceof Error ? err : new Error("Product unavailable");
  }
}

export async function getRelatedProducts(
  id: string,
  limit = 4,
  market?: string,
): Promise<Product[]> {
  if (!isApiCatalogConfigured()) {
    const product = MOCK_PRODUCTS.find((p) => p.id === id);
    if (!product) return [];
    return MOCK_PRODUCTS.filter(
      (p) => p.id !== id && p.category === product.category,
    ).slice(0, limit);
  }

  try {
    const res = await fetch(
      `${getApiUrl()}/catalog/products/${encodeURIComponent(id)}/related?limit=${limit}${catalogProductQuery(market).replace("?", "&")}`,
      { cache: "no-store" },
    );
    if (!res.ok) return [];
    const data = (await res.json()) as ApiProduct[];
    return Array.isArray(data) ? data.map(normalizeCatalogProduct) : [];
  } catch {
    return [];
  }
}

export async function getCompleteTheLookProducts(
  id: string,
  limit = 6,
  market?: string,
): Promise<Product[]> {
  if (!isApiCatalogConfigured()) {
    const product = MOCK_PRODUCTS.find((p) => p.id === id);
    if (!product?.lookProductIds?.length) return [];
    return MOCK_PRODUCTS.filter((p) =>
      product.lookProductIds!.includes(p.id),
    ).slice(0, limit);
  }

  try {
    const res = await fetch(
      `${getApiUrl()}/catalog/products/${encodeURIComponent(id)}/look?limit=${limit}${catalogProductQuery(market).replace("?", "&")}`,
      { cache: "no-store" },
    );
    if (!res.ok) return [];
    const data = (await res.json()) as ApiProduct[];
    return Array.isArray(data) ? data.map(normalizeCatalogProduct) : [];
  } catch {
    return [];
  }
}

export type ProductReview = {
  id: string;
  authorName: string;
  rating: number;
  title: string | null;
  body: string;
  verified: boolean;
  createdAt: string;
  images: { url: string; alt?: string | null }[];
};

export type ProductReviewsPayload = {
  productId: string;
  rating: number;
  reviewCount: number;
  distribution: Record<1 | 2 | 3 | 4 | 5, number>;
  items: ProductReview[];
};

export async function getProductReviews(
  id: string,
): Promise<ProductReviewsPayload | null> {
  if (!isApiCatalogConfigured()) return null;
  try {
    const res = await fetch(
      `${getApiUrl()}/catalog/products/${encodeURIComponent(id)}/reviews`,
      { cache: "no-store" },
    );
    if (!res.ok) return null;
    return (await res.json()) as ProductReviewsPayload;
  } catch {
    return null;
  }
}

export type ProductQuestion = {
  id: string;
  displayName: string;
  body: string;
  status: "OPEN" | "ANSWERED" | string;
  mine?: boolean;
  createdAt: string;
  answer: {
    body: string;
    createdAt: string;
  } | null;
};

export type ProductQuestionsPayload = {
  productId: string;
  items: ProductQuestion[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
};

export async function getProductQuestions(
  idOrSlug: string,
  params?: { page?: number; pageSize?: number },
): Promise<ProductQuestionsPayload | null> {
  if (!isApiCatalogConfigured()) return null;
  try {
    const q = new URLSearchParams();
    if (params?.page) q.set("page", String(params.page));
    if (params?.pageSize) q.set("pageSize", String(params.pageSize));
    const suffix = q.toString() ? `?${q}` : "";
    const res = await fetch(
      `${getApiUrl()}/catalog/products/${encodeURIComponent(idOrSlug)}/questions${suffix}`,
      { cache: "no-store", credentials: "include" },
    );
    if (!res.ok) return null;
    return (await res.json()) as ProductQuestionsPayload;
  } catch {
    return null;
  }
}

export async function getFacetSchema(): Promise<{
  attributes: {
    key: string;
    label: string;
    uiType: AttributeFacet["uiType"];
    primary: boolean;
    group?: string | null;
    multi?: boolean;
    options: { value: string; label: string; hex?: string | null }[];
  }[];
}> {
  if (!isApiCatalogConfigured()) {
    return { attributes: [] };
  }
  try {
    const res = await fetch(`${getApiUrl()}/catalog/facet-schema`, {
      cache: "no-store",
    });
    if (!res.ok) return { attributes: [] };
    return (await res.json()) as {
      attributes: {
        key: string;
        label: string;
        uiType: AttributeFacet["uiType"];
        primary: boolean;
        group?: string | null;
        multi?: boolean;
        options: { value: string; label: string; hex?: string | null }[];
      }[];
    };
  } catch {
    return { attributes: [] };
  }
}

export function isApiCatalogEnabled() {
  return isApiCatalogConfigured();
}
