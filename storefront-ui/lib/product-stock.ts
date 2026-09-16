import { isApiCatalogEnabled } from "@/lib/catalog";
import type { Product } from "@/types";

/** ATP for a size — missing stock is 0 when live catalog is enabled. */
export function productAvailableFor(product: Product, size: string): number {
  const n = product.stock?.[size];
  if (typeof n !== "number" || Number.isNaN(n)) {
    return isApiCatalogEnabled() ? 0 : Number.POSITIVE_INFINITY;
  }
  return Math.max(0, Math.floor(n));
}

export function productAnyInStock(product: Product): boolean {
  if (!product.sizes?.length) return false;
  return product.sizes.some((s) => productAvailableFor(product, s.value) > 0);
}

export function productSizeInStock(product: Product, size: string): boolean {
  return productAvailableFor(product, size) > 0;
}
