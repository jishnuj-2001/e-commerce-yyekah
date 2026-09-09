"use client";

import Image from "next/image";
import { useEffect, useMemo, useRef, useState } from "react";
import StarRating from "@/components/star-rating";
import Modal from "@/components/modal";
import { SelectField } from "@/components/select-field";
import { ReviewsSectionSkeleton, Skeleton } from "@/components/skeletons";
import {
  getProductReviews,
  type ProductReview,
  type ProductReviewsPayload,
} from "@/lib/catalog";
import { usePhoneSheetViewport } from "@/lib/phone-sheet-viewport";

const MODAL_PAGE_SIZE = 20;

type SortKey = "newest" | "highest" | "lowest" | "photos";

const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: "newest", label: "Newest" },
  { value: "highest", label: "Highest rated" },
  { value: "lowest", label: "Lowest rated" },
  { value: "photos", label: "With photos" },
];

function formatReviewDate(iso: string) {
  try {
    return new Date(iso).toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  } catch {
    return "";
  }
}

function sortReviews(list: ProductReview[], sort: SortKey): ProductReview[] {
  const next = [...list];
  if (sort === "highest") {
    next.sort(
      (a, b) =>
        b.rating - a.rating ||
        +new Date(b.createdAt) - +new Date(a.createdAt),
    );
  } else if (sort === "lowest") {
    next.sort(
      (a, b) =>
        a.rating - b.rating ||
        +new Date(b.createdAt) - +new Date(a.createdAt),
    );
  } else if (sort === "photos") {
    next.sort((a, b) => {
      const ap = a.images.length > 0 ? 1 : 0;
      const bp = b.images.length > 0 ? 1 : 0;
      if (bp !== ap) return bp - ap;
      return +new Date(b.createdAt) - +new Date(a.createdAt);
    });
  } else {
    next.sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));
  }
  return next;
}

