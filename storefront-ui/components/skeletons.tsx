/** Soft shimmer placeholders while API / CMS content loads. */

import type { ReactNode } from "react";

export type SkeletonTone = "paper" | "cream" | "surface" | "soft" | "dark";

/** Keep the skeleton up until data is ready, then fade/blur the real content in. */
export function ContentAfterSkeleton({
  loading,
  skeleton,
  children,
  className = "",
}: {
  loading: boolean;
  skeleton: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  if (loading) return <>{skeleton}</>;
  return <div className={`skeleton-swap-in ${className}`.trim()}>{children}</div>;
}

const SHIMMER_CLASS: Record<SkeletonTone, string> = {
  paper: "skeleton-shimmer-paper",
  cream: "skeleton-shimmer-paper",
  surface: "skeleton-shimmer-surface",
  soft: "skeleton-shimmer-soft",
  dark: "skeleton-shimmer-dark",
};

export function Skeleton({
  className = "",
  tone = "paper",
}: {
  className?: string;
  tone?: SkeletonTone;
}) {
  return (
    <div
      className={`rounded-sm ${SHIMMER_CLASS[tone]} ${className}`}
      aria-hidden
    />
  );
}

export function ProductCardSkeleton() {
  return (
    <div className="animate-panel-in" aria-hidden>
      <Skeleton className="aspect-[3/4] w-full rounded-none" />
      <Skeleton className="mt-3 h-4 w-[78%] sm:mt-5" />
      <Skeleton className="mt-2 h-3 w-[42%]" />
      <Skeleton className="mt-2 h-2.5 w-[55%]" />
    </div>
  );
}

export function ProductGridSkeleton({
  count = 8,
  className = "grid grid-cols-2 gap-x-2.5 gap-y-10 sm:gap-x-8 sm:gap-y-20 lg:gap-x-12 lg:gap-y-24",
}: {
  count?: number;
  className?: string;
}) {
  return (
    <div
      className={`min-h-[24rem] ${className}`}
      aria-busy="true"
      aria-label="Loading products"
    >
      {Array.from({ length: count }).map((_, i) => (
        <ProductCardSkeleton key={i} />
      ))}
    </div>
  );
}

/** Bag page placeholder while cart hydrates from the API. */
export function BagLinesSkeleton({
  rows = 3,
  compact = false,
}: {
  rows?: number;
  compact?: boolean;
}) {
  if (compact) {
    return (
      <ul
        className="animate-panel-in divide-y divide-line px-5"
        aria-busy="true"
        aria-label="Loading bag"
      >
        {Array.from({ length: rows }).map((_, i) => (
          <li key={i} className="flex gap-3 py-4">
            <Skeleton className="h-24 w-[4.5rem] shrink-0 rounded-none" />
            <div className="min-w-0 flex-1 space-y-2 py-1">
              <Skeleton className="h-4 w-[70%] rounded-none" />
              <Skeleton className="h-3 w-24 rounded-none" />
              <Skeleton className="h-8 w-28 rounded-none" />
            </div>
            <Skeleton className="mt-1 h-4 w-12 shrink-0 rounded-none" />
          </li>
        ))}
      </ul>
    );
  }
  return (
    <div
      className="mx-auto max-w-6xl animate-panel-in"
      aria-busy="true"
      aria-label="Loading bag"
    >
      <div className="border-b border-line pb-4">
        <Skeleton className="h-9 w-40 rounded-none" />
        <Skeleton className="mt-2 h-4 w-24 rounded-none" />
      </div>
      <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1fr)_320px] xl:grid-cols-[minmax(0,1fr)_340px]">
        <ul className="divide-y divide-line border-y border-line">
          {Array.from({ length: rows }).map((_, i) => (
            <li key={i} className="flex gap-4 py-5">
              <Skeleton className="h-28 w-20 shrink-0 rounded-none sm:h-32 sm:w-24" />
              <div className="min-w-0 flex-1 space-y-2 py-1">
                <Skeleton className="h-4 w-[70%] rounded-none" />
                <Skeleton className="h-3 w-24 rounded-none" />
                <Skeleton className="h-8 w-28 rounded-none" />
              </div>
              <Skeleton className="mt-1 h-4 w-14 shrink-0 rounded-none" />
            </li>
          ))}
        </ul>
        <div className="space-y-3 border border-line bg-white/70 p-5">
          <Skeleton className="h-5 w-32 rounded-none" />
          <Skeleton className="h-3 w-full rounded-none" />
          <Skeleton className="h-3 w-[80%] rounded-none" />
          <Skeleton className="mt-4 h-11 w-full rounded-none" />
        </div>
      </div>
    </div>
  );
}

