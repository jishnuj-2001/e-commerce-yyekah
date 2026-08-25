"use client";

import Image from "next/image";
import { useEffect, useMemo, useState } from "react";
import StarRating from "@/components/star-rating";
import Modal from "@/components/modal";
import { SelectField } from "@/components/select-field";
import { ReviewsSectionSkeleton } from "@/components/skeletons";
import {
  getProductReviews,
  type ProductReview,
  type ProductReviewsPayload,
} from "@/lib/catalog";

const PREVIEW_COUNT = 3;
const MODAL_PAGE_SIZE = 20;
const GOOD_RATING_MIN = 4;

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
}: {
  productId: string;
  fallbackRating: number;
  fallbackCount: number;
}) {
  const [data, setData] = useState<ProductReviewsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [showAllOpen, setShowAllOpen] = useState(false);
  const [modalVisible, setModalVisible] = useState(MODAL_PAGE_SIZE);
  const [modalFilter, setModalFilter] = useState<number | null>(null);
  const [modalSort, setModalSort] = useState<SortKey>("newest");
  const [lightbox, setLightbox] = useState<{
    urls: string[];
    index: number;
    alt?: string;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setShowAllOpen(false);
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
  }, [productId]);

  const rating = data?.rating ?? (loading ? 0 : fallbackRating);
  const reviewCount = data?.reviewCount ?? (loading ? 0 : fallbackCount);
  const items = data?.items ?? [];
  const distribution = data?.distribution;

  const bars = useMemo(() => {
    const total = Math.max(
      1,
      distribution
        ? Object.values(distribution).reduce((a, b) => a + b, 0)
        : reviewCount || 1,
    );
    return [5, 4, 3, 2, 1].map((n) => {
      const count = distribution?.[n as 1 | 2 | 3 | 4 | 5] ?? 0;
      return { n, count, pct: total ? Math.round((count / total) * 100) : 0 };
    });
  }, [distribution, reviewCount]);

  /** Main page: highlight strong reviews only (4–5★), newest first. */
  const previewItems = useMemo(() => {
    const good = items.filter((r) => r.rating >= GOOD_RATING_MIN);
    const source = good.length > 0 ? good : items;
    return sortReviews(source, "newest").slice(0, PREVIEW_COUNT);
  }, [items]);

  const photoStrip = useMemo(() => {
    const photos: { url: string; alt?: string | null; reviewId: string }[] = [];
    for (const r of items) {
      for (const img of r.images) {
        photos.push({ url: img.url, alt: img.alt, reviewId: r.id });
      }
    }
    return photos.slice(0, 12);
  }, [items]);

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

  function openAllReviews(opts?: { filter?: number | null; sort?: SortKey }) {
    setModalFilter(opts?.filter ?? null);
    setModalSort(opts?.sort ?? "newest");
    setModalVisible(MODAL_PAGE_SIZE);
    setShowAllOpen(true);
  }

  if (loading) {
    return <ReviewsSectionSkeleton />;
  }

  return (
    <section className="mt-12 border-t border-cream-dark pt-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 className="font-serif text-2xl md:text-3xl">Reviews</h2>
        {reviewCount > 0 ? (
          <button
            type="button"
            className="text-[11px] font-medium uppercase tracking-[0.16em] text-terracotta transition hover:text-ink"
            onClick={() => openAllReviews()}
          >
            View all →
          </button>
        ) : null}
      </div>

      <>
          <div className="mt-5 flex flex-wrap items-end gap-8">
            <div>
              <p className="font-serif text-4xl text-terracotta md:text-5xl">
                {rating.toFixed(1)}
              </p>
              <div className="mt-1.5">
                <StarRating rating={rating} />
              </div>
              <p className="mt-1.5 text-sm text-muted">
                {reviewCount.toLocaleString()}{" "}
                {reviewCount === 1 ? "review" : "reviews"}
              </p>
            </div>
            {reviewCount > 0 ? (
              <div className="w-full max-w-sm space-y-2" aria-hidden>
                {bars.map(({ n, pct, count }) => (
                  <div
                    key={n}
                    className="flex w-full items-center gap-2.5 text-sm text-muted"
                  >
                    <span className="w-3 tabular-nums">{n}</span>
                    <div className="h-1.5 flex-1 bg-cream-dark">
                      <div
                        className="h-full bg-gold transition-[width] duration-500"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="w-8 text-right text-[11px] tabular-nums">
                      {count}
                    </span>
                  </div>
                ))}
              </div>
            ) : null}
          </div>

          {photoStrip.length > 0 ? (
            <div className="mt-8">
              <div className="flex items-baseline justify-between gap-3">
                <p className="text-[10px] uppercase tracking-[0.16em] text-muted">
                  Photos from patrons
                </p>
                <button
                  type="button"
                  className="text-[10px] uppercase tracking-[0.14em] text-terracotta transition hover:text-ink"
                  onClick={() => openAllReviews({ sort: "photos" })}
                >
                  Browse photos
                </button>
              </div>
              <div className="mt-3 flex gap-2 overflow-x-auto overscroll-x-contain pb-1">
                {photoStrip.map((photo, i) => (
                  <button
                    key={`${photo.reviewId}-${i}`}
                    type="button"
                    className="relative h-20 w-16 shrink-0 overflow-hidden bg-cream-muted sm:h-24 sm:w-20"
                    onClick={() =>
                      setLightbox({
                        urls: photoStrip.map((p) => p.url),
                        index: i,
                        alt: photo.alt || undefined,
                      })
                    }
                    aria-label="Open review photo"
                  >
                    <Image
                      src={photo.url}
                      alt={photo.alt || ""}
                      fill
                      className="object-cover transition duration-300 hover:scale-[1.03]"
                      sizes="80px"
                    />
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          <div className="mt-8 space-y-4">
            {items.length === 0 ? (
              <p className="max-w-2xl text-base text-ink/75">
                Patron notes appear here as reviews are collected. Share yours
                from order history once your piece has been delivered.
              </p>
            ) : (
              <>
                {previewItems.some((r) => r.rating >= GOOD_RATING_MIN) ? (
                  <p className="text-[10px] uppercase tracking-[0.16em] text-muted">
                    From patrons
                  </p>
                ) : null}
                {previewItems.map((review) => (
                  <ReviewCard
                    key={review.id}
                    review={review}
                    onOpenPhoto={(urls, index) => setLightbox({ urls, index })}
                  />
                ))}
              </>
            )}
          </div>

          {reviewCount > PREVIEW_COUNT || items.length > PREVIEW_COUNT ? (
            <button
              type="button"
              className="mt-6 w-full border border-line bg-white py-3.5 text-[11px] font-medium uppercase tracking-[0.16em] text-ink transition hover:border-terracotta hover:text-terracotta sm:w-auto sm:px-10"
              onClick={() => openAllReviews()}
            >
              View all {reviewCount.toLocaleString()} review
              {reviewCount === 1 ? "" : "s"}
            </button>
          ) : null}
      </>

      <p className="mt-6 text-xs text-muted">
        Reviews can include photo attachments. Write a review from order history
        after delivery.
      </p>

      <Modal
        open={showAllOpen}
        onClose={() => setShowAllOpen(false)}
        variant="sheet"
        panelClassName="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden !p-0 sm:max-h-[85vh] sm:!max-w-xl"
      >
        <div className="shrink-0 border-b border-line bg-cream px-5 pb-4 pt-5 sm:px-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-serif text-2xl text-ink sm:text-3xl">
                All reviews
              </h2>
              <p className="mt-1 text-sm text-muted">
                {modalFiltered.length.toLocaleString()}{" "}
                {modalFiltered.length === 1 ? "review" : "reviews"}
                {modalFilter ? ` · ${modalFilter}★` : ""}
                {modalSort === "photos" ? " · with photos" : ""}
              </p>
            </div>
            <button
              type="button"
              className="shrink-0 px-1 py-1 text-[11px] uppercase tracking-[0.14em] text-muted transition hover:text-ink"
              onClick={() => setShowAllOpen(false)}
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

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4 sm:px-6">
          {modalFiltered.length === 0 ? (
            <div className="py-10 text-center">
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
                  className="mt-3 text-[11px] uppercase tracking-[0.14em] text-terracotta"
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
            <div className="space-y-3 pb-2">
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
                  className="w-full border border-line bg-white py-3 text-[11px] font-medium uppercase tracking-[0.16em] text-ink transition hover:border-terracotta hover:text-terracotta"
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
          className="absolute right-2 top-2 z-20 text-xs uppercase tracking-widest text-cream/80 transition hover:text-cream sm:right-4 sm:top-4"
          onClick={() => setLightbox(null)}
        >
          Close
        </button>
        {lightbox ? (
          <>
            <button
              type="button"
              className="absolute left-2 top-1/2 z-20 -translate-y-1/2 px-2 py-2 text-cream/70 transition hover:text-cream sm:left-4 sm:px-3"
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
              <p className="absolute bottom-0 left-0 right-0 bg-ink/50 py-2 text-center text-[11px] text-cream/80">
                {lightbox.index + 1} / {lightbox.urls.length}
              </p>
            </div>
            <button
              type="button"
              className="absolute right-2 top-1/2 z-20 -translate-y-1/2 px-2 py-2 text-cream/70 transition hover:text-cream sm:right-4 sm:px-3"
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
    </section>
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
          ? "border-ink bg-ink text-cream"
          : "border-line/80 bg-white text-ink/70 hover:border-ink/35 hover:text-ink"
      }`}
    >
      {label}
      {count != null ? (
        <span className={`tabular-nums ${active ? "text-cream/70" : "text-muted"}`}>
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
      className={`border-b border-line/70 bg-transparent ${
        dense ? "pb-4 pt-1" : "border border-line bg-white p-4 sm:p-5"
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-sm font-medium text-ink">{review.authorName}</p>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <StarRating rating={review.rating} />
            {review.verified ? (
              <span className="text-[10px] uppercase tracking-[0.14em] text-sage">
                Verified purchase
              </span>
            ) : null}
          </div>
        </div>
        <time className="text-[11px] text-muted" dateTime={review.createdAt}>
          {formatReviewDate(review.createdAt)}
        </time>
      </div>
      {review.title ? (
        <h3 className="mt-2.5 font-serif text-base text-ink sm:text-lg">
          {review.title}
        </h3>
      ) : null}
      <p className="mt-1.5 text-sm leading-relaxed text-ink/75">{review.body}</p>
      {review.images.length > 0 ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {review.images.map((img, i) => (
            <button
              key={`${review.id}-img-${i}`}
              type="button"
              className="relative h-16 w-14 overflow-hidden bg-cream-muted sm:h-20 sm:w-16"
              onClick={() => onOpenPhoto(urls, i)}
              aria-label="View attached photo"
            >
              <Image
                src={img.url}
                alt={img.alt || ""}
                fill
                className="object-cover"
                sizes="64px"
              />
            </button>
          ))}
        </div>
      ) : null}
    </article>
  );
}
