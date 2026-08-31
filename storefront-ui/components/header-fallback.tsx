"use client";

import { Skeleton } from "@/components/skeletons";

/**
 * Matches live sticky header chrome while `Header` suspends on useSearchParams.
 * Announcement strip must stay `h-8` to match AnnouncementBar (no layout shift).
 */
export default function HeaderFallback() {
  return (
    <header
      className="sticky top-0 z-[100] isolate bg-paper"
      aria-busy="true"
      aria-label="Loading header"
    >
      <div className="site-chrome-bar flex h-8 items-center justify-center bg-ink px-4 sm:px-6">
        <Skeleton
          tone="dark"
          className="h-2.5 w-52 max-w-[70%] shrink-0 rounded-none"
        />
      </div>

      <div className="site-chrome-bar relative border-b border-ink/10 bg-paper">
        <div className="relative mx-auto flex h-16 w-full max-w-[1400px] items-center px-4 sm:px-6 md:px-8 lg:px-10">
          <Skeleton
            tone="surface"
            className="h-5 w-5 shrink-0 rounded-none lg:hidden"
          />
          <div className="hidden items-center gap-8 lg:flex">
            {["w-12", "w-20", "w-10", "w-12"].map((w, i) => (
              <Skeleton
                key={i}
                tone="surface"
                className={`h-3 ${w} rounded-none`}
              />
            ))}
          </div>
          <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
            <Skeleton tone="surface" className="h-7 w-28 rounded-none" />
          </div>
          <div className="ml-auto flex items-center gap-2">
            <Skeleton
              tone="surface"
              className="hidden h-9 w-44 rounded-none md:block"
            />
            <Skeleton tone="surface" className="h-5 w-5 rounded-none" />
            <Skeleton tone="surface" className="h-5 w-5 rounded-none" />
          </div>
        </div>
      </div>
    </header>
  );
}
