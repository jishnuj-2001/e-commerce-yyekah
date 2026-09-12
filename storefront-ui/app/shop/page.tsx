"use client";

import { useCallback, useEffect, useMemo, useRef, useState, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import ProductGrid from "@/components/product-grid";
import EmptyState from "@/components/empty-state";
import {
  FacetOptionList,
  FilterAccordionSection,
  FilterChipRow,
  SingleSelectChips,
} from "@/components/facet-control";
import { ShopSortControl } from "@/components/shop-sort-control";
import { ShopCollectionBanner } from "@/components/shop-collection-banner";
import Modal from "@/components/modal";
import {
  getCatalogPage,
  getFacetSchema,
  isApiCatalogEnabled,
  type AttributeFacet,
  type CatalogFacets,
} from "@/lib/catalog";
import { useNavTaxonomy } from "@/lib/use-nav-taxonomy";
import { useCatalogPage, useCatalogProducts } from "@/lib/use-catalog";
import { EDITION_SHOP_HINT } from "@/lib/collection-cta";
import { isMarketsEnabled } from "@/lib/markets";
import { useMarketStore } from "@/store/market";
import { Product } from "@/types";
import { ProductGridSkeleton } from "@/components/skeletons";
import {
  listCollectionsClient,
  type PublicCollection,
} from "@/lib/collections-api";
import SectionReveal from "@/components/section-reveal";
import Presence from "@/components/presence";
import { useMinHold } from "@/lib/await-at-least";

const PAGE_SIZE = 24;
const DEFAULT_MIN_PRICE = 0;
const DEFAULT_MAX_PRICE = 10000;

type FilterDraft = {
  category: string;
  collection: string;
  attrs: Record<string, string[]>;
};

function offerChipScope(appliesTo?: string) {
  if (appliesTo === "PRODUCTS") return "Pieces";
  if (appliesTo === "COLLECTION") return "Collections";
  return null;
}

function cloneAttrs(src: Record<string, string[]>): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const [k, vals] of Object.entries(src)) {
    out[k] = [...vals];
  }
  return out;
}

function formatPieces(n: number) {
  return `${n.toLocaleString("en-IN")} ${n === 1 ? "piece" : "pieces"}`;
}

function parseAttrsFromSearchParams(
  params: URLSearchParams,
): Record<string, string[]> {
  const attrs: Record<string, string[]> = {};
  params.forEach((value, key) => {
    if (!key.startsWith("attr.")) return;
    const attrKey = key.slice(5);
    if (!attrKey || !value) return;
    if (!attrs[attrKey]) attrs[attrKey] = [];
    if (!attrs[attrKey].includes(value)) attrs[attrKey].push(value);
  });
  // Legacy aliases
  const color = params.get("color");
  const fabric = params.get("fabric");
  if (color) {
    attrs.color = [...new Set([...(attrs.color || []), color])];
  }
  if (fabric) {
    attrs.fabric = [...new Set([...(attrs.fabric || []), fabric])];
  }
  return attrs;
}

function buildShopQuery(state: {
  category: string;
  collection: string;
  occasion: string;
  size: string | null;
  attrs: Record<string, string[]>;
  q: string;
  sort: string;
  minPrice: number | null;
  maxPrice: number | null;
  priceFloor: number;
  priceCeil: number;
  /** null = All, true = Originals, false = Selects */
  isOriginal: boolean | null;
  onOffer: boolean;
  offerCode: string;
}): string {
  const sp = new URLSearchParams();
  if (state.category && state.category !== "All") {
    sp.set("category", state.category);
  }
  if (state.collection && state.collection !== "All") {
    sp.set("collection", state.collection);
  }
  if (state.occasion && state.occasion !== "All") {
    sp.set("occasion", state.occasion);
  }
  if (state.size) sp.set("size", state.size);
  for (const [key, values] of Object.entries(state.attrs)) {
    for (const v of values) sp.append(`attr.${key}`, v);
  }
  if (state.q) sp.set("q", state.q);
  if (state.sort && state.sort !== "featured") sp.set("sort", state.sort);
  if (state.isOriginal === true) sp.set("isOriginal", "true");
  if (state.isOriginal === false) sp.set("isOriginal", "false");
  if (state.offerCode) sp.set("offer", state.offerCode);
  else if (state.onOffer) sp.set("offer", "1");
  if (
    state.minPrice != null &&
    Number.isFinite(state.minPrice) &&
    state.minPrice > state.priceFloor
  ) {
    sp.set("priceMin", String(state.minPrice));
  }
  if (
    state.maxPrice != null &&
    Number.isFinite(state.maxPrice) &&
    state.maxPrice < state.priceCeil
  ) {
    sp.set("priceMax", String(state.maxPrice));
  }
  return sp.toString();
}

