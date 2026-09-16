"use client";

import ProductCard from "@/components/product-card";
import EmptyState from "@/components/empty-state";
import { ProductGridSkeleton } from "@/components/skeletons";
import SectionReveal from "@/components/section-reveal";
import type { Product } from "@/types";

const DEFAULT_COLUMNS =
  "grid-cols-2 gap-x-4 gap-y-10 sm:gap-x-6 sm:gap-y-14 md:grid-cols-3 lg:grid-cols-3";

type ProductGridProps = {
  products: Product[];
  loading?: boolean;
  emptyTitle?: string;
  emptyBody?: string;
  columns?: string;
  /** Skeleton card count while loading (defaults to 8). */
  count?: number;
  /** Keep showing current products while a refresh loads (when skeletonOnReload is false) */
  keepPrevious?: boolean;
  /** When true, show skeleton grid during reload instead of dimming previous results */
  skeletonOnReload?: boolean;
};

export default function ProductGrid({
  products,
  loading = false,
  emptyTitle = "No pieces found",
  emptyBody,
  columns = DEFAULT_COLUMNS,
  count = 8,
  keepPrevious = false,
  skeletonOnReload = true,
}: ProductGridProps) {
  const showSkeleton =
    loading && (!(keepPrevious && products.length) || skeletonOnReload);

  if (showSkeleton) {
    return (
      <div className="section-skeleton-out">
        <ProductGridSkeleton count={count} className={`grid ${columns}`} />
      </div>
    );
  }

  if (!products.length) {
    return <EmptyState title={emptyTitle} body={emptyBody} />;
  }

  return (
    <div className={`grid ${columns}`}>
      {products.map((p, i) => (
        <SectionReveal
          key={p.id}
          item
          variant="fade-up"
          delay={Math.min(i, 7) * 50}
        >
          <ProductCard product={p} priority={i < 4} />
        </SectionReveal>
      ))}
    </div>
  );
}
