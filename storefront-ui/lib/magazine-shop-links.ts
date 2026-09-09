export type MagazineLinkProduct = { id: string; name: string };

export function productHref(
  products: MagazineLinkProduct[],
  index: number,
  explicitId?: string,
): string | undefined {
  const id =
    String(explicitId || "").trim() ||
    products[index]?.id ||
    products[0]?.id ||
    "";
  return id ? `/product/${id}` : undefined;
}

export function mediaHref(
  products: MagazineLinkProduct[],
  index: number,
  explicitId?: string,
  collectionHref?: string,
): string | undefined {
  return productHref(products, index, explicitId) || collectionHref || undefined;
}

/** Still/frame tiles: blurred fade, ease up from the bottom. */
export function itemReveal(_index?: number) {
  return "fade-up" as const;
}

export function productCaption(
  products: MagazineLinkProduct[],
  index: number,
  explicitId?: string,
  fallback?: string,
): string {
  const id = String(explicitId || "").trim();
  const hit = id ? products.find((p) => p.id === id) : products[index];
  return String(hit?.name || fallback || "").trim();
}