/** Checkout page placeholder — stepper, items, forms, 28rem summary. */
export function CheckoutPageSkeleton() {
  return (
    <main
      className="mx-auto max-w-[1280px] overflow-x-clip px-4 pb-28 pt-5 sm:px-6 sm:pb-12 sm:pt-8 md:pt-12"
      aria-busy="true"
      aria-label="Loading checkout"
    >
      <div className="mb-8 flex max-w-full justify-center overflow-x-clip px-1 sm:mb-10">
        <div className="inline-flex items-center">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="flex items-center">
              <Skeleton className="h-5 w-5 rounded-none" />
              {i < 2 ? (
                <span className="mx-2 h-px w-6 bg-ink/12 sm:mx-4 sm:w-14" />
              ) : null}
            </div>
          ))}
        </div>
      </div>
      <Skeleton className="h-10 w-40 rounded-none sm:h-12" />
      <Skeleton className="mt-2 mb-8 h-3.5 w-64 max-w-full rounded-none sm:mb-12" />
      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,28rem)] lg:gap-12 xl:gap-16">
        <div className="space-y-10 sm:space-y-12">
          <section>
            <div className="mb-5 flex items-baseline justify-between gap-3">
              <Skeleton className="h-7 w-20 rounded-none" />
              <Skeleton className="h-3 w-16 rounded-none" />
            </div>
            <ul className="divide-y divide-ink/10">
              {Array.from({ length: 2 }).map((_, i) => (
                <li key={i} className="flex gap-4 py-5">
                  <Skeleton className="h-24 w-[4.5rem] shrink-0 rounded-none sm:h-28 sm:w-20" />
                  <div className="min-w-0 flex-1 space-y-2">
                    <Skeleton className="h-4 w-[70%] rounded-none" />
                    <Skeleton className="h-3 w-24 rounded-none" />
                    <Skeleton className="h-8 w-28 rounded-none" />
                  </div>
                </li>
              ))}
            </ul>
          </section>
          <section className="space-y-3">
            <Skeleton className="h-7 w-24 rounded-none" />
            <Skeleton className="h-11 w-full max-w-md rounded-none" />
          </section>
          <section className="space-y-3">
            <Skeleton className="h-7 w-28 rounded-none" />
            <Skeleton className="h-20 w-full rounded-none" />
            <Skeleton className="h-20 w-full rounded-none" />
          </section>
        </div>
        <div className="hidden space-y-4 border border-line bg-white/70 p-5 lg:block">
          <Skeleton className="h-5 w-20 rounded-none" />
          <Skeleton className="h-3 w-full rounded-none" />
          <Skeleton className="h-3 w-[80%] rounded-none" />
          <Skeleton className="mt-4 h-11 w-full rounded-none" />
        </div>
      </div>
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-ink/10 bg-white px-4 py-3.5 lg:hidden">
        <Skeleton className="h-11 w-full rounded-none" />
      </div>
    </main>
  );
}

export function BagDrawerFooterSkeleton() {
  return (
    <div className="shrink-0 drawer-footer-glass px-5 pt-4 pb-[max(1rem,env(safe-area-inset-bottom,0px))]">
      <div className="flex items-baseline justify-between">
        <Skeleton className="h-3 w-16 rounded-none" />
        <Skeleton className="h-6 w-20 rounded-none" />
      </div>
      <Skeleton className="mt-2 h-3 w-48 max-w-full rounded-none" />
      <Skeleton className="mt-4 h-12 w-full rounded-none" />
    </div>
  );
}

export function ProductDetailSkeleton() {
  return (
    <main
      className="bg-paper pb-28 md:pb-16"
      aria-busy="true"
      aria-label="Loading product"
    >
      <div className="mx-auto grid max-w-[1400px] lg:grid-cols-12 lg:items-start">
        <div className="min-w-0 px-0 pt-0 sm:px-6 sm:pt-6 lg:col-span-7 lg:px-10 lg:pt-10 xl:col-span-8">
          <div className="lg:hidden">
            <Skeleton className="aspect-[3/4] w-full rounded-none" />
            <Skeleton className="mx-auto mt-4 h-2 w-10 rounded-none" />
            <div className="pdp-thumb-rail mt-3">
              <div className="flex gap-2 pb-1">
                {Array.from({ length: 4 }).map((_, i) => (
                  <Skeleton
                    key={i}
                    className="h-14 w-11 shrink-0 rounded-none"
                  />
                ))}
              </div>
            </div>
          </div>
          <div className="hidden lg:block">
            <Skeleton className="aspect-[3/4] w-full rounded-none" />
            <div className="mt-4 flex gap-2 pb-1">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton
                  key={i}
                  className="h-[4.5rem] w-[3.25rem] shrink-0 rounded-none"
                />
              ))}
            </div>
          </div>
        </div>

        <div className="min-w-0 px-4 py-6 sm:px-6 sm:py-10 lg:col-span-5 lg:sticky lg:top-[calc(5.5rem+0.5rem)] lg:self-start lg:px-10 lg:py-12 xl:col-span-4 xl:px-12">
          <Skeleton className="h-2.5 w-24" />
          <Skeleton className="mt-5 h-9 w-[88%] md:h-11" />
          <Skeleton className="mt-6 h-5 w-28" />

          <Skeleton className="mt-8 h-2.5 w-14" />
          <div className="pdp-size-row mt-4">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton
                key={i}
                className="h-[2.75rem] w-12 shrink-0 rounded-none"
              />
            ))}
          </div>

          <div className="pdp-action-stage">
            <div className="pdp-action-panel">
              <Skeleton className="h-2.5 w-16" />
              <Skeleton className="mt-4 h-11 w-full rounded-none" />
            </div>
          </div>

          <Skeleton className="mt-6 h-3 w-48 max-w-full" />

          <div className="mt-10 space-y-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <Skeleton key={i} className="h-3 w-full max-w-md" />
            ))}
          </div>
        </div>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-ink/10 bg-white px-4 py-3 md:hidden">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="mt-1.5 h-3 w-16" />
          </div>
          <Skeleton className="h-10 w-24 shrink-0 rounded-none" />
        </div>
      </div>
    </main>
  );
}

