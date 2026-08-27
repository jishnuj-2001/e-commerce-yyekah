/** Soft shimmer placeholders while API / CMS content loads. */

export type SkeletonTone = "cream" | "surface" | "soft" | "dark";

const SHIMMER_CLASS: Record<SkeletonTone, string> = {
  cream: "skeleton-shimmer-cream",
  surface: "skeleton-shimmer-surface",
  soft: "skeleton-shimmer-soft",
  dark: "skeleton-shimmer-dark",
};

export function Skeleton({
  className = "",
  tone = "cream",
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
    <div className="animate-panel-in">
      <Skeleton className="mb-2 aspect-[4/5] w-full rounded-none" />
      <Skeleton className="h-4 w-[85%]" />
      <Skeleton className="mt-1.5 h-2.5 w-20" />
      <Skeleton className="mt-1.5 h-3.5 w-14" />
      <Skeleton className="mt-2 h-8 w-full rounded-none" />
    </div>
  );
}

export function ProductGridSkeleton({
  count = 8,
  className = "grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5",
}: {
  count?: number;
  className?: string;
}) {
  return (
    <div className={className} aria-busy="true" aria-label="Loading products">
      {Array.from({ length: count }).map((_, i) => (
        <ProductCardSkeleton key={i} />
      ))}
    </div>
  );
}

/** Bag page placeholder while cart hydrates from the API. */
export function BagLinesSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div
      className="mx-auto max-w-6xl animate-panel-in"
      aria-busy="true"
      aria-label="Loading bag"
    >
      <div className="border-b border-cream-dark pb-4">
        <Skeleton className="h-9 w-40 rounded-none" />
        <Skeleton className="mt-2 h-4 w-24 rounded-none" />
      </div>
      <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1fr)_320px] xl:grid-cols-[minmax(0,1fr)_340px]">
        <ul className="divide-y divide-cream-dark border-y border-cream-dark">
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
        <div className="space-y-3 border border-cream-dark bg-white/70 p-5">
          <Skeleton className="h-5 w-32 rounded-none" />
          <Skeleton className="h-3 w-full rounded-none" />
          <Skeleton className="h-3 w-[80%] rounded-none" />
          <Skeleton className="mt-4 h-11 w-full rounded-none" />
        </div>
      </div>
    </div>
  );
}

export function HeroTextSkeleton() {
  return (
    <div className="max-w-xl space-y-4" aria-busy="true">
      <Skeleton tone="dark" className="h-3 w-40" />
      <Skeleton tone="dark" className="h-10 w-[80%] max-w-md md:h-14" />
      <Skeleton tone="dark" className="h-10 w-[70%] max-w-sm md:h-12" />
      <Skeleton tone="dark" className="mt-1 h-4 w-full max-w-md" />
      <div className="flex gap-3 pt-2">
        <Skeleton tone="dark" className="h-11 w-40" />
        <Skeleton tone="dark" className="h-11 w-28" />
      </div>
    </div>
  );
}

