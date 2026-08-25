"use client";

import Link from "next/link";
import { useMemo } from "react";
import ProductCard from "@/components/product-card";
import { useWishlistStore } from "@/store/wishlist";
import { useCatalogProducts } from "@/lib/use-catalog";
import { ProductGridSkeleton, Skeleton } from "@/components/skeletons";
import { IconHeart } from "@/components/icons";

export default function WishlistPage() {
  const ids = useWishlistStore((s) => s.ids);
  const saved = useWishlistStore((s) => s.products);
  const hydrated = useWishlistStore((s) => s._hasHydrated);
  const { products: catalog, loading } = useCatalogProducts();

  const items = useMemo(() => {
    if (!ids.length) return [];
    const fromCatalog = catalog.filter((p) => ids.includes(p.id));
    const found = new Set(fromCatalog.map((p) => p.id));
    const orphans = saved.filter((p) => ids.includes(p.id) && !found.has(p.id));
    const order = new Map(ids.map((id, i) => [id, i]));
    return [...fromCatalog, ...orphans].sort(
      (a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0),
    );
  }, [ids, catalog, saved]);

  const showLoader =
    !hydrated || (loading && ids.length > 0 && items.length === 0);

  return (
    <main className="page-enter">
      <div className="container-site py-10 md:py-14">
        <header className="mb-8 max-w-xl border-b border-line pb-6">
          <p className="eyebrow">Saved</p>
          <h1 className="mt-1 font-serif text-4xl tracking-tight text-ink md:text-5xl">
            Wishlist
          </h1>
          {showLoader ? (
            <Skeleton className="mt-3 h-4 w-48 rounded-none" aria-hidden />
          ) : (
            <p className="mt-2 text-sm text-muted">
              {ids.length
                ? `${ids.length} piece${ids.length === 1 ? "" : "s"} saved for later`
                : "Pieces you love will land here."}
            </p>
          )}
        </header>

        {showLoader ? (
          <ProductGridSkeleton count={4} />
        ) : items.length === 0 ? (
          <div className="border border-line bg-white px-6 py-16 text-center">
            <IconHeart className="mx-auto text-terracotta" />
            <p className="mt-4 font-serif text-2xl text-ink">
              Your wishlist is empty
            </p>
            <p className="mt-2 text-sm text-muted">
              Tap the heart on a piece to save it.
            </p>
            <Link href="/shop" className="btn-primary mt-8 inline-flex">
              Browse the shop
            </Link>
          </div>
        ) : (
          <div className="stagger-children grid grid-cols-2 gap-x-3 gap-y-8 sm:gap-x-5 sm:gap-y-10 md:grid-cols-3 lg:grid-cols-4">
            {items.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