export default function ProductReviews({
  productId,
  fallbackRating,
  fallbackCount,
  open,
  onClose,
}: {
  productId: string;
  fallbackRating: number;
  fallbackCount: number;
  open: boolean;
  onClose: () => void;
}) {
  const [data, setData] = useState<ProductReviewsPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [modalVisible, setModalVisible] = useState(MODAL_PAGE_SIZE);
  const [modalFilter, setModalFilter] = useState<number | null>(null);
  const [modalSort, setModalSort] = useState<SortKey>("newest");
  const [lightbox, setLightbox] = useState<{
    urls: string[];
    index: number;
    alt?: string;
  } | null>(null);
  const reviewsScrollRef = useRef<HTMLDivElement>(null);
  const sheet = usePhoneSheetViewport(open);

  useEffect(() => {
    if (!open) return;
    reviewsScrollRef.current?.scrollTo({ top: 0, behavior: "auto" });
  }, [open, modalFilter, modalSort]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setModalVisible(MODAL_PAGE_SIZE);
    setModalFilter(null);
    setModalSort("newest");
    void getProductReviews(productId)
      .then((payload) => {
        if (!cancelled) setData(payload);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [productId, open]);

  const rating = data?.rating ?? (loading ? 0 : fallbackRating);
  const reviewCount = data?.reviewCount ?? (loading ? 0 : fallbackCount);
  const items = data?.items ?? [];
  const distribution = data?.distribution;

  const modalFiltered = useMemo(() => {
    let list = items;
    if (modalFilter != null) {
      list = list.filter((r) => r.rating === modalFilter);
    }
    if (modalSort === "photos") {
      list = list.filter((r) => r.images.length > 0);
    }
    return sortReviews(list, modalSort === "photos" ? "newest" : modalSort);
  }, [items, modalFilter, modalSort]);

  const modalItems = modalFiltered.slice(0, modalVisible);

  useEffect(() => {
    setModalVisible(MODAL_PAGE_SIZE);
  }, [modalFilter, modalSort]);

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        variant="drawer"
        panelClassName="flex max-sm:h-[min(88dvh,100%)] max-sm:min-h-[min(88dvh,100%)] w-full flex-col overflow-hidden !p-0 sm:h-full sm:!max-w-md"
        panelStyle={sheet.panelStyle}
        rootStyle={sheet.rootStyle}
      >
        <div className="shrink-0 border-b border-ink/10 bg-paper px-5 pb-4 pt-5 sm:px-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[10px] font-medium uppercase tracking-[0.18em] text-ink/45">
                Patrons
              </p>
              <h2 className="mt-1 font-serif text-2xl text-ink sm:text-3xl">
                Reviews
              </h2>
              {loading ? (
                <Skeleton className="mt-2 h-4 w-32" />
              ) : (
                <p className="mt-1 text-sm text-muted">
                  {`${rating > 0 ? `${rating.toFixed(1)} · ` : ""}${reviewCount.toLocaleString()} ${
                    reviewCount === 1 ? "review" : "reviews"
                  }`}
                  {modalFilter ? ` · ${modalFilter}★` : ""}
                  {modalSort === "photos" ? " · with photos" : ""}
                </p>
              )}
            </div>
            <button
              type="button"
              className="shrink-0 px-1 py-1 text-[11px] uppercase tracking-[0.14em] text-muted transition hover:text-ink"
              onClick={onClose}
            >
              Close
            </button>
          </div>

          <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap gap-1.5">
              <ModalFilterChip
                label="All"
                active={modalFilter === null}
                onClick={() => setModalFilter(null)}
              />
              {[5, 4, 3, 2, 1].map((n) => {
                const count =
                  distribution?.[n as 1 | 2 | 3 | 4 | 5] ??
                  items.filter((r) => r.rating === n).length;
                if (!count) return null;
                return (
                  <ModalFilterChip
                    key={n}
                    label={`${n}★`}
                    active={modalFilter === n}
                    count={count}
                    onClick={() =>
                      setModalFilter((prev) => (prev === n ? null : n))
                    }
                  />
                );
              })}
            </div>
            <SelectField
              label="Sort"
              layout="inline"
              value={modalSort}
              onChange={(v) => setModalSort(v as SortKey)}
              options={SORT_OPTIONS}
              className="shrink-0"
              triggerClassName="!min-w-[9.5rem]"
            />
          </div>
        </div>

        <div
          ref={reviewsScrollRef}
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4 sm:px-6"
        >
          {loading ? (
            <ReviewsSectionSkeleton compact />
          ) : modalFiltered.length === 0 ? (
            <div className="skeleton-swap-in py-10 text-center">
              <p className="text-sm text-muted">
                {modalSort === "photos"
                  ? "No reviews with photos for this filter."
                  : modalFilter
                    ? `No ${modalFilter}-star reviews yet.`
                    : "No reviews yet."}
              </p>
              {modalFilter != null || modalSort === "photos" ? (
                <button
                  type="button"
                  className="mt-3 text-[11px] uppercase tracking-[0.14em] text-ink"
                  onClick={() => {
                    setModalFilter(null);
                    setModalSort("newest");
                  }}
                >
                  Reset filters
                </button>
              ) : null}
            </div>
          ) : (
            <div className="skeleton-swap-in space-y-3 pb-2">
              {modalItems.map((review) => (
                <ReviewCard
                  key={review.id}
                  review={review}
                  dense
                  onOpenPhoto={(urls, index) => setLightbox({ urls, index })}
                />
              ))}
              {modalVisible < modalFiltered.length ? (
                <button
                  type="button"
                  className="w-full border border-ink/15 py-3 text-[11px] font-medium uppercase tracking-[0.16em] text-ink transition hover:border-ink"
                  onClick={() =>
                    setModalVisible((n) => n + MODAL_PAGE_SIZE)
                  }
                >
                  Load more
                </button>
              ) : null}
            </div>
          )}
        </div>
      </Modal>

      <Modal
        open={Boolean(lightbox)}
        onClose={() => setLightbox(null)}
        variant="center"
        backdropClassName="modal-backdrop-dark"
        panelClassName="relative !max-w-none !w-full !border-0 !bg-transparent !shadow-none"
        rootClassName="!p-4"
      >
        <button
          type="button"
          className="absolute right-2 top-2 z-20 text-xs uppercase tracking-widest text-white/80 transition hover:text-white sm:right-4 sm:top-4"
          onClick={() => setLightbox(null)}
        >
          Close
        </button>
        {lightbox ? (
          <>
            <button
              type="button"
              className="absolute left-2 top-1/2 z-20 -translate-y-1/2 px-2 py-2 text-white/70 transition hover:text-white sm:left-4 sm:px-3"
              onClick={() =>
                setLightbox((prev) =>
                  prev
                    ? {
                        ...prev,
                        index:
                          (prev.index - 1 + prev.urls.length) % prev.urls.length,
                      }
                    : prev,
                )
              }
              aria-label="Previous photo"
            >
              ←
            </button>
            <div className="relative mx-auto h-[min(70vh,560px)] w-full max-w-lg animate-[modal-in_0.32s_cubic-bezier(0.22,1,0.36,1)_both]">
              <Image
                src={lightbox.urls[lightbox.index]}
                alt={lightbox.alt || "Review photo"}
                fill
                className="object-contain"
                sizes="(max-width: 768px) 100vw, 512px"
                priority
              />
              <p className="absolute bottom-0 left-0 right-0 bg-ink/50 py-2 text-center text-[11px] text-white/80">
                {lightbox.index + 1} / {lightbox.urls.length}
              </p>
            </div>
            <button
              type="button"
              className="absolute right-2 top-1/2 z-20 -translate-y-1/2 px-2 py-2 text-white/70 transition hover:text-white sm:right-4 sm:px-3"
              onClick={() =>
                setLightbox((prev) =>
                  prev
                    ? {
                        ...prev,
                        index: (prev.index + 1) % prev.urls.length,
                      }
                    : prev,
                )
              }
              aria-label="Next photo"
            >
              →
            </button>
          </>
        ) : null}
      </Modal>
    </>
  );
}

function ModalFilterChip({
  label,
  active,
  count,
  onClick,
}: {
  label: string;
  active: boolean;
  count?: number;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`inline-flex items-center gap-1 border px-2.5 py-1.5 text-[11px] transition duration-200 ${
        active
          ? "border-ink bg-ink text-white"
          : "border-ink/15 bg-transparent text-ink/60 hover:border-ink/40 hover:text-ink"
      }`}
    >
      {label}
      {count != null ? (
        <span className={`tabular-nums ${active ? "text-white/70" : "text-muted"}`}>
          {count}
        </span>
      ) : null}
    </button>
  );
}

