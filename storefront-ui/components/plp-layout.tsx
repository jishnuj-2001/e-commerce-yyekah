"use client";

import {
  useEffect,
  useId,
  useState,
  type ReactNode,
} from "react";
import Breadcrumbs from "@/components/breadcrumbs";
import Modal from "@/components/modal";
import SectionReveal from "@/components/section-reveal";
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
  const titleId = useId();

  useEffect(() => {
    if (!sheetOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSheetOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sheetOpen]);

  return (
    <div className="container-site page-enter py-8 md:py-12">
      {breadcrumbs?.length ? <Breadcrumbs items={breadcrumbs} /> : null}

      {chromeLoading ? (
        <PlpChromeSkeleton />
      ) : title ? (
        <header className="animate-panel-in mb-6 max-w-xl md:mb-8">
          {eyebrow ? (
            <p className="text-[10px] font-medium uppercase tracking-[0.2em] text-ink/45">
              {eyebrow}
            </p>
          ) : null}
          <h1 className="mt-1 font-serif text-3xl tracking-tight text-ink md:text-4xl">
            {title}
          </h1>
          {subtitle ? (
            <div className="mt-1.5 text-sm leading-relaxed text-ink/55 md:text-[15px]">
              {typeof subtitle === "string" ? <p>{subtitle}</p> : subtitle}
            </div>
          ) : null}
        </header>
      ) : null}

      <div className="min-w-0">
        {(filters || count != null || sort) && (
          <SectionReveal className="mb-5 flex flex-col gap-3 border-b border-ink/10 pb-4 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
            {filters ? (
              <div className="flex w-full justify-center sm:w-auto sm:justify-start">
                <button
                  type="button"
                  onClick={() => setSheetOpen(true)}
                  className="cta-link inline-flex gap-2"
                >
                  <FilterGlyph />
                  Filters
                  {filterCount > 0 ? (
                    <span className="flex h-5 min-w-5 items-center justify-center border border-ink/20 bg-ink px-1.5 text-[10px] font-medium text-white">
                      {filterCount}
                    </span>
                  ) : null}
                </button>
              </div>
            ) : null}

            <div className="flex min-w-0 flex-1 items-center justify-between gap-3">
              <div className="min-w-0 flex-1 text-xs text-ink/45">{count}</div>
              {sort ? <div className="shrink-0">{sort}</div> : null}
            </div>
          </SectionReveal>
        )}

        {children}

        {pagination ? <div className="mt-12">{pagination}</div> : null}
      </div>

      {filters ? (
        <Modal
          open={sheetOpen}
          onClose={() => setSheetOpen(false)}
          variant="drawer"
          labelledBy={titleId}
          panelClassName="!max-w-md"
        >
          <div className="flex h-full min-h-0 flex-col">
            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-ink/10 px-5 py-4">
              <div className="min-w-0">
                <p className="text-[10px] font-medium uppercase tracking-[0.18em] text-ink/45">
                  Refine
                </p>
                <h2 id={titleId} className="mt-1 font-serif text-2xl text-ink">
                  Filters
                  {filterCount > 0 ? (
                    <span className="ml-2 font-sans text-sm text-ink/45">
                      ({filterCount})
                    </span>
                  ) : null}
                </h2>
                <p className="mt-0.5 text-[12px] text-ink/45" aria-live="polite">
                  {resultsLoading
                    ? "Counting matches…"
                    : resultTotal === undefined
                      ? "Pick filters, then show results"
                      : resultTotal === 0
                        ? "No pieces match"
                        : `${formatPieces(resultTotal)} match`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSheetOpen(false)}
                className="flex h-9 w-9 shrink-0 items-center justify-center text-2xl leading-none text-ink/45 transition hover:text-ink"
                aria-label="Close filters"
              >
                ×
              </button>
            </div>
            <div
              className={`min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5 transition-opacity duration-200 ${
                resultsLoading ? "opacity-70" : ""
              }`}
            >
              {filters}
            </div>
            <div className="modal-footer-primary shrink-0 border-t border-ink/10 px-5 py-4">
              <button
                type="button"
                className="btn-modal-primary"
                onClick={() => setSheetOpen(false)}
              >
                {resultsLoading
                  ? "Counting…"
                  : resultTotal === undefined
                    ? "Show results"
                    : resultTotal === 0
                      ? "No pieces match"
                      : `Show ${formatPieces(resultTotal)}`}
              </button>
            </div>
          </div>
        </Modal>
      ) : null}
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
