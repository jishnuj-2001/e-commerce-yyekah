"use client";

import { Skeleton } from "@/components/skeletons";

/**
 * Matches live sticky header chrome while `Header` suspends on useSearchParams
 * (avoids Suspense fallback={null} hydration mismatch).
 */
export default function HeaderFallback() {
  return (
    <header className="sticky top-0 z-50" aria-busy="true" aria-label="Loading header">
      {/* Announcement bar */}
      <div className="bg-ink px-4 py-1.5 sm:px-6">
        <Skeleton
          tone="dark"
          className="mx-auto h-3 w-52 max-w-full rounded-none"
        />
      </div>

      {/* Brand bar */}
      <div className="flex h-12 items-center justify-center bg-black md:h-[3.25rem]">
        <Skeleton
          tone="dark"
          className="h-8 w-28 rounded-none md:h-10 md:w-36"
        />
      </div>

      {/* Trust strip */}
      <div className="hidden border-b border-line bg-cream-muted/60 md:block">
        <ul className="mx-auto grid max-w-[1400px] grid-cols-4 divide-x divide-line">
          {[
            "w-24",
            "w-36",
            "w-20",
            "w-16",
          ].map((w, i) => (
            <li
              key={i}
              className="flex items-center justify-center gap-2 px-3 py-2"
            >
              <Skeleton tone="surface" className="h-3.5 w-3.5 rounded-none" />
              <Skeleton tone="surface" className={`h-3 ${w} rounded-none`} />
            </li>
          ))}
        </ul>
      </div>

      {/* Primary nav + search + actions — mirrors Header */}
      <div className="border-b border-line bg-cream">
        <div className="mx-auto flex h-14 w-full max-w-[1400px] items-center gap-3 px-4 sm:px-6 md:px-8 lg:px-10">
          {/* Mobile menu */}
          <Skeleton
            tone="surface"
            className="h-5 w-5 shrink-0 rounded-none lg:hidden"
          />

          {/* Desktop nav: icon + label × 5 */}
          <nav className="hidden flex-1 items-center justify-center gap-1 lg:flex xl:gap-2">
            {[
              "w-10",
              "w-16",
              "w-14",
              "w-12",
              "w-14",
            ].map((w, i) => (
              <span
                key={i}
                className="inline-flex items-center gap-1.5 px-2.5 py-2"
              >
                <Skeleton tone="surface" className="h-4 w-4 rounded-none" />
                <Skeleton tone="surface" className={`h-3 ${w} rounded-none`} />
              </span>
            ))}
          </nav>

          <div className="ml-auto flex items-center gap-0.5 md:gap-1">
            {/* Desktop search field */}
            <Skeleton
              tone="surface"
              className="mr-1 hidden h-10 w-[11rem] rounded-none md:block lg:w-[15rem] xl:w-[17rem]"
            />
            {/* Mobile search icon */}
            <Skeleton
              tone="surface"
              className="mx-2 h-5 w-5 rounded-none md:hidden"
            />
            {/* Wishlist / bag / account */}
            <Skeleton tone="surface" className="mx-2 h-5 w-5 rounded-none" />
            <Skeleton tone="surface" className="mx-2 h-5 w-5 rounded-none" />
            <span className="inline-flex items-center gap-1.5 px-2 py-2">
              <Skeleton tone="surface" className="h-5 w-5 rounded-none" />
              <Skeleton
                tone="surface"
                className="hidden h-3 w-14 rounded-none sm:block"
              />
            </span>
          </div>
        </div>
      </div>
    </header>
  );
}