/** Full hero frame while CMS banners load — no mock copy/images. */
export function HeroCarouselSkeleton() {
  return (
    <section className="relative w-full" aria-busy="true" aria-label="Loading featured">
      <div className="relative isolate w-full overflow-hidden aspect-[4/3] max-h-[min(47vh,420px)] sm:aspect-[16/10] sm:max-h-[min(50vh,460px)] md:aspect-[21/9] md:max-h-[min(52vh,500px)]">
        <Skeleton tone="dark" className="absolute inset-0 rounded-none" />
        <div className="pointer-events-none absolute inset-0 z-[1] bg-gradient-to-r from-ink/40 via-ink/15 to-transparent" />
        <div className="absolute inset-0 z-[2] flex items-center">
          <div className="container-site py-5 sm:py-6 md:py-8">
            <HeroTextSkeleton />
          </div>
        </div>
      </div>
      <div className="border-t border-ink/10 bg-cream">
        <ul className="mx-auto grid max-w-[1400px] grid-cols-1 divide-x divide-ink/10 md:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <li key={i} className="flex items-center gap-3 px-5 py-4 md:justify-center md:px-6">
              <Skeleton className="h-8 w-8 shrink-0 rounded-full" />
              <div className="min-w-0 flex-1 space-y-1.5 md:flex-none">
                <Skeleton className="h-3.5 w-24" />
                <Skeleton className="h-3 w-32" />
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export function ProductDetailSkeleton() {
  return (
    <main className="container-site py-6 md:py-8" aria-busy="true">
      <div className="mx-auto max-w-6xl">
        <div className="flex flex-col gap-7 sm:flex-row sm:gap-8">
          <div className="flex w-full max-w-[400px] gap-3 sm:w-[380px] lg:w-[420px]">
            <div className="hidden w-16 shrink-0 flex-col gap-2 sm:flex">
              <Skeleton className="aspect-square w-full rounded-none" />
              <Skeleton className="aspect-square w-full rounded-none" />
            </div>
            <Skeleton className="aspect-[4/5] w-full rounded-none" />
          </div>
          <div className="max-w-lg flex-1 space-y-3.5">
            <Skeleton className="h-3 w-16" />
            <Skeleton className="h-9 w-[80%]" />
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-8 w-28" />
            <div className="flex gap-2 pt-2">
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} className="h-10 w-11 rounded-none" />
              ))}
            </div>
            <div className="flex gap-2.5 pt-1">
              <Skeleton className="h-11 w-36 rounded-none" />
              <Skeleton className="h-11 w-28 rounded-none" />
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}

export function OrderRowSkeleton() {
  return (
    <div className="border border-line bg-white">
      <div className="flex gap-3 p-4 sm:gap-4 sm:p-5">
        <div className="flex shrink-0 -space-x-2">
          <Skeleton tone="surface" className="h-16 w-12 rounded-none sm:h-[4.5rem] sm:w-14" />
          <Skeleton tone="surface" className="h-16 w-12 rounded-none sm:h-[4.5rem] sm:w-14" />
        </div>
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1.5">
              <Skeleton tone="surface" className="h-4 w-28" />
              <Skeleton tone="surface" className="h-3 w-24" />
            </div>
            <Skeleton tone="surface" className="h-6 w-16 shrink-0" />
          </div>
          <Skeleton tone="surface" className="h-4 w-full max-w-sm" />
          <div className="flex items-center justify-between pt-1">
            <Skeleton tone="surface" className="h-6 w-20" />
            <Skeleton tone="surface" className="h-3 w-24" />
          </div>
        </div>
      </div>
    </div>
  );
}

export function OrdersListSkeleton({ count = 3 }: { count?: number }) {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading orders">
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
    <header className="mb-8 border-b border-line pb-6">
      <Skeleton tone="cream" className="h-3 w-20" />
      <Skeleton tone="cream" className="mt-2 h-9 w-44 md:h-10" />
    </header>
  );
}

export function AccountSidebarSkeleton() {
  return (
    <aside
      className="mb-6 h-fit border border-line bg-white lg:mb-0 lg:sticky lg:top-36"
      aria-busy="true"
      aria-label="Loading account menu"
    >
      <div className="border-b border-line px-4 py-4 sm:px-5 sm:py-5">
        <Skeleton tone="surface" className="h-6 w-40 sm:h-7 sm:w-44" />
        <Skeleton tone="surface" className="mt-2 h-3 w-[90%] max-w-[14rem]" />
      </div>
      {/* Mobile: 4 icon tabs — matches AccountSidebar */}
      <div className="grid grid-cols-4 border-b border-line lg:hidden">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="flex flex-col items-center gap-1.5 px-1 py-2.5"
          >
            <Skeleton tone="surface" className="h-5 w-5 rounded-none" />
            <Skeleton tone="surface" className="h-2 w-10 rounded-none" />
          </div>
        ))}
      </div>
      {/* Desktop: icon + label rows */}
      <div className="hidden space-y-0.5 p-2 lg:block">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="flex items-center gap-2.5 px-4 py-3">
            <Skeleton tone="surface" className="h-4 w-4 shrink-0 rounded-none" />
            <Skeleton
              tone="surface"
              className={`h-3.5 rounded-none ${
                i === 2 ? "w-28" : i === 1 ? "w-20" : "w-16"
              }`}
            />
          </div>
        ))}
      </div>
    </aside>
  );
}

