"use client";

export function Spinner({
  className = "",
  size = "md",
}: {
  className?: string;
  size?: "sm" | "md" | "lg";
}) {
  const sizeCls =
    size === "sm"
      ? "spinner !h-3.5 !w-3.5"
      : size === "lg"
        ? "spinner spinner-lg"
        : "spinner";
  return (
    <span
      className={`${sizeCls} inline-block ${className}`}
      role="status"
      aria-label="Loading"
    />
  );
}

/** Minimal circle spinner + optional label — settings tabs and panels. */
export function CircleLoader({
  label,
  size = "md",
}: {
  label?: string;
  size?: "sm" | "md";
}) {
  return (
    <div
      className="flex flex-col items-center gap-2.5"
      role="status"
      aria-live="polite"
      aria-label={label || "Loading"}
    >
      <Spinner size={size === "sm" ? "sm" : "md"} />
      {label ? <p className="text-xs font-medium text-muted">{label}</p> : null}
    </div>
  );
}

/** Compact brand loader for overlays / page centers */
export function BrandLoader({
  label = "Loading",
  compact = false,
}: {
  label?: string;
  compact?: boolean;
}) {
  return (
    <div
      className={`loader-panel flex flex-col items-center ${compact ? "gap-3.5 px-6 py-5" : "gap-4 px-8 py-7"}`}
      role="status"
      aria-live="polite"
      aria-label={label}
    >
      <div
        className={`relative ${compact ? "h-[4.75rem] w-[4.75rem]" : "h-24 w-24"}`}
      >
        <span className="brand-loader-ring absolute inset-0" />
        <span className="brand-loader-ring brand-loader-ring-delay absolute inset-0" />
        <div className="absolute inset-[18%] flex items-center justify-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/brand/favicon-512-console-clear.png"
            alt=""
            width={64}
            height={64}
            decoding="sync"
            fetchPriority="high"
            className="brand-loader-mark h-auto w-full object-contain"
          />
        </div>
      </div>

      <div className="flex flex-col items-center gap-2.5">
        <div className="brand-loader-track" aria-hidden>
          <span className="brand-loader-fill" />
        </div>
        <p className="text-xs font-medium text-muted">{label}</p>
      </div>
    </div>
  );
}

export function PageLoader({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="flex min-h-[40vh] flex-col items-center justify-center animate-fade-up">
      <BrandLoader label={label} compact />
    </div>
  );
}

/** Centered CircleLoader — orders/settings sections without skeleton layout shift. */
export function SectionLoader({
  label = "Loading…",
  minHeightClass = "min-h-[420px]",
}: {
  label?: string;
  minHeightClass?: string;
}) {
  return (
    <div
      className={`flex ${minHeightClass} flex-col items-center justify-center animate-fade-up`}
      role="status"
      aria-live="polite"
      aria-label={label}
    >
      <CircleLoader label={label} />
    </div>
  );
}

/** Table-shaped skeleton for list pages — mirrors console-table */
export function TableSkeleton({
  rows = 8,
  cols = 5,
}: {
  rows?: number;
  cols?: number;
}) {
  return (
    <div className="animate-fade-up p-0" role="status" aria-label="Loading">
      <div className="table-skel-head flex gap-3 px-3.5 py-2.5">
        {Array.from({ length: cols }).map((_, c) => (
          <div
            key={c}
            className="skeleton h-2.5"
            style={{ width: c === 0 ? 36 : `${12 + (c % 3) * 8}%` }}
          />
        ))}
      </div>
      <div className="divide-y divide-line">
        {Array.from({ length: rows }).map((_, r) => (
          <div
            key={r}
            className="flex items-center gap-3 px-3.5 py-3"
            style={{ animationDelay: `${r * 40}ms` }}
          >
            <div className="skeleton h-11 w-9 shrink-0" />
            <div className="min-w-0 flex-1 space-y-2">
              <div className="skeleton h-3 w-[38%]" />
              <div className="skeleton h-2.5 w-[22%]" />
            </div>
            <div className="hidden flex-1 space-y-2 sm:block">
              <div className="skeleton h-3 w-[45%]" />
              <div className="skeleton h-2.5 w-[30%]" />
            </div>
            <div className="skeleton h-5 w-20 shrink-0 rounded-md" />
            <div className="skeleton h-3 w-14 shrink-0" />
            <div className="skeleton h-3 w-24 shrink-0" />
          </div>
        ))}
      </div>
    </div>
  );
}

/** Form / settings field skeleton */
export function FormSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div
      className="animate-fade-up space-y-4 p-1"
      role="status"
      aria-label="Loading"
    >
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="space-y-2">
          <div className="skeleton h-2.5 w-28" />
          <div
            className="skeleton w-full rounded-[8px]"
            style={{ height: i % 3 === 1 ? "5.5rem" : "2.25rem" }}
          />
        </div>
      ))}
    </div>
  );
}