export function OrderRowSkeleton() {
  return (
    <article className="account-glass-card">
      <div className="p-4 sm:p-5">
        <div className="flex gap-4 sm:gap-5">
          <div className="flex shrink-0 -space-x-2.5">
            {Array.from({ length: 3 }).map((_, i) => (
              <Skeleton
                key={i}
                tone="paper"
                className="h-[4.5rem] w-12 rounded-none ring-2 ring-white sm:h-20 sm:w-14"
              />
            ))}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
              <div className="min-w-0 space-y-2">
                <Skeleton tone="paper" className="h-3 w-20" />
                <Skeleton tone="paper" className="h-6 w-36 sm:h-7" />
              </div>
              <Skeleton tone="paper" className="h-6 w-16 rounded-full" />
            </div>
            <Skeleton tone="paper" className="mt-2 h-4 w-full max-w-sm" />
            <Skeleton tone="paper" className="mt-3 h-4 w-20" />
          </div>
        </div>
      </div>
    </article>
  );
}

export function OrdersListSkeleton({ count = 3 }: { count?: number }) {
  return (
    <div className="grid gap-4 sm:gap-5" aria-busy="true" aria-label="Loading orders">
      {Array.from({ length: count }).map((_, i) => (
        <OrderRowSkeleton key={i} />
      ))}
    </div>
  );
}

export function FilterSectionSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-6" aria-busy="true" aria-hidden>
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="space-y-3">
          <Skeleton className="h-3 w-20" />
          <div className="flex flex-wrap gap-2">
            {Array.from({ length: i === 0 ? 5 : 4 }).map((__, j) => (
              <Skeleton key={j} className="h-8 w-16 rounded-none" />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export function AboutHeroSkeleton() {
  return (
    <div className="flex flex-col items-center gap-4 px-6" aria-busy="true">
      <Skeleton tone="dark" className="h-10 w-48" />
      <Skeleton tone="dark" className="h-4 w-full max-w-md" />
      <Skeleton tone="dark" className="h-4 w-[80%] max-w-sm" />
    </div>
  );
}

export function AccountHeaderSkeleton() {
  return (
    <header className="mb-6 lg:mb-10">
      <Skeleton tone="paper" className="h-9 w-36 sm:h-10 sm:w-44" />
    </header>
  );
}

export function AccountSidebarSkeleton() {
  return (
    <div className="lg:sticky lg:top-28" aria-busy="true" aria-label="Loading account menu">
      <div className="mb-8 hidden lg:block">
        <Skeleton tone="paper" className="h-3 w-16" />
        <Skeleton tone="paper" className="mt-3 h-8 w-40" />
        <Skeleton tone="paper" className="mt-2 h-3 w-48" />
      </div>
      <div className="sticky top-16 z-30 -mx-4 mb-8 border-b border-ink/10 px-4 lg:static lg:mx-0 lg:mb-0 lg:border-0 lg:px-0">
        <div className="grid grid-cols-4 lg:flex lg:flex-col lg:gap-1">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton
              key={i}
              tone="paper"
              className="mx-auto my-3.5 h-3 w-12 rounded-none lg:mx-0 lg:my-2.5 lg:w-16"
            />
          ))}
        </div>
      </div>
    </div>
  );
}

export function AccountProfileSkeleton() {
  return (
    <section className="space-y-6 sm:space-y-8" aria-busy="true" aria-label="Loading profile">
      <div className="account-glass-card space-y-4 p-5 sm:p-6">
        <div className="flex flex-wrap items-baseline gap-x-6 gap-y-2">
          <div>
            <Skeleton tone="paper" className="h-3 w-10" />
            <Skeleton tone="paper" className="mt-1 h-4 w-28" />
          </div>
          <div>
            <Skeleton tone="paper" className="h-3 w-12" />
            <Skeleton tone="paper" className="mt-1 h-4 w-40" />
          </div>
        </div>
        <Skeleton tone="paper" className="h-4 w-48 max-w-full" />
      </div>
      <div className="account-glass-card space-y-5 p-5 sm:p-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <Skeleton tone="paper" className="h-3 w-16" />
            <Skeleton tone="paper" className="mt-1 h-8 w-36" />
          </div>
          <Skeleton tone="paper" className="h-3 w-14" />
        </div>
        {Array.from({ length: 2 }).map((_, i) => (
          <div key={i} className="border-b border-ink/10 py-5 last:border-0 last:pb-0">
            <Skeleton tone="paper" className="h-4 w-32" />
            <Skeleton tone="paper" className="mt-2 h-3 w-full max-w-sm" />
            <Skeleton tone="paper" className="mt-1.5 h-3 w-40" />
          </div>
        ))}
      </div>
    </section>
  );
}

export function AccountPageSkeleton({
  tab = "orders",
}: {
  tab?: "orders" | "profile" | "questions" | "support";
}) {
  return (
    <div aria-busy="true">
      <AccountHeaderSkeleton />
      {tab === "orders" ? <OrdersListSkeleton /> : null}
      {tab === "profile" ? <AccountProfileSkeleton /> : null}
      {tab === "questions" ? <AccountCardListSkeleton /> : null}
      {tab === "support" ? <AccountCardListSkeleton /> : null}
    </div>
  );
}

export function AccountCardListSkeleton({ count = 3 }: { count?: number }) {
  return (
    <div
      className="space-y-3"
      aria-busy="true"
      aria-label="Loading"
    >
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="account-glass-card p-5 sm:p-6">
          <Skeleton tone="paper" className="h-3 w-24" />
          <Skeleton tone="paper" className="mt-3 h-6 w-48 max-w-full" />
          <Skeleton tone="paper" className="mt-3 h-4 w-full" />
          <Skeleton tone="paper" className="mt-2 h-4 w-[80%] max-w-md" />
          <Skeleton tone="paper" className="mt-4 h-3 w-28" />
        </div>
      ))}
    </div>
  );
}