function ShopInner() {
  const router = useRouter();
  const params = useSearchParams();
  const api = isApiCatalogEnabled();
  const paramsKey = params.toString();

  // URL is the source of truth — keeps header links + in-page filters in sync.
  const category = params.get("category") || "All";
  const collection = params.get("collection") || "All";
  const occasion = params.get("occasion") || "All";
  const size = params.get("size");
  const sort = params.get("sort") || "featured";
  const q = params.get("q") || "";
  const isOriginalParam = params.get("isOriginal");
  const isOriginal: boolean | null =
    isOriginalParam === "true"
      ? true
      : isOriginalParam === "false"
        ? false
        : null;
  const offerParam = params.get("offer") || "";
  const onOffer = offerParam === "1";
  const offerCode =
    offerParam && offerParam !== "1" && offerParam.toLowerCase() !== "true"
      ? offerParam
      : "";
  const hasPriceMin = params.has("priceMin");
  const hasPriceMax = params.has("priceMax");
  const minPrice = (() => {
    if (!hasPriceMin) return null;
    const n = Number(params.get("priceMin"));
    return Number.isFinite(n) && n >= 0 ? n : null;
  })();
  const maxPrice = (() => {
    if (!hasPriceMax) return null;
    const n = Number(params.get("priceMax"));
    return Number.isFinite(n) && n > 0 ? n : null;
  })();
  const attrs = useMemo(
    () => parseAttrsFromSearchParams(params),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [paramsKey],
  );

  const [facetSchema, setFacetSchema] = useState<AttributeFacet[]>([]);
  /** Accordion: only one filter group open at a time. */
  const [openFilterId, setOpenFilterId] = useState<string | null>(null);
  const [filterOpen, setFilterOpen] = useState(false);
  /** Draft filters while drawer is open — applied only on “Show”. */
  const [draft, setDraft] = useState<FilterDraft | null>(null);
  const [previewTotal, setPreviewTotal] = useState<number | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewFacets, setPreviewFacets] = useState<CatalogFacets | null>(
    null,
  );
  const {
    categories: navCategories,
    collectionOptions: navCollectionOptions,
    loading: taxonomyLoading,
  } = useNavTaxonomy();
  const loadMoreRef = useRef<HTMLDivElement | null>(null);
  const [edition, setEdition] = useState<PublicCollection | null>(null);
  const marketReady = useMarketStore((s) => s.ready);
  const marketHandle = useMarketStore((s) => s.market?.handle ?? "");

  useEffect(() => {
    if (collection === "All") {
      setEdition(null);
      return;
    }
    if (isMarketsEnabled() && !marketReady) return;
    let cancelled = false;
    void listCollectionsClient(marketHandle || undefined)
      .then((rows) => {
        if (cancelled) return;
        const code = collection.trim().toLowerCase();
        const match =
          rows.find((c) => String(c.periodCode || "").toLowerCase() === code) ||
          rows.find((c) => c.slug.toLowerCase() === code) ||
          null;
        setEdition(match);
      })
      .catch(() => {
        if (!cancelled) setEdition(null);
      });
    return () => {
      cancelled = true;
    };
  }, [collection, marketReady, marketHandle]);

  // Bounds used when serializing URL (updated after facets load via writeFilters callers).
  const priceFloorRef = useRef(DEFAULT_MIN_PRICE);
  const priceCeilRef = useRef(DEFAULT_MAX_PRICE);

  const writeFilters = useCallback(
    (
      patch: Partial<{
        category: string;
        collection: string;
        occasion: string;
        size: string | null;
        attrs: Record<string, string[]>;
        sort: string;
        minPrice: number | null;
        maxPrice: number | null;
        clearPrice: boolean;
        q: string;
        isOriginal: boolean | null;
        onOffer: boolean;
        offerCode: string;
      }>,
    ) => {
      const nextMin =
        patch.clearPrice
          ? null
          : patch.minPrice !== undefined
            ? patch.minPrice
            : minPrice;
      const nextMax =
        patch.clearPrice
          ? null
          : patch.maxPrice !== undefined
            ? patch.maxPrice
            : maxPrice;
      const next = {
        category: patch.category ?? category,
        collection: patch.collection ?? collection,
        occasion: patch.occasion ?? occasion,
        size: patch.size !== undefined ? patch.size : size,
        attrs: patch.attrs ?? attrs,
        q: patch.q ?? q,
        sort: patch.sort ?? sort,
        minPrice: nextMin,
        maxPrice: nextMax,
        priceFloor: priceFloorRef.current,
        priceCeil: priceCeilRef.current,
        isOriginal:
          patch.isOriginal !== undefined ? patch.isOriginal : isOriginal,
        onOffer: patch.onOffer !== undefined ? patch.onOffer : onOffer,
        offerCode:
          patch.offerCode !== undefined
            ? patch.offerCode
            : patch.onOffer !== undefined
              ? ""
              : offerCode,
      };
      const qs = buildShopQuery(next);
      const href = qs ? `/shop?${qs}` : "/shop";
      const current = `${window.location.pathname}${window.location.search}`;
      if (current === href) return;
      router.replace(href, { scroll: false });
    },
    [
      category,
      collection,
      occasion,
      size,
      attrs,
      q,
      sort,
      minPrice,
      maxPrice,
      isOriginal,
      onOffer,
      offerCode,
      router,
    ],
  );

  useEffect(() => {
    if (!api) return;
    let cancelled = false;
    getFacetSchema().then((schema) => {
      if (cancelled) return;
      setFacetSchema(
        schema.attributes.map((a) => ({
          key: a.key,
          label: a.label,
          uiType: a.uiType,
          primary: a.primary,
          group: a.group,
          options: a.options.map((o) => ({ ...o, count: 0 })),
        })),
      );
    });
    return () => {
      cancelled = true;
    };
  }, [api]);

  // Mock-only full catalog (API path never pulls every product).
  const { products: catalog, loading: facetsLoading } = useCatalogProducts({
    enabled: !api,
  });

  const apiSort =
    sort === "price-asc" || sort === "price_asc"
      ? "price_asc"
      : sort === "price-desc" || sort === "price_desc"
        ? "price_desc"
        : "featured";

  const pageQuery = useCatalogPage({
    category: api && category !== "All" ? category : undefined,
    collection: api && collection !== "All" ? collection : undefined,
    occasion: api && occasion !== "All" ? occasion : undefined,
    q: api && q ? q : undefined,
    size: api && size ? size : undefined,
    attrs: api && Object.keys(attrs).length ? attrs : undefined,
    priceMin: api && hasPriceMin && minPrice != null ? minPrice : undefined,
    priceMax: api && hasPriceMax && maxPrice != null ? maxPrice : undefined,
    isOriginal: api && isOriginal != null ? isOriginal : undefined,
    onOffer: api && onOffer ? true : undefined,
    offerCode: api && offerCode ? offerCode : undefined,
    sort: api ? apiSort : undefined,
    page: 1,
    pageSize: api ? PAGE_SIZE : undefined,
  });

  useEffect(() => {
    if (!api) return;
    const el = loadMoreRef.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      (entries) => {
        const hit = entries.some((e) => e.isIntersecting);
        if (!hit) return;
        if (pageQuery.loading || pageQuery.loadingMore) return;
        if (pageQuery.page >= pageQuery.totalPages) return;
        void pageQuery.loadMore();
      },
      { rootMargin: "480px 0px" },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [
    api,
    pageQuery.loading,
    pageQuery.loadingMore,
    pageQuery.page,
    pageQuery.totalPages,
    pageQuery.loadMore,
    paramsKey,
  ]);

  const facetCategories = pageQuery.facets?.categories;
  const facetCollections = pageQuery.facets?.collections;
  const liveAttrFacets = useMemo(() => {
    const live =
      filterOpen && previewFacets?.attributes?.length
        ? previewFacets.attributes
        : pageQuery.facets?.attributes;
    if (live?.length) return live;
    return facetSchema;
  }, [
    filterOpen,
    previewFacets?.attributes,
    pageQuery.facets?.attributes,
    facetSchema,
  ]);

  const filterCategory = draft?.category ?? category;
  const filterCollection = draft?.collection ?? collection;
  const filterAttrs = draft?.attrs ?? attrs;

  const categories = useMemo(() => {
    // Cascade from live/preview facets when available; keep selected value visible.
    const liveCats =
      (filterOpen && previewFacets?.categories) || facetCategories;
    const fromLive = liveCats?.length ? liveCats : null;
    const fromNav = navCategories.length
      ? navCategories
      : !api
        ? Array.from(new Set(catalog.map((p) => p.category)))
        : [];
    const list = [...(fromLive || fromNav)];
    if (filterCategory !== "All" && !list.includes(filterCategory)) {
      list.unshift(filterCategory);
    }
    return ["All", ...list];
  }, [
    facetCategories,
    navCategories,
    catalog,
    api,
    filterCategory,
    filterOpen,
    previewFacets?.categories,
  ]);

  /** Seasonal editions — cascade to codes present in current result set. */
  const collectionOptions = useMemo(() => {
    const liveCodes =
      (filterOpen && previewFacets?.collections) || facetCollections || [];
    const fromNav = navCollectionOptions.filter((o) => o.value);
    const byValue = new Map(fromNav.map((o) => [o.value, o]));
    const list =
      liveCodes.length > 0
        ? liveCodes.map((c) => byValue.get(c) || { value: c, label: c })
        : fromNav;
    const merged = [...list];
    if (
      filterCollection !== "All" &&
      !merged.some((m) => m.value === filterCollection)
    ) {
      merged.unshift(
        byValue.get(filterCollection) || {
          value: filterCollection,
          label: filterCollection,
        },
      );
    }
    return merged;
  }, [
    navCollectionOptions,
    facetCollections,
    filterCollection,
    filterOpen,
    previewFacets?.collections,
  ]);

  /**
   * Metaobject / attribute facets — cascade from live counts only.
   * Do not keep stale schema options that are zero for the current selection.
   */
  const metaFacets = useMemo(() => {
    const skip = new Set(["category", "collection", "occasion", "size"]);
    const live = liveAttrFacets.filter(
      (f) => !skip.has(f.key.toLowerCase()),
    );
    const list = live
      .map((f) => {
        const selected = filterAttrs[f.key] || [];
        const options = (f.options || []).filter(
          (o) =>
            selected.includes(o.value) ||
            (o.count != null ? o.count > 0 : true),
        );
        return { ...f, options };
      })
      .filter((f) => f.options.length > 0);
    const primary = list.filter((f) => f.primary);
    const secondary = list.filter((f) => !f.primary);
    return [...primary, ...secondary];
  }, [liveAttrFacets, filterAttrs]);

  const toggleAttr = (key: string, value: string, multi = true) => {
    const source = draft?.attrs ?? attrs;
    const cur = source[key] || [];
    const on = cur.includes(value);
    let nextVals: string[];
    if (!multi) {
      nextVals = on ? [] : [value];
    } else {
      nextVals = on ? cur.filter((v) => v !== value) : [...cur, value];
    }
    const next = { ...source };
    if (nextVals.length) next[key] = nextVals;
    else delete next[key];
    if (draft) {
      setDraft((d) => (d ? { ...d, attrs: next } : d));
      return;
    }
    writeFilters({ attrs: next });
  };

  const clearDraftFilters = () =>
    setDraft({ category: "All", collection: "All", attrs: {} });

  const clearAttrs = () =>
    writeFilters({
      attrs: {},
      category: "All",
      collection: "All",
      occasion: "All",
      size: null,
      clearPrice: true,
      onOffer: false,
      offerCode: "",
    });

  const removeAttrValue = (key: string, value: string) => {
    if (draft) {
      if (key === "_category") {
        setDraft((d) => (d ? { ...d, category: "All" } : d));
      } else if (key === "_collection") {
        setDraft((d) => (d ? { ...d, collection: "All" } : d));
      } else {
        toggleAttr(key, value, true);
      }
      return;
    }
    if (key === "_category") writeFilters({ category: "All" });
    else if (key === "_collection") writeFilters({ collection: "All" });
    else if (key === "_offer") writeFilters({ onOffer: false, offerCode: "" });
    else if (key === "_offer_code") writeFilters({ offerCode: "", onOffer: false });
    else toggleAttr(key, value, true);
  };

  const openFilters = () => {
    setDraft({
      category,
      collection,
      attrs: cloneAttrs(attrs),
    });
    setPreviewTotal(total);
    setPreviewFacets(pageQuery.facets ?? null);
    setOpenFilterId(null);
    setFilterOpen(true);
  };

  const closeFilters = () => {
    setFilterOpen(false);
    // Keep draft labels/counts stable until drawer exit animation finishes.
    window.setTimeout(() => {
      setDraft(null);
      setPreviewFacets(null);
      setPreviewTotal(null);
      setPreviewLoading(false);
    }, 300);
  };

  const applyDraftFilters = () => {
    if (!draft) {
      closeFilters();
      return;
    }
    writeFilters({
      category: draft.category,
      collection: draft.collection,
      attrs: draft.attrs,
    });
    closeFilters();
  };

  // Count matches for draft filters without updating the shop URL / grid.
  useEffect(() => {
    if (!filterOpen || !draft) return;
    let cancelled = false;
    setPreviewLoading(true);
    const timer = window.setTimeout(() => {
      void getCatalogPage({
        category:
          draft.category !== "All" ? draft.category : undefined,
        collection:
          draft.collection !== "All" ? draft.collection : undefined,
        occasion: occasion !== "All" ? occasion : undefined,
        q: q || undefined,
        size: size || undefined,
        attrs: Object.keys(draft.attrs).length ? draft.attrs : undefined,
        priceMin: hasPriceMin && minPrice != null ? minPrice : undefined,
        priceMax: hasPriceMax && maxPrice != null ? maxPrice : undefined,
        isOriginal: isOriginal != null ? isOriginal : undefined,
        onOffer: onOffer || undefined,
        offerCode: offerCode || undefined,
        sort: apiSort,
        page: 1,
        pageSize: 1,
      })
        .then((page) => {
          if (cancelled) return;
          setPreviewTotal(page.total);
          setPreviewFacets(page.facets ?? null);
          setPreviewLoading(false);
        })
        .catch(() => {
          if (cancelled) return;
          setPreviewTotal(0);
          setPreviewLoading(false);
        });
    }, 220);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    filterOpen,
    draft,
    occasion,
    q,
    size,
    hasPriceMin,
    hasPriceMax,
    minPrice,
    maxPrice,
    isOriginal,
    onOffer,
    offerCode,
    apiSort,
  ]);

  const selectedChips = useMemo(() => {
    const chips: { key: string; value: string; label: string }[] = [];
    if (category !== "All") {
      chips.push({
        key: "_category",
        value: category,
        label: `Category: ${category}`,
      });
    }
    if (collection !== "All") {
      const opt = collectionOptions.find((o) => o.value === collection);
      chips.push({
        key: "_collection",
        value: collection,
        label: `Collection: ${opt?.label || collection}`,
      });
    }
    if (onOffer) {
      chips.push({
        key: "_offer",
        value: "1",
        label: "All on offer",
      });
    }
    if (offerCode) {
      const named = pageQuery.facets?.offerFilter?.offers?.find(
        (o) => o.code === offerCode,
      );
      if (named) {
        const scope = offerChipScope(named.appliesTo);
        chips.push({
          key: "_offer_code",
          value: offerCode,
          label: scope ? `${named.label} · ${scope}` : named.label,
        });
      }
    }
    for (const [key, values] of Object.entries(attrs)) {
      const facet = liveAttrFacets.find((f) => f.key === key);
      for (const value of values) {
        const opt = facet?.options.find((o) => o.value === value);
        chips.push({
          key,
          value,
          label: `${facet?.label || key}: ${opt?.label || value}`,
        });
      }
    }
    return chips;
  }, [
    attrs,
    liveAttrFacets,
    category,
    collection,
    collectionOptions,
    onOffer,
    offerCode,
    pageQuery.facets?.offerFilter?.offers,
  ]);

  const draftChips = useMemo(() => {
    if (!draft) return [];
    const chips: { key: string; value: string; label: string }[] = [];
    if (draft.category !== "All") {
      chips.push({
        key: "_category",
        value: draft.category,
        label: `Category: ${draft.category}`,
      });
    }
    if (draft.collection !== "All") {
      const opt = collectionOptions.find((o) => o.value === draft.collection);
      chips.push({
        key: "_collection",
        value: draft.collection,
        label: `Collection: ${opt?.label || draft.collection}`,
      });
    }
    for (const [key, values] of Object.entries(draft.attrs)) {
      const facet = liveAttrFacets.find((f) => f.key === key);
      for (const value of values) {
        const opt = facet?.options.find((o) => o.value === value);
        chips.push({
          key,
          value,
          label: `${facet?.label || key}: ${opt?.label || value}`,
        });
      }
    }
    return chips;
  }, [draft, collectionOptions, liveAttrFacets]);

  const renderFacet = (facet: AttributeFacet) => {
    const selected = filterAttrs[facet.key] || [];
    const opts = (facet.options || []).filter(
      (o) =>
        selected.includes(o.value) ||
        o.count == null ||
        o.count > 0,
    );
    if (!opts.length) return null;
    const multi = true;
    const uiType = facet.uiType === "SWATCH" ? "SWATCH" : "MULTI_SELECT";
    const summary =
      selected.length === 0
        ? null
        : selected.length === 1
          ? opts.find((o) => o.value === selected[0])?.label || selected[0]
          : `${selected.length} selected`;
    return (
      <FilterAccordionSection
        key={facet.key}
        id={`attr-${facet.key}`}
        title={facet.label}
        openId={openFilterId}
        onOpenChange={setOpenFilterId}
        activeCount={selected.length}
        summary={summary}
      >
        <FacetOptionList
          options={opts}
          selected={selected}
          multi={multi}
          name={`facet-${facet.key}`}
          uiType={uiType}
          showCounts={false}
          onToggle={(value) => toggleAttr(facet.key, value, multi)}
        />
      </FilterAccordionSection>
    );
  };

  const mockProducts = useMemo(() => {
    if (api) return [] as Product[];
    let list = catalog;
    if (minPrice != null) list = list.filter((p) => p.price >= minPrice);
    if (maxPrice != null) list = list.filter((p) => p.price <= maxPrice);
    if (category !== "All") list = list.filter((p) => p.category === category);
    if (collection !== "All")
      list = list.filter((p) => p.collection === collection);
    if (occasion !== "All") list = list.filter((p) => p.occasion === occasion);
    for (const [key, values] of Object.entries(attrs)) {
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
    if (q)
      list = list.filter((p) =>
        p.name.toLowerCase().includes(q.toLowerCase()),
      );
    if (size) list = list.filter((p) => p.sizes.some((s) => s.value === size));
    if (isOriginal === true) list = list.filter((p) => p.isOriginal);
    if (isOriginal === false) list = list.filter((p) => !p.isOriginal);
    if (onOffer) list = list.filter((p) => p.onOffer);
    if (sort === "price-asc" || sort === "price_asc")
      list = [...list].sort((a, b) => a.price - b.price);
    if (sort === "price-desc" || sort === "price_desc")
      list = [...list].sort((a, b) => b.price - a.price);
    return list;
  }, [
    api,
    catalog,
    category,
    collection,
    occasion,
    attrs,
    minPrice,
    maxPrice,
    sort,
    q,
    size,
    isOriginal,
    onOffer,
  ]);

  const products = api ? pageQuery.items : mockProducts;
  const loading = api ? pageQuery.loading : facetsLoading;
  const holding = useMinHold(!loading);
  const showSkel = loading || holding;
  const total = api ? pageQuery.total : mockProducts.length;
  const hasMore = api && pageQuery.page < pageQuery.totalPages;

  const priceFloor = Math.max(
    0,
    Math.floor((pageQuery.facets?.price?.min ?? DEFAULT_MIN_PRICE) / 100) * 100,
  );
  const facetCeil = Math.max(
    Math.ceil((pageQuery.facets?.price?.max || DEFAULT_MAX_PRICE) / 100) * 100,
    1500,
  );
  const priceCeil = Math.max(
    facetCeil,
    maxPrice ?? 0,
    (minPrice ?? 0) + 100,
  );
  priceFloorRef.current = priceFloor;
  priceCeilRef.current = priceCeil;

  // Close accordion if the open attribute group vanished after cascading.
  useEffect(() => {
    if (!openFilterId) return;
    if (
      openFilterId === "category" ||
      openFilterId === "collection" ||
      openFilterId === "offer"
    ) {
      return;
    }
    const stillThere = metaFacets.some(
      (f) => `attr-${f.key}` === openFilterId,
    );
    if (!stillThere) setOpenFilterId(null);
  }, [metaFacets, openFilterId]);

  const filtersBody = (
    <div>
      {draftChips.length > 0 ? (
        <FilterChipRow
          chips={draftChips}
          onRemove={removeAttrValue}
          onClearAll={clearDraftFilters}
        />
      ) : null}

      {categories.length > 1 ? (
        <FilterAccordionSection
          id="category"
          title="Category"
          openId={openFilterId}
          onOpenChange={setOpenFilterId}
          activeCount={filterCategory !== "All" ? 1 : 0}
          summary={filterCategory !== "All" ? filterCategory : null}
        >
          <SingleSelectChips
            options={categories}
            value={filterCategory === "All" ? null : filterCategory}
            onChange={(v) => {
              const next = v ?? "All";
              if (draft) {
                setDraft((d) => (d ? { ...d, category: next } : d));
                return;
              }
              writeFilters({ category: next });
            }}
            allLabel="All"
          />
        </FilterAccordionSection>
      ) : null}

      {collectionOptions.length > 0 ? (
        <FilterAccordionSection
          id="collection"
          title="Collection"
          openId={openFilterId}
          onOpenChange={setOpenFilterId}
          activeCount={filterCollection !== "All" ? 1 : 0}
          summary={
            filterCollection !== "All"
              ? collectionOptions.find((o) => o.value === filterCollection)
                  ?.label || filterCollection
              : null
          }
        >
          <SingleSelectChips
            options={collectionOptions}
            value={filterCollection === "All" ? null : filterCollection}
            onChange={(v) => {
              const next = v ?? "All";
              if (draft) {
                setDraft((d) => (d ? { ...d, collection: next } : d));
                return;
              }
              writeFilters({ collection: next });
            }}
            allLabel="All collections"
          />
        </FilterAccordionSection>
      ) : null}

      {pageQuery.facets?.offerFilter?.show ||
      pageQuery.facets?.offerFilter?.offers?.some((o) => o.code === offerCode) ? (
        <FilterAccordionSection
          id="offer"
          title="On offer"
          openId={openFilterId}
          onOpenChange={setOpenFilterId}
          activeCount={
            onOffer ||
            pageQuery.facets?.offerFilter?.offers?.some((o) => o.code === offerCode)
              ? 1
              : 0
          }
          summary={
            offerCode
              ? (() => {
                  const named = pageQuery.facets?.offerFilter?.offers?.find(
                    (o) => o.code === offerCode,
                  );
                  const scope = offerChipScope(named?.appliesTo);
                  if (!named) return null;
                  return scope ? `${named.label} · ${scope}` : named.label;
                })()
              : onOffer
                ? "All on offer"
                : null
          }
        >
          <SingleSelectChips
            options={[
              { value: "1", label: "All on offer" },
              ...(pageQuery.facets?.offerFilter?.offers ?? []).map((o) => {
                const scope = offerChipScope(o.appliesTo);
                return {
                  value: o.code,
                  label: scope ? `${o.label} · ${scope}` : o.label,
                };
              }),
            ]}
            value={offerCode || (onOffer ? "1" : null)}
            onChange={(v) => {
              if (!v) writeFilters({ onOffer: false, offerCode: "" });
              else if (v === "1") writeFilters({ onOffer: true, offerCode: "" });
              else writeFilters({ onOffer: false, offerCode: v });
            }}
            allLabel="All pieces"
          />
          <p className="mt-3 text-[11px] leading-relaxed text-ink/45">
            Store-wide and invited-customer offers apply at checkout, not in
            this filter.
          </p>
        </FilterAccordionSection>
      ) : null}

      {metaFacets.length > 0 ? (
        <div className="pt-1 transition-opacity duration-300">
          <p className="mb-1 pt-3 text-[10px] font-medium uppercase tracking-[0.16em] text-ink/45">
            Attributes
          </p>
          {metaFacets.map((facet) => (
            <div
              key={facet.key}
              className="facet-option-chip"
              style={{ animationDelay: "40ms" }}
            >
              {renderFacet(facet)}
            </div>
          ))}
        </div>
      ) : (
        <p className="border-t border-ink/10 py-4 text-[12px] text-ink/40 transition-opacity duration-300">
          No matching attributes for this selection.
        </p>
      )}
    </div>
  );

  const activeFilterCount = selectedChips.length;

  const sortControl = (
    <ShopSortControl
      value={
        sort === "price_asc"
          ? "price-asc"
          : sort === "price_desc"
            ? "price-desc"
            : sort
      }
      onChange={(v) => writeFilters({ sort: v })}
      options={[
        { value: "featured", label: "Featured" },
        { value: "price-asc", label: "Price ↑" },
        { value: "price-desc", label: "Price ↓" },
      ]}
    />
  );

  const pageTitle = q
    ? `Results for “${q}”`
    : collection !== "All"
      ? collectionOptions.find((o) => o.value === collection)?.label ||
        collection
      : category !== "All"
        ? category
        : "Shop";

  const showBanner = Boolean(edition && collection !== "All" && !q);
  const headerKey = showBanner
    ? `banner-${edition?.id || collection}`
    : `title-${q || collection || category || "all"}`;

  return (
    <main className="overflow-x-hidden bg-paper pb-24">
      <Presence childKey={headerKey} variant="inward-top" mode="wait">
        {showBanner && edition ? (
          <ShopCollectionBanner collection={edition} />
        ) : (
          <header className="px-4 pt-10 text-center sm:px-6 md:pt-20">
            <p className="text-[10px] uppercase tracking-[0.28em] text-ink/35">
              {collection !== "All" ? "Edition" : "All pieces"}
            </p>
            <h1 className="mt-3 font-serif text-[clamp(1.75rem,7vw,3.75rem)] font-normal tracking-tight text-ink">
              {pageTitle}
            </h1>
            <p className="mx-auto mt-3 max-w-sm text-[13px] leading-relaxed text-ink/50 sm:mt-4 sm:max-w-md sm:text-sm">
              {q
                ? "Matching pieces from our craft collections."
                : collection !== "All"
                  ? EDITION_SHOP_HINT
                  : "Handloom · natural dye · embroidery · limited runs"}
            </p>
            {q ? (
              <button
                type="button"
                onClick={() => writeFilters({ q: "" })}
                className="mt-4 text-[11px] uppercase tracking-[0.2em] text-ink/40 underline-offset-4 hover:text-ink hover:underline"
              >
                Clear search
              </button>
            ) : null}
          </header>
        )}
      </Presence>

      <SectionReveal
        className={`mx-auto w-full max-w-[1400px] px-4 sm:px-6 ${edition && collection !== "All" && !q ? "mt-8 md:mt-10" : "mt-12 md:mt-16"}`}
      >
        <div className="flex w-full min-w-0 flex-col gap-3 border-t border-ink/10 pt-6 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
          <div className="flex w-full justify-center sm:w-auto sm:justify-start">
          <button
            type="button"
            onClick={openFilters}
            className="cta-link inline-flex shrink-0 gap-2"
          >
            <svg
              className="h-3.5 w-3.5"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              aria-hidden
            >
              <path d="M4 6h16M7 12h10M10 18h4" strokeLinecap="round" />
            </svg>
            Filters
            <span
              className={`flex h-5 min-w-5 items-center justify-center border border-ink/20 px-1.5 text-[10px] tabular-nums ${
                activeFilterCount > 0 ? "" : "invisible"
              }`}
              aria-hidden={activeFilterCount === 0}
            >
              {activeFilterCount || 0}
            </span>
          </button>
          </div>
          <div className="flex min-w-0 w-full items-center justify-between gap-3 text-[12px] text-ink/40 sm:w-auto sm:justify-end sm:gap-4">
            <span className="shrink-0 tabular-nums">
              {loading ? "…" : formatPieces(total)}
            </span>
            <div className="min-w-0 max-w-[11rem] shrink sm:max-w-none">
              {sortControl}
            </div>
          </div>
        </div>
      </SectionReveal>

      <div className="mx-auto mt-8 max-w-[1400px] px-4 sm:px-6 md:px-10">
        <FilterChipRow
          chips={selectedChips}
          onRemove={removeAttrValue}
          onClearAll={clearAttrs}
        />

        <Presence
          childKey={!showSkel && products.length === 0 ? "empty" : "grid"}
          variant="fade-up"
          mode="wait"
        >
        {!showSkel && products.length === 0 ? (
          <EmptyState
            title={
              q ? `No pieces match “${q}”` : "No pieces match these filters."
            }
            action={{ href: "/shop", label: "Clear filters" }}
          />
        ) : (
          <>
            <ProductGrid
              products={products}
              loading={showSkel}
              columns="grid-cols-2 gap-x-2.5 gap-y-10 sm:gap-x-8 sm:gap-y-20 lg:gap-x-12 lg:gap-y-24"
            />
            {api ? (
              <div ref={loadMoreRef} className="mt-16">
                {pageQuery.loadingMore ? (
                  <ProductGridSkeleton
                    count={4}
                    className="grid grid-cols-2 gap-x-2.5 gap-y-10 sm:gap-x-8 sm:gap-y-20 lg:gap-x-12 lg:gap-y-24"
                  />
                ) : hasMore ? (
                  <div className="flex justify-center py-10">
                    <button
                      type="button"
                      onClick={() => void pageQuery.loadMore()}
                      className="cta-link-muted"
                    >
                      Load more
                    </button>
                  </div>
                ) : products.length > 0 ? (
                  <p className="py-12 text-center text-xs tracking-wide text-ink/30">
                    All pieces shown
                  </p>
                ) : null}
              </div>
            ) : null}
          </>
        )}
        </Presence>
      </div>

      <Modal
        open={filterOpen}
        onClose={closeFilters}
        variant="drawer"
        labelledBy="shop-filters-title"
        panelClassName="!max-w-md"
      >
        <div className="flex h-full min-h-0 flex-col">
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-ink/10 px-5 py-4">
            <div className="min-w-0">
              <p className="text-[10px] font-medium uppercase tracking-[0.18em] text-ink/45">
                Refine
              </p>
              <h2
                id="shop-filters-title"
                className="mt-1 font-serif text-2xl text-ink"
              >
                Filters
              </h2>
            </div>
            <button
              type="button"
              onClick={closeFilters}
              className="flex h-9 w-9 shrink-0 items-center justify-center text-2xl leading-none text-ink/45 transition hover:text-ink"
              aria-label="Close filters"
            >
              ×
            </button>
          </div>
          <div
            className={`min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-2 transition-opacity duration-200 ${
              previewLoading ? "opacity-70" : ""
            }`}
          >
            {filtersBody}
          </div>
          <div className="modal-footer-primary shrink-0 border-t border-ink/10 px-5 py-4">
            <button
              type="button"
              className="btn-modal-primary"
              disabled={previewLoading || previewTotal === 0}
              onClick={applyDraftFilters}
              aria-live="polite"
            >
              {previewLoading
                ? "Counting…"
                : previewTotal == null
                  ? "Show pieces"
                  : previewTotal === 0
                    ? "No pieces match"
                    : `Show ${formatPieces(previewTotal)}`}
            </button>
          </div>
        </div>
      </Modal>
    </main>
  );
}

export default function ShopPage() {
  return (
    <Suspense>
      <ShopInner />
    </Suspense>
  );
}