function FieldSkeleton({
  labelWidth = "w-16",
  tone = "surface",
}: {
  labelWidth?: string;
  tone?: SkeletonTone;
}) {
  return (
    <div>
      <Skeleton tone={tone} className={`h-3 ${labelWidth}`} />
      <Skeleton tone={tone} className="mt-1.5 h-11 w-full rounded-none" />
    </div>
  );
}

export function AccountProfileSkeleton() {
  return (
    <section
      className="max-w-lg space-y-4 border border-line bg-white p-5 md:p-6"
      aria-busy="true"
      aria-label="Loading profile"
    >
      <FieldSkeleton labelWidth="w-12" tone="surface" />
      <FieldSkeleton labelWidth="w-14" tone="surface" />
      <FieldSkeleton labelWidth="w-14" tone="surface" />
      <Skeleton tone="surface" className="h-3 w-full max-w-md" />
      <Skeleton tone="surface" className="h-11 w-28 rounded-none" />
    </section>
  );
}

export function AccountAddressesSkeleton() {
  return (
    <section
      className="grid gap-8 lg:grid-cols-2"
      aria-busy="true"
      aria-label="Loading addresses"
    >
      <div className="space-y-4">
        {Array.from({ length: 2 }).map((_, i) => (
          <div key={i} className="border border-line bg-white p-5">
            <Skeleton tone="surface" className="h-5 w-32" />
            <Skeleton tone="surface" className="mt-3 h-3 w-full" />
            <Skeleton tone="surface" className="mt-1.5 h-3 w-[85%]" />
            <Skeleton tone="surface" className="mt-1.5 h-3 w-24" />
            <div className="mt-4 flex gap-4">
              <Skeleton tone="surface" className="h-3 w-10" />
              <Skeleton tone="surface" className="h-3 w-14" />
            </div>
          </div>
        ))}
      </div>
      <div className="h-fit space-y-3 border border-line bg-white p-5">
        <Skeleton tone="surface" className="h-7 w-36" />
        <FieldSkeleton labelWidth="w-20" tone="surface" />
        <FieldSkeleton labelWidth="w-16" tone="surface" />
        <FieldSkeleton labelWidth="w-24" tone="surface" />
        <Skeleton tone="surface" className="h-11 w-full rounded-none" />
      </div>
    </section>
  );
}