export function QaListSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <ul className="space-y-5" aria-busy="true" aria-label="Loading questions">
      {Array.from({ length: rows }).map((_, i) => (
        <li key={i} className="border-b border-ink/10 pb-5">
          <Skeleton className="h-3 w-28" />
          <Skeleton className="mt-2 h-4 w-full" />
          <Skeleton className="mt-2 h-4 w-[85%] max-w-md" />
          <Skeleton className="mt-3 h-3.5 w-full max-w-lg" />
        </li>
      ))}
    </ul>
  );
}

export function TrackingTimelineSkeleton() {
  return (
    <div
      className="animate-panel-in space-y-4"
      aria-busy="true"
      aria-label="Loading tracking"
    >
      <div className="border border-ink/10 bg-white px-4 py-4 sm:px-5">
        <Skeleton className="h-6 w-36" />
        <Skeleton className="mt-2 h-4 w-48 max-w-full" />
        <div className="mt-4 grid grid-cols-4 gap-1">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="text-center">
              <Skeleton className="mx-auto h-1 w-full rounded-none" />
              <Skeleton className="mx-auto mt-1.5 h-2 w-10" />
            </div>
          ))}
        </div>
        <Skeleton className="mt-4 h-3 w-24" />
        <Skeleton className="mt-1 h-4 w-40" />
        <div className="mt-5 space-y-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="flex gap-3">
              <Skeleton className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full" />
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex justify-between gap-2">
                  <Skeleton className="h-3.5 w-28" />
                  <Skeleton className="h-3 w-20" />
                </div>
                <Skeleton className="h-3 w-[70%] max-w-xs" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function OrderDetailSkeleton() {
  return (
    <div
      className="tab-panel space-y-6"
      aria-busy="true"
      aria-label="Loading order"
    >
      <Skeleton tone="paper" className="h-3 w-28" />
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-6">
        <div className="space-y-2">
          <Skeleton tone="paper" className="h-3 w-16" />
          <Skeleton tone="paper" className="h-7 w-56 sm:h-8 sm:w-64" />
          <Skeleton tone="paper" className="h-3 w-40" />
        </div>
        <div className="flex flex-col items-end gap-2">
          <Skeleton tone="paper" className="h-8 w-16" />
          <Skeleton tone="paper" className="h-9 w-20 rounded-none" />
        </div>
      </header>

      {/* Invoice strip */}
      <section className="sf-card px-4 py-4 sm:px-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-2">
            <Skeleton tone="surface" className="h-5 w-28" />
            <Skeleton tone="surface" className="h-3 w-48 max-w-full" />
          </div>
          <Skeleton tone="surface" className="h-10 w-36 rounded-none" />
        </div>
      </section>

      {/* Current status */}
      <section className="sf-card px-4 py-4 sm:px-5 sm:py-5">
        <Skeleton tone="surface" className="h-3 w-28" />
        <Skeleton tone="surface" className="mt-2 h-8 w-24" />
        <Skeleton tone="surface" className="mt-2 h-4 w-full max-w-md" />
        <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2">
          <Skeleton tone="surface" className="h-4 w-36" />
          <Skeleton tone="surface" className="h-4 w-28" />
          <Skeleton tone="surface" className="h-4 w-40" />
        </div>
        <Skeleton tone="surface" className="mt-4 h-3 w-full max-w-sm" />
      </section>

      {/* Shipment */}
      <section className="sf-card px-4 py-4 sm:px-5">
        <Skeleton tone="surface" className="h-6 w-52" />
        <Skeleton tone="surface" className="mt-2 h-3 w-full max-w-lg" />
        <div className="mt-4 space-y-3">
          {Array.from({ length: 1 }).map((_, i) => (
            <div
              key={i}
              className="border border-line bg-paper-muted/50 px-3 py-3"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <Skeleton tone="surface" className="h-3 w-24" />
                <Skeleton tone="surface" className="h-3 w-40" />
              </div>
              <div className="mt-2 space-y-1.5">
                <div className="flex items-center gap-2">
                  <Skeleton
                    tone="surface"
                    className="h-8 w-6 shrink-0 rounded-none"
                  />
                  <Skeleton tone="surface" className="h-3 w-[70%]" />
                </div>
                <div className="flex items-center gap-2">
                  <Skeleton
                    tone="surface"
                    className="h-8 w-6 shrink-0 rounded-none"
                  />
                  <Skeleton tone="surface" className="h-3 w-[55%]" />
                </div>
              </div>
              <Skeleton tone="surface" className="mt-2 h-3 w-24" />
            </div>
          ))}
        </div>
      </section>

      {/* Timeline */}
      <section className="border border-line bg-white">
        <div className="border-b border-line px-4 py-3.5 sm:px-5 sm:py-4">
          <Skeleton tone="surface" className="h-6 w-40" />
          <Skeleton tone="surface" className="mt-2 h-3 w-48" />
        </div>
        <div className="space-y-5 px-4 py-4 sm:px-5 sm:py-5">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="flex gap-4">
              <Skeleton
                tone="surface"
                className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full"
              />
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex flex-wrap justify-between gap-2">
                  <Skeleton tone="surface" className="h-4 w-24" />
                  <Skeleton tone="surface" className="h-3 w-28" />
                </div>
                <Skeleton tone="surface" className="h-3 w-[80%] max-w-xs" />
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

export function OrderConfirmationSkeleton() {
  return (
    <div
      className="mt-4 animate-panel-in space-y-6 sm:mt-6"
      aria-busy="true"
      aria-label="Loading order confirmation"
    >
      <section className="border border-line bg-white px-4 py-6 sm:px-6 sm:py-8">
        <Skeleton tone="paper" className="h-3 w-28 rounded-none" />
        <Skeleton tone="soft" className="mt-3 h-9 w-40 rounded-none" />
        <Skeleton tone="paper" className="mt-3 h-4 w-[80%] max-w-md rounded-none" />
        <Skeleton tone="paper" className="mt-2 h-3 w-24 rounded-none" />
        <div className="mt-6 grid grid-cols-4 gap-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="flex flex-col items-center gap-2">
              <Skeleton tone="soft" className="h-6 w-6 rounded-full" />
              <Skeleton tone="paper" className="h-2 w-12 rounded-none" />
            </div>
          ))}
        </div>
      </section>

      {/* Items */}
      <ul className="divide-y divide-line border border-line bg-white">
        {Array.from({ length: 2 }).map((_, i) => (
          <li key={i} className="flex gap-3 px-4 py-3">
            <Skeleton
              tone="soft"
              className="h-16 w-12 shrink-0 rounded-none"
            />
            <div className="min-w-0 flex-1 space-y-2">
              <Skeleton tone="soft" className="h-4 w-3/4 rounded-none" />
              <Skeleton tone="paper" className="h-3 w-24 rounded-none" />
            </div>
            <Skeleton tone="soft" className="h-4 w-14 shrink-0 rounded-none" />
          </li>
        ))}
      </ul>

      {/* Price details */}
      <section className="border border-line bg-white px-4 py-4 sm:px-5">
        <Skeleton tone="paper" className="h-3 w-24 rounded-none" />
        <div className="mt-3 space-y-2.5">
          <div className="flex justify-between">
            <Skeleton tone="paper" className="h-4 w-20 rounded-none" />
            <Skeleton tone="soft" className="h-4 w-16 rounded-none" />
          </div>
          <div className="flex justify-between">
            <Skeleton tone="paper" className="h-4 w-28 rounded-none" />
            <Skeleton tone="soft" className="h-4 w-12 rounded-none" />
          </div>
          <div className="flex justify-between">
            <Skeleton tone="paper" className="h-4 w-16 rounded-none" />
            <Skeleton tone="soft" className="h-4 w-14 rounded-none" />
          </div>
          <div className="flex justify-between">
            <Skeleton tone="paper" className="h-4 w-24 rounded-none" />
            <Skeleton tone="soft" className="h-4 w-10 rounded-none" />
          </div>
          <div className="flex justify-between border-t border-line pt-3">
            <Skeleton tone="soft" className="h-6 w-28 rounded-none" />
            <Skeleton tone="soft" className="h-6 w-20 rounded-none" />
          </div>
        </div>
      </section>

      {/* Address */}
      <section className="border border-line bg-white px-4 py-4 sm:px-5">
        <Skeleton tone="soft" className="h-6 w-40 rounded-none" />
        <div className="mt-3 space-y-2">
          <Skeleton tone="paper" className="h-3 w-36 rounded-none" />
          <Skeleton tone="paper" className="h-3 w-56 rounded-none" />
          <Skeleton tone="paper" className="h-3 w-44 rounded-none" />
        </div>
      </section>
    </div>
  );
}

