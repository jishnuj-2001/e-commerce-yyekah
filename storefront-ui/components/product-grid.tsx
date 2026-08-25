import ProductCard from "@/components/product-card";
import EmptyState from "@/components/empty-state";
import { ProductGridSkeleton } from "@/components/skeletons";
import type { Product } from "@/types";

const DEFAULT_COLUMNS =
  "grid-cols-2 gap-x-3 gap-y-8 sm:gap-x-5 sm:gap-y-10 md:grid-cols-3 lg:grid-cols-4";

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
      <ProductGridSkeleton count={count} className={`grid ${columns}`} />
    );
  }

  if (!products.length) {
    return <EmptyState title={emptyTitle} body={emptyBody} />;
  }

  return (
    <div className={`stagger-children grid ${columns}`}>
      {products.map((p, i) => (
        <ProductCard key={p.id} product={p} priority={i < 4} />
      ))}
    </div>
  );
}