export function AccountPageSkeleton({
  tab = "orders",
}: {
  tab?: "orders" | "profile" | "addresses" | "support";
}) {
  return (
    <div aria-busy="true">
      <AccountHeaderSkeleton />
      {tab === "orders" ? <OrdersListSkeleton /> : null}
      {tab === "profile" ? <AccountProfileSkeleton /> : null}
      {tab === "addresses" ? <AccountAddressesSkeleton /> : null}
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
      <Skeleton tone="cream" className="h-3 w-28" />
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-6">
        <div className="space-y-2">
          <Skeleton tone="cream" className="h-3 w-16" />
          <Skeleton tone="cream" className="h-7 w-56 sm:h-8 sm:w-64" />
          <Skeleton tone="cream" className="h-3 w-40" />
        </div>
        <Skeleton tone="cream" className="h-8 w-16" />
      </header>

      {/* Invoice strip */}
      <section className="border border-line bg-white px-4 py-4 sm:px-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-2">
            <Skeleton tone="surface" className="h-5 w-28" />
            <Skeleton tone="surface" className="h-3 w-48 max-w-full" />
          </div>
          <Skeleton tone="surface" className="h-10 w-36 rounded-none" />
        </div>
      </section>

      {/* Current status — no order-level pipeline (packs own progress) */}
      <section className="border border-line bg-white px-4 py-4 sm:px-5 sm:py-5">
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

      {/* Delivery packs */}
      <section className="border border-line bg-white px-4 py-4 sm:px-5">
        <Skeleton tone="surface" className="h-6 w-52" />
        <Skeleton tone="surface" className="mt-2 h-3 w-full max-w-lg" />
        <div className="mt-4 space-y-3">
          {Array.from({ length: 2 }).map((_, i) => (
            <div
              key={i}
              className="border border-cream-dark bg-cream/30 px-3 py-3"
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
        <div className="border-b border-cream-dark px-4 py-3.5 sm:px-5 sm:py-4">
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
      className="mt-8 animate-panel-in space-y-6"
      aria-busy="true"
      aria-label="Loading order confirmation"
    >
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
              <Skeleton tone="cream" className="h-3 w-24 rounded-none" />
            </div>
            <Skeleton tone="soft" className="h-4 w-14 shrink-0 rounded-none" />
          </li>
        ))}
      </ul>

      {/* Price details (before packs — matches live confirmation layout) */}
      <section className="border border-line bg-white px-4 py-4 sm:px-5">
        <Skeleton tone="cream" className="h-3 w-24 rounded-none" />
        <div className="mt-3 space-y-2.5">
          <div className="flex justify-between">
            <Skeleton tone="cream" className="h-4 w-20 rounded-none" />
            <Skeleton tone="soft" className="h-4 w-16 rounded-none" />
          </div>
          <div className="flex justify-between">
            <Skeleton tone="cream" className="h-4 w-28 rounded-none" />
            <Skeleton tone="soft" className="h-4 w-12 rounded-none" />
          </div>
          <div className="flex justify-between">
            <Skeleton tone="cream" className="h-4 w-16 rounded-none" />
            <Skeleton tone="soft" className="h-4 w-14 rounded-none" />
          </div>
          <div className="flex justify-between">
            <Skeleton tone="cream" className="h-4 w-24 rounded-none" />
            <Skeleton tone="soft" className="h-4 w-10 rounded-none" />
          </div>
          <div className="flex justify-between border-t border-cream-dark pt-3">
            <Skeleton tone="soft" className="h-6 w-28 rounded-none" />
            <Skeleton tone="soft" className="h-6 w-20 rounded-none" />
          </div>
        </div>
      </section>

      {/* Packs */}
      <section className="border border-line bg-white px-4 py-4 sm:px-5">
        <Skeleton tone="soft" className="h-6 w-52 rounded-none" />
        <Skeleton tone="cream" className="mt-2 h-3 w-64 max-w-full rounded-none" />
        <div className="mt-4 space-y-3">
          {Array.from({ length: 2 }).map((_, i) => (
            <div
              key={i}
              className="border border-cream-dark bg-cream/40 px-3 py-3"
            >
              <div className="flex justify-between gap-2">
                <Skeleton tone="soft" className="h-3 w-16 rounded-none" />
                <Skeleton tone="cream" className="h-3 w-36 rounded-none" />
              </div>
              <div className="mt-2 flex items-center gap-2">
                <Skeleton
                  tone="soft"
                  className="h-8 w-6 shrink-0 rounded-none"
                />
                <Skeleton tone="cream" className="h-3 w-[70%] rounded-none" />
              </div>
              <Skeleton tone="cream" className="mt-2 h-3 w-24 rounded-none" />
            </div>
          ))}
        </div>
      </section>

      {/* Address */}
      <section className="border border-line bg-white px-4 py-4 sm:px-5">
        <Skeleton tone="soft" className="h-6 w-40 rounded-none" />
        <div className="mt-3 space-y-2">
          <Skeleton tone="cream" className="h-3 w-36 rounded-none" />
          <Skeleton tone="cream" className="h-3 w-56 rounded-none" />
          <Skeleton tone="cream" className="h-3 w-44 rounded-none" />
        </div>
      </section>

      {/* What happens next */}
      <section className="border border-line bg-white px-4 py-4 sm:px-5">
        <Skeleton tone="soft" className="h-6 w-44 rounded-none" />
        <Skeleton tone="cream" className="mt-2 h-3 w-60 max-w-full rounded-none" />
        <div className="mt-4 space-y-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="flex gap-3">
              <Skeleton
                tone="soft"
                className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full"
              />
              <div className="flex-1 space-y-1.5">
                <Skeleton tone="soft" className="h-4 w-44 rounded-none" />
                <Skeleton tone="cream" className="h-3 w-52 rounded-none" />
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

/** Full confirmation page placeholder (stepper + hero + details). */
export function OrderConfirmationPageSkeleton() {
  return (
    <main>
      <div className="container-site animate-panel-in py-6 md:py-10">
        <div
          className="mx-auto max-w-lg"
          aria-busy="true"
          aria-label="Loading order confirmation"
        >
          <div className="mx-auto mb-8 flex max-w-xl items-center justify-center gap-2 md:mb-10 md:gap-4">
            <Skeleton tone="soft" className="h-7 w-7 rounded-full" />
            <Skeleton tone="cream" className="hidden h-3 w-10 sm:block" />
            <Skeleton tone="cream" className="h-px w-6 md:w-10" />
            <Skeleton tone="soft" className="h-7 w-7 rounded-full" />
            <Skeleton tone="cream" className="hidden h-3 w-14 sm:block" />
            <Skeleton tone="cream" className="h-px w-6 md:w-10" />
            <Skeleton tone="soft" className="h-7 w-7 rounded-full" />
            <Skeleton tone="cream" className="hidden h-3 w-10 sm:block" />
          </div>

          <div className="border border-line bg-white px-6 py-10 text-center md:px-10">
            <Skeleton
              tone="soft"
              className="mx-auto h-20 w-20 rounded-full"
            />
            <Skeleton
              tone="cream"
              className="mx-auto mt-6 h-3 w-28 rounded-none"
            />
            <Skeleton
              tone="soft"
              className="mx-auto mt-3 h-9 w-56 max-w-full rounded-none"
            />
            <Skeleton
              tone="cream"
              className="mx-auto mt-3 h-3 w-64 max-w-full rounded-none"
            />
            <Skeleton
              tone="soft"
              className="mx-auto mt-4 h-4 w-36 rounded-none"
            />
          </div>

          <OrderConfirmationSkeleton />

          <div className="mt-8 flex flex-col items-stretch gap-3 sm:flex-row sm:justify-center">
            <Skeleton
              tone="soft"
              className="h-11 w-full rounded-none sm:w-44"
            />
            <Skeleton
              tone="cream"
              className="h-11 w-full rounded-none sm:w-36"
            />
          </div>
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
            className="grid overflow-hidden border border-line bg-cream md:grid-cols-2"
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
    <section className="border-y border-line bg-cream-muted/40" aria-busy="true" aria-hidden>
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
        <div className="flex flex-col justify-center bg-cream px-6 py-14 sm:px-10 lg:px-16">
          <Skeleton tone="cream" className="h-2.5 w-16" />
          <Skeleton tone="cream" className="mt-3 h-9 w-64 max-w-full" />
          <div className="mt-5 max-w-md space-y-2">
            <Skeleton tone="cream" className="h-3.5 w-full" />
            <Skeleton tone="cream" className="h-3.5 w-[90%]" />
          </div>
          <Skeleton tone="cream" className="mt-8 h-11 w-36 rounded-none" />
        </div>
      </div>
    </section>
  );
}

/** Full collection/originals/selects hero — title + subtitle + image together. */
export function CollectionHeroSkeleton() {
  return (
    <section
      className="relative min-h-[280px] w-full overflow-hidden bg-ink sm:min-h-[320px] md:min-h-[380px]"
      aria-busy="true"
      aria-label="Loading"
    >
      <Skeleton tone="dark" className="absolute inset-0 rounded-none" />
      <div className="container-site relative flex h-full min-h-[inherit] flex-col justify-end pb-10 pt-24 md:pb-12 md:pt-28">
        <Skeleton tone="dark" className="h-2.5 w-24" />
        <Skeleton tone="dark" className="mt-3 h-10 w-72 max-w-[90%] md:h-12 md:w-96" />
        <div className="mt-4 max-w-xl space-y-2">
          <Skeleton tone="dark" className="h-3.5 w-full max-w-md" />
          <Skeleton tone="dark" className="h-3.5 w-[85%] max-w-sm" />
        </div>
      </div>
    </section>
  );
}

export function JournalPageSkeleton() {
  return (
    <main className="page-enter" aria-busy="true" aria-label="Loading journal">
      <section className="container-site border-b border-line py-14 md:py-20">
        <Skeleton className="h-2.5 w-16" />
        <Skeleton className="mt-3 h-10 w-80 max-w-full md:h-12" />
        <div className="mt-4 max-w-2xl space-y-2">
          <Skeleton className="h-3.5 w-full" />
          <Skeleton className="h-3.5 w-[92%]" />
          <Skeleton className="h-3.5 w-[70%]" />
        </div>
      </section>
      <section className="container-site py-12 md:py-16">
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <article key={i}>
              <Skeleton className="mb-4 aspect-[3/4] w-full rounded-none" />
              <Skeleton className="h-6 w-[70%]" />
              <Skeleton className="mt-2 h-3.5 w-full" />
            </article>
          ))}
        </div>
      </section>
      <section className="surface-soft py-14">
        <div className="container-site">
          <Skeleton tone="soft" className="h-2.5 w-28" />
          <div className="mt-6 flex flex-wrap gap-2">
            {Array.from({ length: 8 }).map((_, i) => (
              <Skeleton key={i} tone="soft" className="h-8 w-24 rounded-none" />
            ))}
          </div>
        </div>
      </section>
    </main>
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

export function RelatedSectionSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div aria-busy="true" aria-label="Loading">
      <SectionHeaderSkeleton withAction />
      <ProductGridSkeleton count={count} />
    </div>
  );
}