/** Full confirmation page placeholder (stepper + payment bridge + pack list). */
export function OrderConfirmationPageSkeleton() {
  return (
    <main>
      <div className="container-site animate-panel-in overflow-x-clip py-8 md:py-12">
        <div
          className="mx-auto max-w-lg"
          aria-busy="true"
          aria-label="Loading order confirmation"
        >
          <div className="mb-8 flex max-w-full justify-center overflow-x-clip px-1 sm:mb-10">
            <div className="inline-flex items-center">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="flex items-center">
                  <Skeleton tone="soft" className="h-5 w-5 rounded-none" />
                  {i < 2 ? (
                    <span className="mx-2 h-px w-6 bg-ink/12 sm:mx-4 sm:w-14" />
                  ) : null}
                </div>
              ))}
            </div>
          </div>

          <div className="mx-auto w-full min-w-0 px-1 py-6 text-center sm:py-8">
            <Skeleton
              tone="soft"
              className="mx-auto h-16 w-16 rounded-none"
            />
            <Skeleton
              tone="paper"
              className="mx-auto mt-6 h-3 w-20 rounded-none"
            />
            <Skeleton
              tone="soft"
              className="mx-auto mt-3 h-8 w-56 max-w-full rounded-none"
            />
            <Skeleton
              tone="paper"
              className="mx-auto mt-3 h-3.5 w-64 max-w-full rounded-none"
            />
          </div>

          <ul className="divide-y divide-line border border-line bg-white">
            {Array.from({ length: 2 }).map((_, i) => (
              <li key={i} className="flex gap-3 px-4 py-3">
                <Skeleton
                  tone="soft"
                  className="h-16 w-12 shrink-0 rounded-none"
                />
                <div className="min-w-0 flex-1 space-y-2">
                  <Skeleton tone="soft" className="h-4 w-3/4 rounded-none" />
                  <Skeleton tone="paper" className="h-3 w-24 rounded-none" />
                </div>
                <Skeleton tone="soft" className="h-4 w-14 shrink-0 rounded-none" />
              </li>
            ))}
          </ul>
        </div>
      </div>
    </main>
  );
}