function ReviewCard({
  review,
  onOpenPhoto,
  dense = false,
}: {
  review: ProductReview;
  onOpenPhoto: (urls: string[], index: number) => void;
  dense?: boolean;
}) {
  const urls = review.images.map((i) => i.url);
  return (
    <article
      className={`border-b border-ink/10 ${dense ? "py-5" : "py-7"}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-[13px] font-medium tracking-wide text-ink">
            {review.authorName}
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-2.5">
            <StarRating rating={review.rating} />
            {review.verified ? (
              <span className="text-[10px] uppercase tracking-[0.14em] text-ink/40">
                Verified
              </span>
            ) : null}
          </div>
        </div>
        <time
          className="text-[11px] tabular-nums text-ink/40"
          dateTime={review.createdAt}
        >
          {formatReviewDate(review.createdAt)}
        </time>
      </div>
      {review.title ? (
        <h3 className="mt-3 font-serif text-[1.05rem] leading-snug text-ink sm:text-lg">
          {review.title}
        </h3>
      ) : null}
      <p className="mt-2 max-w-2xl text-[14px] leading-relaxed text-ink/65">
        {review.body}
      </p>
      {review.images.length > 0 ? (
        <div className="mt-4 flex flex-wrap gap-2">
          {review.images.map((img, i) => (
            <button
              key={`${review.id}-img-${i}`}
              type="button"
              className="relative aspect-[3/4] h-16 overflow-hidden bg-[#f0f0f0] sm:h-[4.5rem]"
              onClick={() => onOpenPhoto(urls, i)}
              aria-label="View attached photo"
            >
              <Image
                src={img.url}
                alt={img.alt || ""}
                fill
                className="object-cover"
                sizes="72px"
              />
            </button>
          ))}
        </div>
      ) : null}
    </article>
  );
}