export function ReviewsSectionSkeleton() {
  return (
    <section
      className="mt-12 border-t border-cream-dark pt-8"
      aria-busy="true"
      aria-label="Loading reviews"
    >
      <Skeleton className="h-7 w-28 md:h-8 md:w-32" />
      <div className="mt-5 space-y-6">
        <div className="flex flex-wrap items-end gap-8">
          <div className="space-y-2">
            <Skeleton className="h-12 w-20" />
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-3 w-24" />
          </div>
          <div className="w-full max-w-sm space-y-2">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-2 w-full" />
            ))}
          </div>
        </div>
        <div className="space-y-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-28 w-full rounded-none" />
          ))}
        </div>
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
        <Skeleton tone="cream" className="h-8 w-48" />
        <Skeleton tone="cream" className="mt-2 h-3.5 w-72 max-w-full" />
        <div className="mt-10 grid gap-8 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i}>
              <Skeleton tone="cream" className="mb-4 aspect-[4/3] w-full rounded-none" />
              <Skeleton tone="cream" className="h-6 w-40" />
              <Skeleton tone="cream" className="mt-2 h-3.5 w-full" />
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
      <section className="surface-soft border-b border-cream-dark/60">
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
        <Skeleton tone="cream" className="h-7 w-36" />
        <Skeleton tone="cream" className="mt-2 h-3.5 w-64" />
        <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} tone="cream" className="h-40 w-full rounded-none" />
          ))}
        </div>
      </section>
    </main>
  );
}

export function PlpChromeSkeleton() {
  return (
    <div className="mb-6 space-y-3" aria-busy="true" aria-hidden>
      <Skeleton className="h-3 w-40" />
      <Skeleton className="h-9 w-56" />
      <Skeleton className="h-3.5 w-72 max-w-full" />
    </div>
  );
}