/** Section title + subtitle + optional action — use instead of painting static chrome early. */
export function SectionHeaderSkeleton({
  align = "left",
  withAction = true,
}: {
  align?: "left" | "center";
  withAction?: boolean;
}) {
  return (
    <div
      className={`mb-8 flex flex-wrap items-end gap-4 ${
        align === "center" ? "justify-center text-center" : "justify-between"
      }`}
      aria-busy="true"
      aria-hidden
    >
      <div className={align === "center" ? "flex w-full flex-col items-center" : "min-w-0"}>
        <Skeleton className="h-2.5 w-24" />
        <Skeleton className="mt-2 h-8 w-48 md:h-9 md:w-56" />
        <Skeleton className="mt-2 h-3.5 w-64 max-w-full" />
      </div>
      {withAction ? <Skeleton className="h-4 w-20 shrink-0" /> : null}
    </div>
  );
}

export function ProductSectionSkeleton({
  count = 5,
  align = "left",
}: {
  count?: number;
  align?: "left" | "center";
}) {
  return (
    <div aria-busy="true" aria-label="Loading section">
      <SectionHeaderSkeleton align={align} />
      <ProductGridSkeleton count={count} />
    </div>
  );
}

export function HomeSplitPanelsSkeleton() {
  return (
    <section className="container-site py-12 md:py-16" aria-busy="true" aria-label="Loading">
      <div className="grid gap-4 md:grid-cols-2 md:gap-5">
        {[0, 1].map((i) => (
          <div
            key={i}
            className="grid overflow-hidden border border-line bg-paper md:grid-cols-2"
          >
            <div className="flex flex-col justify-center p-6 md:p-8">
              <Skeleton className="h-8 w-8" />
              <Skeleton className="mt-3 h-7 w-32" />
              <div className="mt-3 space-y-2">
                <Skeleton className="h-3.5 w-full" />
                <Skeleton className="h-3.5 w-[88%]" />
              </div>
              <Skeleton className="mt-5 h-3.5 w-28" />
            </div>
            <Skeleton tone="soft" className="min-h-[200px] w-full rounded-none md:min-h-full" />
          </div>
        ))}
      </div>
    </section>
  );
}

export function TechniqueStripSkeleton() {
  return (
    <section className="border-y border-line bg-paper-muted/40" aria-busy="true" aria-hidden>
      <ul className="mx-auto grid max-w-[1400px] grid-cols-2 divide-x divide-y divide-line md:grid-cols-4 md:divide-y-0">
        {[1, 2, 3, 4].map((i) => (
          <li key={i} className="flex items-center justify-center gap-2.5 px-4 py-4">
            <Skeleton tone="soft" className="h-5 w-5" />
            <Skeleton tone="soft" className="h-3.5 w-20" />
          </li>
        ))}
      </ul>
    </section>
  );
}

export function CraftBandSkeleton() {
  return (
    <section className="relative overflow-hidden border-t border-line" aria-busy="true">
      <div className="grid md:grid-cols-2">
        <Skeleton tone="dark" className="min-h-[300px] w-full rounded-none md:min-h-[420px]" />
        <div className="flex flex-col justify-center bg-paper px-6 py-14 sm:px-10 lg:px-16">
          <Skeleton tone="paper" className="h-2.5 w-16" />
          <Skeleton tone="paper" className="mt-3 h-9 w-64 max-w-full" />
          <div className="mt-5 max-w-md space-y-2">
            <Skeleton tone="paper" className="h-3.5 w-full" />
            <Skeleton tone="paper" className="h-3.5 w-[90%]" />
          </div>
          <Skeleton tone="paper" className="mt-8 h-11 w-36 rounded-none" />
        </div>
      </div>
    </section>
  );
}

