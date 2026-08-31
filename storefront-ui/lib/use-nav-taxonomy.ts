"use client";

import { useEffect, useState } from "react";
import { fetchBootstrap } from "@/lib/customer-api";

export type CollectionFilterOption = { value: string; label: string };

type TaxonomyData = {
  categories: string[];
  /** Seasonal period codes (filter values) */
  collections: string[];
  collectionOptions: CollectionFilterOption[];
  announcement: string | null;
  freeShippingMinPaise: number;
  flatShippingPaise: number;
};

type NavTaxonomy = TaxonomyData & { loading: boolean };

let cached: TaxonomyData | null = null;
let inflight: Promise<TaxonomyData> | null = null;

async function loadTaxonomy(): Promise<TaxonomyData> {
  if (cached) return cached;
  if (inflight) return inflight;

  inflight = (async () => {
    try {
      const b = await fetchBootstrap();
      const collectionOptions: CollectionFilterOption[] = Array.isArray(
        b?.collectionOptions,
      )
        ? b!.collectionOptions!
            .map((o) => ({
              value: String(o.value || "").trim(),
              label: String(o.label || o.value || "").trim(),
            }))
            .filter((o) => o.value)
        : (b?.collections || []).map((c) => ({ value: c, label: c }));
      cached = {
        categories: b?.categories?.length ? b.categories : [],
        collections: collectionOptions.map((o) => o.value),
        collectionOptions,
        announcement: b?.announcement ?? null,
        freeShippingMinPaise: b?.freeShippingMinPaise ?? 100000,
        flatShippingPaise: b?.flatShippingPaise ?? 9900,
      };
    } catch {
      cached = {
        categories: [],
        collections: [],
        collectionOptions: [],
        announcement: null,
        freeShippingMinPaise: 100000,
        flatShippingPaise: 9900,
      };
    } finally {
      inflight = null;
    }
    return cached!;
  })();

  return inflight;
}

/** Categories from Master Data; collections from seasonal Collection editions. */
export function useNavTaxonomy(): NavTaxonomy {
  const [state, setState] = useState<NavTaxonomy>({
    categories: cached?.categories ?? [],
    collections: cached?.collections ?? [],
    collectionOptions: cached?.collectionOptions ?? [],
    announcement: cached?.announcement ?? null,
    freeShippingMinPaise: cached?.freeShippingMinPaise ?? 100000,
    flatShippingPaise: cached?.flatShippingPaise ?? 9900,
    loading: !cached,
  });

  useEffect(() => {
    let cancelled = false;
    void loadTaxonomy().then((data) => {
      if (cancelled) return;
      setState({
        categories: data.categories,
        collections: data.collections,
        collectionOptions: data.collectionOptions,
        announcement: data.announcement,
        freeShippingMinPaise: data.freeShippingMinPaise,
        flatShippingPaise: data.flatShippingPaise,
        loading: false,
      });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return state;
}

export function invalidateNavTaxonomyCache() {
  cached = null;
}
