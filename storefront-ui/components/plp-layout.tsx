"use client";

import {
  useEffect,
  useId,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import Breadcrumbs from "@/components/breadcrumbs";
import { PlpChromeSkeleton } from "@/components/skeletons";

type PlpLayoutProps = {
  eyebrow?: string;
  title?: string;
  subtitle?: ReactNode;
  breadcrumbs?: { label: string; href?: string }[];
  filters?: ReactNode;
  /** Active filter count shown on the Filters button. */
  filterCount?: number;
  /** Live match count for the current filter selection. */
  resultTotal?: number;
  resultsLoading?: boolean;
  /** When true, page title/subtitle chrome skeleton until results ready. */
  chromeLoading?: boolean;
  count?: ReactNode;
  sort?: ReactNode;
  pagination?: ReactNode;
  children: ReactNode;
};

function formatPieces(n: number) {
  return `${n.toLocaleString("en-IN")} ${n === 1 ? "piece" : "pieces"}`;
}

function ResultsPreview({
  total,
  loading,
  onApply,
  apply = true,
}: {
  total?: number;
  loading?: boolean;
  onApply?: () => void;
  apply?: boolean;
}) {
  const label = loading
    ? "Updating…"
    : total === undefined
      ? "Show results"
      : total === 0
        ? "No pieces match"
        : `Show ${formatPieces(total)}`;

  const preview =
    loading
      ? "Checking matches…"
      : total === undefined
        ? null
        : total === 0
          ? "No pieces match these filters"
          : `${formatPieces(total)} match`;

  return (
    <div className="space-y-2">
      {preview ? (
        <p
          className={`text-center text-xs ${
            !loading && total === 0 ? "text-terracotta" : "text-muted"
          }`}
          aria-live="polite"
        >
          {preview}
        </p>
      ) : null}
      {apply && onApply ? (
        <button
          type="button"
          className="btn-primary w-full"
          onClick={onApply}
        >
          {label}
        </button>
      ) : null}
    </div>
  );
}

export default function PlpLayout({
  eyebrow,
  title,
  subtitle,
  breadcrumbs,
  filters,
  filterCount = 0,
  resultTotal,
  resultsLoading = false,
  chromeLoading = false,
  count,
  sort,
  pagination,
  children,
}: PlpLayoutProps) {
  const [sheetOpen, setSheetOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const titleId = useId();

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!sheetOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSheetOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [sheetOpen]);

  const sheet =
    mounted && sheetOpen && filters
      ? createPortal(
          <div
            className="filter-sheet-root"
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
          >
            <button
              type="button"
              className="filter-sheet-backdrop"
              aria-label="Close filters"
              onClick={() => setSheetOpen(false)}
            />
            <div className="filter-sheet-panel">
              <div className="flex shrink-0 items-center justify-between gap-3 border-b border-line px-5 py-4">
                <div className="min-w-0">
                  <h2 id={titleId} className="font-serif text-xl text-ink">
                    Filters
                    {filterCount > 0 ? (
                      <span className="ml-2 font-sans text-sm text-muted">
                        ({filterCount})
                      </span>
                    ) : null}
                  </h2>
                  <p className="mt-0.5 text-xs text-muted" aria-live="polite">
                    {resultsLoading
                      ? "Updating matches…"
                      : resultTotal === undefined
                        ? "Refine the grid"
                        : resultTotal === 0
                          ? "No pieces match"
                          : `${formatPieces(resultTotal)} match`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSheetOpen(false)}
                  className="shrink-0 text-xs uppercase tracking-wider text-muted transition hover:text-ink"
                >
                  Close
                </button>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5">
                {filters}
              </div>
              <div className="filter-sheet-footer">
                <ResultsPreview
                  total={resultTotal}
                  loading={resultsLoading}
                  onApply={() => setSheetOpen(false)}
                />
              </div>
            </div>
          </div>,
          document.body,
        )
      : null;

  return (
    <div className="container-site py-8 md:py-12">
      {breadcrumbs?.length ? <Breadcrumbs items={breadcrumbs} /> : null}

      {chromeLoading ? (
        <PlpChromeSkeleton />
      ) : title ? (
        <header className="mb-8 max-w-2xl">
          {eyebrow ? <p className="eyebrow">{eyebrow}</p> : null}
          <h1 className="mt-1 font-serif text-4xl tracking-tight text-ink md:text-5xl">
            {title}
          </h1>
          {subtitle ? (
            <div className="mt-2 font-serif text-base italic text-muted md:text-lg">
              {typeof subtitle === "string" ? <p>{subtitle}</p> : subtitle}
            </div>
          ) : null}
        </header>
      ) : null}

      <div className="flex gap-8 xl:gap-12">
        {filters ? (
          <aside className="hidden w-60 shrink-0 border-r border-line pr-6 lg:block xl:w-72">
            {/*
              No nested overflow scroll here — that stole mouse-wheel focus from
              the product grid. Accordion filters stay short; page scrolls as one.
            */}
            <div
              className={`sticky top-36 space-y-0 pb-8 transition-opacity duration-200 ${
                resultsLoading ? "opacity-70" : ""
              }`}
            >
              {filters}
            </div>
          </aside>
        ) : null}

        <div className="min-w-0 flex-1">
          {(filters || count != null || sort) && (
            <div className="mb-5 flex flex-col gap-3 border-b border-line pb-4 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
              {filters ? (
                <button
                  type="button"
                  onClick={() => setSheetOpen(true)}
                  className="inline-flex w-full items-center justify-center gap-2 border border-line bg-white px-3.5 py-2.5 text-[11px] font-medium uppercase tracking-[0.14em] text-ink transition hover:border-terracotta sm:w-auto lg:hidden"
                >
                  <FilterGlyph />
                  Filters
                  {filterCount > 0 ? (
                    <span className="flex h-5 min-w-5 items-center justify-center bg-terracotta px-1.5 text-[10px] font-medium text-white">
                      {filterCount}
                    </span>
                  ) : null}
                </button>
              ) : null}

              <div className="flex min-w-0 flex-1 items-center justify-between gap-3">
                <div className="min-w-0 flex-1 text-xs text-muted">{count}</div>
                {sort ? <div className="shrink-0">{sort}</div> : null}
              </div>
            </div>
          )}

          {children}

          {pagination ? <div className="mt-12">{pagination}</div> : null}
        </div>
      </div>

      {sheet}
    </div>
  );
}

function FilterGlyph() {
  return (
    <svg
      className="h-3.5 w-3.5"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      aria-hidden
    >
      <path d="M4 6h16M7 12h10M10 18h4" strokeLinecap="round" />
    </svg>
  );
}