export function FooterSkeleton() {
  return (
    <footer className="relative overflow-hidden bg-ink text-cream" aria-busy="true">
      <div className="container-site relative grid gap-8 py-9 md:grid-cols-2 md:gap-8 lg:grid-cols-12 lg:gap-8 lg:py-11">
        <div className="md:col-span-2 lg:col-span-4">
          <Skeleton tone="dark" className="h-8 w-28" />
          <div className="mt-4 max-w-sm space-y-2">
            <Skeleton tone="dark" className="h-6 w-[90%]" />
            <Skeleton tone="dark" className="h-3.5 w-full" />
            <Skeleton tone="dark" className="h-3.5 w-[75%]" />
          </div>
        </div>
        {[0, 1, 2, 3].map((col) => (
          <div key={col} className="lg:col-span-2">
            <Skeleton tone="dark" className="mb-3.5 h-2.5 w-16" />
            <div className="space-y-2.5">
              {[1, 2, 3].map((r) => (
                <Skeleton key={r} tone="dark" className="h-3.5 w-20" />
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="border-t border-white/[0.07]">
        <div className="container-site flex flex-col gap-2 py-3.5 sm:flex-row sm:justify-between">
          <Skeleton tone="dark" className="h-3 w-48" />
          <Skeleton tone="dark" className="h-3 w-40" />
        </div>
      </div>
    </footer>
  );
}

function MagazineKickerSkeleton() {
  return <Skeleton className="h-2.5 w-[7.5rem] rounded-none" />;
}

export function MagazineLooksSkeleton() {
  return (
    <div className="mx-auto w-full max-w-[1400px]">
      <MagazineKickerSkeleton />
      <Skeleton className="mt-6 aspect-[4/5] w-full rounded-none lg:hidden" />
      <div className="mt-6 hidden grid-cols-3 gap-5 lg:grid">
        {Array.from({ length: 3 }).map((_, i) => (
          <Skeleton key={i} className="aspect-[4/5] w-full rounded-none" />
        ))}
      </div>
    </div>
  );
}

export function MagazineOverviewSkeleton() {
  return (
    <div className="mx-auto w-full max-w-[1400px]">
      <MagazineKickerSkeleton />
      <div className="mt-6 grid items-center gap-6 md:grid-cols-12 md:gap-8">
        <Skeleton className="aspect-[4/5] w-full rounded-none md:col-span-7 md:aspect-[16/10]" />
        <div className="space-y-3 md:col-span-5">
          <Skeleton className="h-3.5 w-full rounded-none" />
          <Skeleton className="h-3.5 w-[92%] rounded-none" />
          <Skeleton className="h-3.5 w-[74%] rounded-none" />
        </div>
      </div>
    </div>
  );
}

export function MagazineFramesSkeleton() {
  return (
    <div className="mx-auto w-full max-w-[1400px]">
      <MagazineKickerSkeleton />
      <Skeleton className="mt-6 aspect-[9/11] w-full rounded-none lg:hidden" />
      <div className="mt-6 hidden grid-cols-3 gap-4 lg:grid">
        {Array.from({ length: 3 }).map((_, i) => (
          <Skeleton key={i} className="aspect-[9/16] w-full rounded-none" />
        ))}
      </div>
    </div>
  );
}

export function MagazineShopSkeleton() {
  return (
    <div className="mx-auto w-full max-w-[1400px]">
      <MagazineKickerSkeleton />
      <div className="mt-6 grid gap-4 sm:gap-5 lg:grid-cols-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="aspect-[4/5] w-full rounded-none" />
        ))}
      </div>
    </div>
  );
}

export function MagazineEditionsSkeleton() {
  return (
    <div className="mx-auto w-full max-w-[1400px]">
      <MagazineKickerSkeleton />
      <Skeleton className="mt-6 aspect-[4/5] w-full !rounded-none lg:hidden" />
      <div className="mt-6 hidden lg:grid lg:grid-cols-[minmax(0,7fr)_minmax(20rem,5fr)] lg:items-center lg:gap-10">
        <Skeleton className="aspect-[16/10] w-full !rounded-none" />
        <div className="space-y-3">
          <Skeleton className="h-2.5 w-14 !rounded-none" />
          <Skeleton className="h-7 w-52 max-w-full !rounded-none" />
          <Skeleton className="h-3.5 w-full !rounded-none" />
          <Skeleton className="h-3.5 w-[78%] !rounded-none" />
        </div>
      </div>
    </div>
  );
}

export function CollectionMagazineSkeleton() {
  return (
    <main className="bg-paper pb-24" aria-busy="true" aria-label="Loading collection">
      <Skeleton
        tone="dark"
        className="magazine-hero--below-nav h-[100svh] min-h-[100svh] w-full rounded-none"
      />
      <div className="magazine-inset mx-auto w-full max-w-none space-y-8 py-5 sm:space-y-10 sm:py-6 lg:py-8">
        <MagazineLooksSkeleton />
        <MagazineOverviewSkeleton />
        <MagazineFramesSkeleton />
        <MagazineShopSkeleton />
        <MagazineEditionsSkeleton />
      </div>
    </main>
  );
}

export function RelatedSectionSkeleton({
  count = 4,
  withAction = true,
  withSubtitle = true,
  layout = "grid",
  columns = "grid-cols-2 gap-x-4 gap-y-12 sm:gap-x-8 md:grid-cols-4",
}: {
  count?: number;
  withAction?: boolean;
  withSubtitle?: boolean;
  layout?: "grid" | "scroll";
  columns?: string;
}) {
  return (
    <div aria-busy="true" aria-label="Loading">
      <div
        className={`mb-12 flex flex-col items-start justify-between gap-6 ${
          withAction ? "sm:flex-row sm:items-end" : ""
        }`}
      >
        <div className={withAction ? "min-w-0" : "w-full"}>
          <Skeleton className="h-9 w-56 max-w-full md:h-10" />
          {withSubtitle ? (
            <Skeleton className="mt-3 h-3.5 w-64 max-w-full" />
          ) : null}
        </div>
        {withAction ? <Skeleton className="h-4 w-28 shrink-0" /> : null}
      </div>
      {layout === "scroll" ? (
        <div className="flex gap-4 overflow-hidden sm:gap-8">
          {Array.from({ length: count }).map((_, i) => (
            <div key={i} className="w-[44vw] shrink-0 sm:w-[calc(25%-1.5rem)]">
              <ProductCardSkeleton />
            </div>
          ))}
        </div>
      ) : (
        <ProductGridSkeleton count={count} className={`grid ${columns}`} />
      )}
    </div>
  );
}

export function ReviewsSectionSkeleton({
  compact = false,
}: {
  compact?: boolean;
}) {
  if (compact) {
    return (
      <div className="py-10 text-center" aria-busy="true" aria-label="Loading reviews">
        <Skeleton className="mx-auto h-6 w-28" />
        <Skeleton className="mx-auto mt-4 h-3.5 w-48 max-w-full" />
        <Skeleton className="mx-auto mt-2 h-3.5 w-36" />
      </div>
    );
  }
  return (
    <section aria-busy="true" aria-label="Loading reviews">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Skeleton className="h-2.5 w-16" />
          <Skeleton className="mt-2 h-8 w-32 md:h-9" />
        </div>
        <Skeleton className="h-3 w-20 shrink-0" />
      </div>
      <div className="mt-8 grid gap-10 lg:grid-cols-[minmax(0,11rem)_1fr] lg:gap-14">
        <div className="space-y-3">
          <Skeleton className="h-14 w-20 md:h-16" />
          <Skeleton className="h-3.5 w-24" />
          <Skeleton className="h-3 w-20" />
        </div>
        <div className="max-w-md space-y-3 self-center">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-px w-full" />
          ))}
        </div>
      </div>
      <div className="mt-10 space-y-0 border-t border-ink/10">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="space-y-3 border-b border-ink/10 py-7">
            <Skeleton className="h-3.5 w-28" />
            <Skeleton className="h-3 w-20" />
            <Skeleton className="h-4 w-48" />
            <Skeleton className="h-3.5 w-full max-w-xl" />
            <Skeleton className="h-3.5 w-[85%] max-w-lg" />
          </div>
        ))}
      </div>
    </section>
  );
}

