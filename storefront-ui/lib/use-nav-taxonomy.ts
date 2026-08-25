"use client";

import { useEffect, useState } from "react";
import { fetchBootstrap } from "@/lib/customer-api";

type TaxonomyData = {
  categories: string[];
  collections: string[];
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
      cached = {
        categories: b?.categories?.length ? b.categories : [],
        collections: b?.collections?.length ? b.collections : [],
        announcement: b?.announcement ?? null,
        freeShippingMinPaise: b?.freeShippingMinPaise ?? 100000,
        flatShippingPaise: b?.flatShippingPaise ?? 9900,
      };
    } catch {
      cached = {
        categories: [],
        collections: [],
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

/** Active CATEGORY / COLLECTION labels from Master Data (via bootstrap API). */
export function useNavTaxonomy(): NavTaxonomy {
  const [state, setState] = useState<NavTaxonomy>({
    categories: cached?.categories ?? [],
    collections: cached?.collections ?? [],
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

/** Clear cache after console Master Data edits (optional; next full reload also refreshes). */
export function invalidateNavTaxonomyCache() {
  cached = null;
}
