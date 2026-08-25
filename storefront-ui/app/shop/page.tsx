"use client";

import { useCallback, useEffect, useMemo, useRef, useState, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import ProductGrid from "@/components/product-grid";
import PlpLayout from "@/components/plp-layout";
import EmptyState from "@/components/empty-state";
import {
  FacetOptionList,
  FilterAccordionSection,
  FilterChipRow,
  CategoryScrollRow,
  SingleSelectChips,
  SizeOptionGrid,
} from "@/components/facet-control";
import { SelectField } from "@/components/select-field";
import PriceRangeSlider from "@/components/price-range-slider";
import {
  getFacetSchema,
  isApiCatalogEnabled,
  type AttributeFacet,
} from "@/lib/catalog";
import { useNavTaxonomy } from "@/lib/use-nav-taxonomy";
import { useCatalogPage, useCatalogProducts } from "@/lib/use-catalog";
import { Product } from "@/types";
import { ProductGridSkeleton, Skeleton } from "@/components/skeletons";
import ShopPromoStrip from "@/components/shop-promo-strip";

const PAGE_SIZE = 24;
const DEFAULT_MIN_PRICE = 0;
const DEFAULT_MAX_PRICE = 10000;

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
  const hasPriceMin = params.has("priceMin");
  const hasPriceMax = params.has("priceMax");
  const priceFilterOn = hasPriceMin || hasPriceMax;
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
  /** Accordion: only one filter group open at a time (no sidebar scrollbar). */
  const [openFilterId, setOpenFilterId] = useState<string | null>("category");
  const { categories: navCategories, loading: taxonomyLoading } = useNavTaxonomy();
  const loadMoreRef = useRef<HTMLDivElement | null>(null);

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
  const facetOccasions = pageQuery.facets?.occasions;
  const facetSizes = pageQuery.facets?.sizes;
  const liveAttrFacets = pageQuery.facets?.attributes?.length
    ? pageQuery.facets.attributes
    : facetSchema;

  const categories = useMemo(() => {
    // Prefer Master Data taxonomy (nav) so empty categories still appear.
    const fromNav = navCategories.length
      ? navCategories
      : facetCategories?.length
        ? facetCategories
        : !api
          ? Array.from(new Set(catalog.map((p) => p.category)))
          : [];
    const list = [...fromNav];
    if (category !== "All" && !list.includes(category)) list.unshift(category);
    return ["All", ...list];
  }, [facetCategories, navCategories, catalog, api, category]);

  const collections = [
    "All",
    ...(facetCollections?.length
      ? facetCollections
      : !api
        ? Array.from(
            new Set(
              catalog
                .map((p) => p.collection)
                .filter((c): c is string => Boolean(c)),
            ),
          )
        : []),
  ];
  const occasions = [
    "All",
    ...(facetOccasions?.length
      ? facetOccasions
      : !api
        ? Array.from(
            new Set(
              catalog
                .map((p) => p.occasion)
                .filter((c): c is string => Boolean(c)),
            ),
          )
        : []),
  ];

  const sizes = facetSizes?.length
    ? facetSizes
    : !api
      ? Array.from(
          new Set(catalog.flatMap((p) => p.sizes.map((s) => s.value))),
        ).sort()
      : ["XS", "S", "M", "L", "XL", "XXL"];

  /**
   * Attribute facets only (multi / OR-within).
   * Taxonomy — category, collection, occasion — is single-select chips above.
   */
  const sidebarFacets = useMemo(() => {
    const skip = new Set(["category", "collection", "occasion"]);
    const list = liveAttrFacets.filter((f) => !skip.has(f.key.toLowerCase()));
    const primary = list.filter((f) => f.primary);
    const secondary = list.filter((f) => !f.primary);
    return [...primary, ...secondary];
  }, [liveAttrFacets]);

  const toggleAttr = (key: string, value: string, multi = true) => {
    const cur = attrs[key] || [];
    const on = cur.includes(value);
    let nextVals: string[];
    if (!multi) {
      nextVals = on ? [] : [value];
    } else {
      nextVals = on ? cur.filter((v) => v !== value) : [...cur, value];
    }
    const next = { ...attrs };
    if (nextVals.length) next[key] = nextVals;
    else delete next[key];
    writeFilters({ attrs: next });
  };

  const clearAttrs = () =>
    writeFilters({
      attrs: {},
      size: null,
      category: "All",
      collection: "All",
      occasion: "All",
      clearPrice: true,
      q: "",
    });
  const removeAttrValue = (key: string, value: string) => {
    if (key === "_size") writeFilters({ size: null });
    else if (key === "_category") writeFilters({ category: "All" });
    else if (key === "_collection") writeFilters({ collection: "All" });
    else if (key === "_occasion") writeFilters({ occasion: "All" });
    else if (key === "_price") writeFilters({ clearPrice: true });
    else if (key === "_q") writeFilters({ q: "" });
    else toggleAttr(key, value, true);
  };

  const selectedChips = useMemo(() => {
    const chips: { key: string; value: string; label: string }[] = [];
    if (q.trim()) {
      chips.push({
        key: "_q",
        value: q,
        label: `Search: “${q.trim()}”`,
      });
    }
    if (category !== "All") {
      chips.push({
        key: "_category",
        value: category,
        label: `Category: ${category}`,
      });
    }
    if (collection !== "All") {
      chips.push({
        key: "_collection",
        value: collection,
        label: `Collection: ${collection}`,
      });
    }
    if (occasion !== "All") {
      chips.push({
        key: "_occasion",
        value: occasion,
        label: `Occasion: ${occasion}`,
      });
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
    if (size) chips.push({ key: "_size", value: size, label: `Size: ${size}` });
    if (priceFilterOn) {
      const lo = minPrice ?? priceFloorRef.current;
      const hi = maxPrice ?? priceCeilRef.current;
      chips.push({
        key: "_price",
        value: `${lo}-${hi}`,
        label: `₹${lo.toLocaleString("en-IN")} – ₹${hi.toLocaleString("en-IN")}`,
      });
    }
    return chips;
  }, [
    q,
    attrs,
    liveAttrFacets,
    size,
    category,
    collection,
    occasion,
    priceFilterOn,
    minPrice,
    maxPrice,
  ]);

  const renderFacet = (facet: AttributeFacet) => {
    if (!facet.options?.length) return null;
    const selected = attrs[facet.key] || [];
    // Attributes are multi-select: OR within facet, AND across facets.
    const multi = true;
    const uiType =
      facet.uiType === "SWATCH" ? "SWATCH" : "MULTI_SELECT";
    const summary =
      selected.length === 0
        ? null
        : selected.length === 1
          ? facet.options.find((o) => o.value === selected[0])?.label ||
            selected[0]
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
          options={facet.options}
          selected={selected}
          multi={multi}
          name={`facet-${facet.key}`}
          uiType={uiType}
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
  ]);

  const products = api ? pageQuery.items : mockProducts;
  const loading = api ? pageQuery.loading : facetsLoading;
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

  const sliderMin = Math.min(
    Math.max(minPrice ?? priceFloor, priceFloor),
    priceCeil,
  );
  const sliderMax = Math.max(
    Math.min(maxPrice ?? priceCeil, priceCeil),
    sliderMin,
  );

  const priceActive = priceFilterOn
    ? `₹${sliderMin.toLocaleString("en-IN")} – ₹${sliderMax.toLocaleString("en-IN")}`
    : null;

  const filters = (
    <div>
      {selectedChips.length > 0 ? (
        <div className="mb-2 flex justify-end">
          <button
            type="button"
            onClick={clearAttrs}
            className="text-[11px] text-terracotta hover:underline"
          >
            Clear all
          </button>
        </div>
      ) : null}

      {categories.length > 1 ? (
        <FilterAccordionSection
          id="category"
          title="Category"
          openId={openFilterId}
          onOpenChange={setOpenFilterId}
          activeCount={category !== "All" ? 1 : 0}
          summary={category !== "All" ? category : null}
        >
          <SingleSelectChips
            options={categories}
            value={category === "All" ? null : category}
            onChange={(v) => writeFilters({ category: v ?? "All" })}
            allLabel="All"
          />
        </FilterAccordionSection>
      ) : null}

      {collections.length > 1 ? (
        <FilterAccordionSection
          id="collection"
          title="Collection"
          openId={openFilterId}
          onOpenChange={setOpenFilterId}
          activeCount={collection !== "All" ? 1 : 0}
          summary={collection !== "All" ? collection : null}
        >
          <SingleSelectChips
            options={collections}
            value={collection === "All" ? null : collection}
            onChange={(v) => writeFilters({ collection: v ?? "All" })}
            allLabel="All"
          />
        </FilterAccordionSection>
      ) : null}

      {occasions.length > 1 ? (
        <FilterAccordionSection
          id="occasion"
          title="Occasion"
          openId={openFilterId}
          onOpenChange={setOpenFilterId}
          activeCount={occasion !== "All" ? 1 : 0}
          summary={occasion !== "All" ? occasion : null}
        >
          <SingleSelectChips
            options={occasions}
            value={occasion === "All" ? null : occasion}
            onChange={(v) => writeFilters({ occasion: v ?? "All" })}
            allLabel="All"
          />
        </FilterAccordionSection>
      ) : null}

      <FilterAccordionSection
        id="price"
        title="Price"
        openId={openFilterId}
        onOpenChange={setOpenFilterId}
        activeCount={priceActive ? 1 : 0}
        summary={priceActive}
      >
        <PriceRangeSlider
          key={`${priceFloor}-${priceCeil}-${priceFilterOn ? "on" : "off"}`}
          minBound={priceFloor}
          maxBound={priceCeil}
          minValue={sliderMin}
          maxValue={sliderMax}
          step={100}
          onCommit={(nextMin, nextMax) => {
            const atFloor = nextMin <= priceFloor;
            const atCeil = nextMax >= priceCeil;
            if (atFloor && atCeil) {
              writeFilters({ clearPrice: true });
              return;
            }
            writeFilters({
              minPrice: atFloor ? null : nextMin,
              maxPrice: atCeil ? null : nextMax,
            });
          }}
        />
      </FilterAccordionSection>

      <FilterAccordionSection
        id="size"
        title="Size"
        openId={openFilterId}
        onOpenChange={setOpenFilterId}
        activeCount={size ? 1 : 0}
        summary={size}
      >
        <SizeOptionGrid
          sizes={sizes}
          selected={size}
          onToggle={(s) => writeFilters({ size: size === s ? null : s })}
        />
      </FilterAccordionSection>

      {sidebarFacets.map(renderFacet)}
    </div>
  );

  const activeFilterCount = selectedChips.length;

  const sortControl = (
    <SelectField
      label="Sort"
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
        { value: "price-asc", label: "Price: Low to High" },
        { value: "price-desc", label: "Price: High to Low" },
      ]}
    />
  );

  return (
    <main>
      <PlpLayout
        title={
          q
            ? `Results for “${q}”`
            : category !== "All"
              ? category
              : "Shop"
        }
        subtitle={
          q ? (
            <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>Matching pieces from the atelier.</span>
              <button
                type="button"
                onClick={() => writeFilters({ q: "" })}
                className="text-[11px] uppercase tracking-[0.14em] text-terracotta transition hover:text-ink"
              >
                Clear search
              </button>
            </span>
          ) : (
            "Pieces made slowly"
          )
        }
        breadcrumbs={[
          { label: "Home", href: "/" },
          { label: "Shop", href: "/shop" },
          ...(category !== "All" ? [{ label: category }] : []),
        ]}
        filters={filters}
        filterCount={activeFilterCount}
        resultTotal={total}
        resultsLoading={loading}
        chromeLoading={loading && products.length === 0}
        count={
          loading && products.length === 0 ? (
            <Skeleton className="h-3.5 w-40" aria-hidden />
          ) : (
            <>
              Showing {products.length} of {total}{" "}
              {total === 1 ? "piece" : "pieces"}
            </>
          )
        }
        sort={sortControl}
      >
        <div className="-mx-4 mb-6 px-4 sm:mx-0 sm:px-0">
          <ShopPromoStrip />
          <CategoryScrollRow
            options={categories}
            value={category}
            onChange={(c) => writeFilters({ category: c })}
          />
        </div>

        <FilterChipRow
          chips={selectedChips}
          onRemove={removeAttrValue}
          onClearAll={clearAttrs}
        />

        {!loading && products.length === 0 ? (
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
              loading={loading || (api && taxonomyLoading && !products.length)}
              keepPrevious
            />
            {api ? (
              <div ref={loadMoreRef} className="mt-10">
                {pageQuery.loadingMore ? (
                  <ProductGridSkeleton
                    count={4}
                    className="grid grid-cols-2 gap-x-3 gap-y-8 sm:gap-x-5 sm:gap-y-10 md:grid-cols-3 lg:grid-cols-4"
                  />
                ) : hasMore ? (
                  <div className="flex justify-center py-6">
                    <button
                      type="button"
                      onClick={() => void pageQuery.loadMore()}
                      className="border border-line px-5 py-2.5 text-[11px] uppercase tracking-[0.14em] text-ink transition hover:border-terracotta"
                    >
                      Load more
                    </button>
                  </div>
                ) : products.length > 0 ? (
                  <p className="py-6 text-center text-xs text-muted">
                    You’ve reached the end
                  </p>
                ) : null}
              </div>
            ) : null}
          </>
        )}
      </PlpLayout>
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