/** Media library grid skeleton */
export function MediaGridSkeleton({ count = 12 }: { count?: number }) {
  return (
    <div
      className="animate-fade-up grid grid-cols-2 gap-3 p-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6"
      role="status"
      aria-label="Loading"
    >
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="media-skel-card overflow-hidden rounded-[8px] shadow-sm"
        >
          <div className="skeleton aspect-[3/4] w-full !rounded-none" />
          <div className="space-y-1.5 p-2">
            <div className="skeleton h-2 w-[70%]" />
            <div className="skeleton h-2 w-[40%]" />
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * Dashboard body skeleton — matches Home panels under the live page header
 * (header / date picker stay mounted outside).
 */
export function DashboardSkeleton() {
  return (
    <div className="animate-fade-up space-y-4" role="status" aria-label="Loading">
      {/* Ops strip */}
      <div className="rounded-[10px] border border-line bg-surface-solid p-4 lg:p-5">
        <div className="flex flex-wrap items-end gap-x-8 gap-y-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="min-w-[5.5rem] p-1">
              <div className="skeleton h-2.5 w-14" />
              <div className="skeleton mt-1.5 h-7 w-12" />
              <div className="skeleton mt-1.5 h-2 w-24" />
            </div>
          ))}
          <div className="min-w-[12rem] flex-1 border-l border-line/70 pl-6">
            <div className="skeleton h-2.5 w-20" />
            <div className="skeleton mt-2 h-3 w-44" />
            <div className="skeleton mt-1.5 h-3 w-36" />
            <div className="skeleton mt-1.5 h-3 w-28" />
          </div>
        </div>
      </div>

      {/* KPI grid */}
      <div className="rounded-[10px] border border-line bg-surface-solid overflow-hidden !p-0">
        <div className="grid grid-cols-2 md:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className={`py-5 ${
                i % 2 === 0 ? "pr-4 pl-4 lg:pl-5" : "px-4 lg:px-5"
              } md:px-6 ${i < 3 ? "md:border-r md:border-line/60" : ""} ${
                i < 2 ? "border-b border-line/60 md:border-b-0" : ""
              }`}
            >
              <div className="skeleton h-2.5 w-16" />
              <div className="mt-2 flex items-end justify-between gap-2">
                <div className="skeleton h-7 w-24" />
                <div className="skeleton h-6 w-14" />
              </div>
              <div className="skeleton mt-2 h-2.5 w-12" />
            </div>
          ))}
        </div>
      </div>

      {/* Insights strip */}
      <div className="rounded-[10px] border border-line bg-surface-solid !py-3 px-4 lg:px-5">
        <div className="space-y-2">
          <div className="skeleton h-2.5 w-[88%]" />
          <div className="skeleton h-2.5 w-[72%]" />
          <div className="skeleton h-2.5 w-[64%]" />
        </div>
      </div>

      {/* Revenue vs expense */}
      <div className="rounded-[10px] border border-line bg-surface-solid p-4 lg:p-5">
        <div className="skeleton h-3 w-36" />
        <div className="mt-2 flex gap-4">
          <div className="skeleton h-2.5 w-16" />
          <div className="skeleton h-2.5 w-16" />
        </div>
        <div className="skeleton mt-3 h-64 w-full rounded-[8px]" />
      </div>

      {/* Revenue growth */}
      <div className="rounded-[10px] border border-line bg-surface-solid p-4 lg:p-5">
        <div className="skeleton h-3 w-32" />
        <div className="mt-2 flex gap-4">
          <div className="skeleton h-2.5 w-24" />
          <div className="skeleton h-2.5 w-20" />
        </div>
        <div className="skeleton mt-3 h-56 w-full rounded-[8px]" />
      </div>

      {/* Orders / customers */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-[10px] border border-line bg-surface-solid p-4 lg:p-5">
          <div className="skeleton h-3 w-24" />
          <div className="skeleton mt-3 h-44 w-full rounded-[8px]" />
        </div>
        <div className="rounded-[10px] border border-line bg-surface-solid p-4 lg:p-5">
          <div className="skeleton h-3 w-28" />
          <div className="skeleton mt-3 h-44 w-full rounded-[8px]" />
        </div>
      </div>

      {/* Mix donuts */}
      <div className="rounded-[10px] border border-line bg-surface-solid p-4 lg:p-5">
        <div className="grid gap-8 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="flex items-center gap-4">
              <div className="skeleton h-[7.5rem] w-[7.5rem] shrink-0 !rounded-full" />
              <div className="min-w-0 flex-1 space-y-2">
                <div className="skeleton h-2.5 w-20" />
                <div className="skeleton h-2 w-full" />
                <div className="skeleton h-2 w-[80%]" />
                <div className="skeleton h-2 w-[60%]" />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Rankings */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-[10px] border border-line bg-surface-solid p-4 lg:p-5">
          <div className="mb-3 flex justify-between">
            <div className="skeleton h-3 w-24" />
            <div className="skeleton h-3 w-14" />
          </div>
          <div className="space-y-3">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="flex items-center gap-3">
                <div className="skeleton h-11 w-9 shrink-0" />
                <div className="skeleton h-3 flex-1" />
                <div className="skeleton h-3 w-12" />
              </div>
            ))}
          </div>
        </div>
        <div className="rounded-[10px] border border-line bg-surface-solid p-4 lg:p-5">
          <div className="mb-3 flex justify-between">
            <div className="skeleton h-3 w-28" />
            <div className="skeleton h-3 w-14" />
          </div>
          <div className="space-y-3">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="flex items-center gap-3">
                <div className="skeleton h-11 w-9 shrink-0" />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="skeleton h-3 w-[50%]" />
                  <div className="skeleton h-2 w-[30%]" />
                </div>
                <div className="skeleton h-5 w-16 rounded-full" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function SkeletonRows({
  rows = 8,
  cols = 5,
}: {
  rows?: number;
  cols?: number;
}) {
  return <TableSkeleton rows={rows} cols={cols} />;
}

/** Order detail body — header, badges, packs / lines, side panels */
export function OrderDetailSkeleton() {
  return (
    <div
      className="animate-fade-up space-y-4"
      role="status"
      aria-label="Loading order"
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-2">
          <div className="skeleton h-2.5 w-20" />
          <div className="skeleton h-8 w-48" />
          <div className="skeleton h-3 w-56" />
        </div>
        <div className="flex items-center gap-2">
          <div className="skeleton h-9 w-36 rounded-[8px]" />
          <div className="skeleton h-8 w-24" />
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="skeleton h-6 w-16 rounded-full" />
        ))}
      </div>

      <div className="rounded-[10px] border border-line bg-surface-solid space-y-3 p-4">
        <div className="skeleton h-3.5 w-24" />
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="flex gap-3">
            <div className="skeleton mt-1.5 h-2 w-2 shrink-0 !rounded-full" />
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex justify-between gap-2">
                <div className="skeleton h-3.5 w-28" />
                <div className="skeleton h-3 w-24" />
              </div>
              <div className="skeleton h-3 w-[70%]" />
            </div>
          </div>
        ))}
      </div>

      <div className="console-split">
        <div className="space-y-4">
          <div className="rounded-[10px] border border-line bg-surface-solid space-y-3 p-4">
            <div className="skeleton h-4 w-40" />
            <div className="skeleton h-3 w-full max-w-md" />
            {Array.from({ length: 2 }).map((_, i) => (
              <div
                key={i}
                className="space-y-2 rounded-[8px] border border-line/70 p-3"
              >
                <div className="flex justify-between gap-2">
                  <div className="skeleton h-3 w-20" />
                  <div className="skeleton h-3 w-32" />
                </div>
                <div className="flex items-center gap-2">
                  <div className="skeleton h-11 w-9 shrink-0 rounded-md" />
                  <div className="skeleton h-3 w-[65%]" />
                </div>
                <div className="flex items-center gap-2">
                  <div className="skeleton h-11 w-9 shrink-0 rounded-md" />
                  <div className="skeleton h-3 w-[50%]" />
                </div>
              </div>
            ))}
          </div>

          <div className="rounded-[10px] border border-line bg-surface-solid space-y-3 p-4">
            <div className="skeleton h-4 w-28" />
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="flex items-center gap-3">
                <div className="skeleton h-14 w-11 shrink-0 rounded-md" />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="skeleton h-3.5 w-[70%]" />
                  <div className="skeleton h-3 w-28" />
                </div>
                <div className="skeleton h-3.5 w-14" />
              </div>
            ))}
            <div className="space-y-2 border-t border-line pt-3">
              <div className="skeleton h-2.5 w-24" />
              <div className="flex justify-between">
                <div className="skeleton h-3 w-20" />
                <div className="skeleton h-3 w-16" />
              </div>
              <div className="flex justify-between">
                <div className="skeleton h-3 w-28" />
                <div className="skeleton h-3 w-14" />
              </div>
              <div className="flex justify-between">
                <div className="skeleton h-3 w-16" />
                <div className="skeleton h-3 w-12" />
              </div>
              <div className="flex justify-between border-t border-line pt-2">
                <div className="skeleton h-4 w-24" />
                <div className="skeleton h-4 w-20" />
              </div>
            </div>
          </div>
        </div>

        <div className="space-y-4">
          <div className="rounded-[10px] border border-line bg-surface-solid space-y-2 p-4">
            <div className="skeleton h-4 w-28" />
            <div className="skeleton h-3 w-[90%]" />
            <div className="skeleton h-3 w-[75%]" />
            <div className="skeleton h-3 w-32" />
          </div>
          <div className="rounded-[10px] border border-line bg-surface-solid space-y-2 p-4">
            <div className="skeleton h-4 w-24" />
            <div className="skeleton h-3 w-36" />
            <div className="skeleton h-3 w-28" />
            <div className="skeleton h-8 w-32 rounded-[8px]" />
          </div>
        </div>
      </div>
    </div>
  );
}

/** Thin indeterminate bar + dim overlay while filters refresh */
export function ListRefreshOverlay({
  active,
  label = "Updating…",
}: {
  active: boolean;
  label?: string;
}) {
  if (!active) return null;
  return (
    <div className="list-refresh" aria-live="polite" aria-busy="true">
      <div className="list-refresh-bar" />
      <div className="list-refresh-chip">
        <Spinner size="sm" />
        <span>{label}</span>
      </div>
    </div>
  );
}
