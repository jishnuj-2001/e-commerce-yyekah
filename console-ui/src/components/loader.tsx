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

/** List/table loading — circular loader like the rest of the console. */
export function TableSkeleton({
  rows = 8,
  cols = 5,
}: {
  rows?: number;
  cols?: number;
}) {
  void rows;
  void cols;
  return <SectionLoader label="Loading…" />;
}

/** Form / settings field loading — circular loader like the rest of the console. */
export function FormSkeleton({ rows = 5 }: { rows?: number }) {
  void rows;
  return <SectionLoader label="Loading…" />;
}

/** Media library loading — circular loader like the rest of the console. */
export function MediaGridSkeleton({ count = 12 }: { count?: number }) {
  void count;
  return <SectionLoader label="Loading media…" />;
}

/** Home dashboard body loading. Header / date picker stay mounted outside. */
export function DashboardSkeleton() {
  return <SectionLoader label="Loading dashboard…" />;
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

/** Order detail body loading. */
export function OrderDetailSkeleton() {
  return <SectionLoader label="Loading order…" />;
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
