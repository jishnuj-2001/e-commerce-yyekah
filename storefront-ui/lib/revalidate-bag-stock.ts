"use client";

import {
  getCatalogProduct,
  isApiCatalogEnabled,
} from "@/lib/catalog";
import { getCatalogMarketHandle } from "@/lib/markets";
import { useCartStore } from "@/store/cart";
import type { Product } from "@/types";

export type BagStockSyncResult = {
  clamped: boolean;
  removed: boolean;
  priceChanged: boolean;
  skipped?: boolean;
  removedItems?: { name: string; size: string }[];
  clampedItems?: { name: string; size: string; available: number }[];
};

let inflight: Promise<BagStockSyncResult> | null = null;
let lastAt = 0;
const MIN_GAP_MS = 2_500;

/**
 * Refresh ATP for bag lines from live product endpoints (bypasses list cache),
 * then clamp/remove via cart sync. Debounced unless `force`.
 */
export async function revalidateBagStock(opts?: {
  force?: boolean;
  market?: string;
}): Promise<BagStockSyncResult> {
  if (!isApiCatalogEnabled()) {
    return {
      clamped: false,
      removed: false,
      priceChanged: false,
      skipped: true,
    };
  }

  const now = Date.now();
  if (!opts?.force && now - lastAt < MIN_GAP_MS) {
    if (inflight) return inflight;
    return {
      clamped: false,
      removed: false,
      priceChanged: false,
      skipped: true,
    };
  }
  if (inflight) return inflight;

  inflight = (async () => {
    try {
      const items = useCartStore.getState().items;
      if (!items.length) {
        return { clamped: false, removed: false, priceChanged: false };
      }

      const market = opts?.market ?? getCatalogMarketHandle() ?? undefined;
      const ids = [...new Set(items.map((i) => i.productId))];
      const products: Product[] = [];

      for (const id of ids) {
        let fresh: Product | undefined;
        let failed = false;
        try {
          fresh = await getCatalogProduct(id, market);
        } catch {
          failed = true;
        }
        if (failed) continue;
        if (fresh) {
          products.push(fresh);
          continue;
        }
        // 404 / unpublished — zero ATP so sync removes lines.
        const sample = items.find((it) => it.productId === id);
        if (!sample) continue;
        const stock: Record<string, number> = {
          ...(sample.product.stock ?? {}),
        };
        for (const it of items.filter((x) => x.productId === id)) {
          stock[it.size] = 0;
        }
        products.push({ ...sample.product, stock });
      }

      if (!products.length) {
        return { clamped: false, removed: false, priceChanged: false };
      }

      return useCartStore.getState().syncStockFromProducts(products);
    } finally {
      lastAt = Date.now();
      inflight = null;
    }
  })();

  return inflight;
}