export function AboutPageSkeleton() {
  return (
    <main className="page-enter" aria-busy="true" aria-label="Loading">
      <section className="relative h-[min(70vh,520px)] w-full overflow-hidden bg-ink">
        <Skeleton tone="dark" className="absolute inset-0 rounded-none" />
        <div className="relative flex h-full flex-col justify-end px-6 pb-12 sm:px-10 md:px-14">
          <Skeleton tone="dark" className="h-2.5 w-16" />
          <Skeleton tone="dark" className="mt-2 h-10 w-40 md:h-12" />
          <div className="mt-3 max-w-xl space-y-2">
            <Skeleton tone="dark" className="h-3.5 w-full" />
            <Skeleton tone="dark" className="h-3.5 w-[80%]" />
          </div>
        </div>
      </section>
      <section className="container-site grid gap-6 py-14 md:grid-cols-2 md:gap-8 md:py-20">
        {[0, 1].map((i) => (
          <div key={i} className="border border-line bg-white p-6 md:p-8">
            <Skeleton tone="surface" className="h-2.5 w-24" />
            <Skeleton tone="surface" className="mt-2 h-7 w-32" />
            <div className="mt-3 space-y-2">
              <Skeleton tone="surface" className="h-3.5 w-full" />
              <Skeleton tone="surface" className="h-3.5 w-[88%]" />
            </div>
            <Skeleton tone="surface" className="mt-6 h-3.5 w-28" />
          </div>
        ))}
      </section>
      <section className="container-site pb-16">
        <Skeleton tone="paper" className="h-8 w-48" />
        <Skeleton tone="paper" className="mt-2 h-3.5 w-72 max-w-full" />
        <div className="mt-10 grid gap-8 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i}>
              <Skeleton tone="paper" className="mb-4 aspect-[4/3] w-full rounded-none" />
              <Skeleton tone="paper" className="h-6 w-40" />
              <Skeleton tone="paper" className="mt-2 h-3.5 w-full" />
            </div>
          ))}
        </div>
      </section>
      <section className="surface-soft py-16">
        <div className="container-site grid gap-12 md:grid-cols-2">
          <div className="space-y-3">
            <Skeleton tone="soft" className="h-2.5 w-16" />
            <Skeleton tone="soft" className="h-3.5 w-full" />
            <Skeleton tone="soft" className="h-3.5 w-[90%]" />
            <Skeleton tone="soft" className="mt-6 h-2.5 w-14" />
            <Skeleton tone="soft" className="h-3.5 w-full" />
          </div>
          <div className="space-y-3">
            <Skeleton tone="soft" className="h-2.5 w-16" />
            {[1, 2, 3, 4].map((i) => (
              <Skeleton key={i} tone="soft" className="h-3.5 w-full" />
            ))}
          </div>
        </div>
      </section>
    </main>
  );
}

export function PolicyPageSkeleton() {
  return (
    <main className="container-site page-enter py-12 md:py-16" aria-busy="true">
      <div className="mx-auto grid max-w-4xl gap-10 md:grid-cols-[180px_1fr]">
        <nav aria-hidden>
          <Skeleton className="h-2.5 w-12" />
          <div className="mt-3 space-y-2">
            {[1, 2, 3, 4, 5].map((i) => (
              <Skeleton key={i} className="h-4 w-24" />
            ))}
          </div>
        </nav>
        <article>
          <Skeleton className="h-9 w-48 md:h-10 md:w-56" />
          <div className="mt-6 space-y-2">
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-[92%]" />
            <Skeleton className="h-4 w-[80%]" />
            <Skeleton className="h-4 w-[88%]" />
            <Skeleton className="h-4 w-[70%]" />
          </div>
        </article>
      </div>
    </main>
  );
}

export function OffersPageSkeleton() {
  return (
    <main aria-busy="true" aria-label="Loading offers">
      <section className="surface-soft border-b border-line/60">
        <div className="container-site py-14 md:py-20">
          <Skeleton tone="soft" className="h-2.5 w-24" />
          <Skeleton tone="soft" className="mt-3 h-9 w-56 md:h-10" />
          <Skeleton tone="soft" className="mt-5 h-px w-16" />
          <div className="mt-4 max-w-lg space-y-2">
            <Skeleton tone="soft" className="h-3.5 w-full" />
            <Skeleton tone="soft" className="h-3.5 w-[85%]" />
          </div>
        </div>
      </section>
      <section className="container-site py-12 md:py-16">
        <Skeleton tone="paper" className="h-7 w-36" />
        <Skeleton tone="paper" className="mt-2 h-3.5 w-64" />
        <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} tone="paper" className="h-40 w-full rounded-none" />
          ))}
        </div>
      </section>
    </main>
  );
}

export function PlpChromeSkeleton() {
  return (
    <div className="mb-6 min-h-[5.5rem] space-y-2" aria-busy="true" aria-hidden>
      <Skeleton className="h-3 w-40" />
      <Skeleton className="h-8 w-48 md:h-9" />
      <Skeleton className="h-3.5 w-64 max-w-full" />
    </div>
  );
}
