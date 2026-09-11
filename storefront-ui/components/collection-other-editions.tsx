"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { FadeImage } from "@/components/fade-image";
import { MagazineSectionHeader } from "@/components/magazine-section-header";
import SectionReveal from "@/components/section-reveal";
import { MagazineEditionsSkeleton } from "@/components/skeletons";
import { ROUTE_PROGRESS_BAR_ONLY_ATTR } from "@/components/loader";
import {
  collectionDisplayName,
  collectionSeasonTag,
} from "@/lib/collection-identity";
import type { PublicCollectionSibling } from "@/lib/collections-api";
import { usePlayAfterReveal } from "@/lib/play-after-reveal";

function slideClass(i: number, active: number, leaving: number | null) {
  if (i === active) return "magazine-craft-slide is-enter";
  if (leaving != null && i === leaving) return "magazine-craft-slide is-leave";
  return "magazine-craft-slide is-wait";
}

function piecesLabel(count: number) {
  return `${count.toLocaleString("en-IN")} ${count === 1 ? "piece" : "pieces"}`;
}

const RECENT_MAX = 2;

type EditionSlide = {
  slug: string;
  href: string;
  imageUrl: string;
  wideUrl: string;
  heading: string;
  body: string;
  season: string;
  pieces: number;
  viewAll?: boolean;
  covers?: string[];
};

function portraitUrl(c: PublicCollectionSibling) {
  return String(
    c.stillImageUrl ||
      c.mobileHeroImageUrl ||
      c.coverImageUrl ||
      c.heroImageUrl ||
      "",
  ).trim();
}

function landscapeUrl(c: PublicCollectionSibling) {
  return String(
    c.heroImageUrl || c.coverImageUrl || c.stillImageUrl || "",
  ).trim();
}

export function CollectionOtherEditions({
  editions,
}: {
  editions: PublicCollectionSibling[];
}) {
  const mapped: EditionSlide[] = editions
    .map((c) => ({
      slug: c.slug,
      href: `/collections/${encodeURIComponent(c.slug)}`,
      imageUrl: portraitUrl(c),
      wideUrl: landscapeUrl(c),
      heading: collectionDisplayName(c.title, c.periodCode),
      body: String(c.subtitle || "").trim(),
      season: collectionSeasonTag(c.periodCode),
      pieces: Number(c.productCount || 0),
    }))
    .filter((s) => s.heading || s.imageUrl);
  const recent = mapped.slice(0, RECENT_MAX);
  const covers = mapped.map((s) => s.imageUrl).filter(Boolean).slice(0, 3);
  const slides: EditionSlide[] =
    mapped.length === 0
      ? []
      : mapped.length <= 2
        ? mapped
        : [
            ...recent,
            {
              slug: "view-all",
              href: "/collections",
              imageUrl: covers[0] || "",
              wideUrl: covers[0] || "",
              heading: "View all collections",
              body: "Every season and edition, in one place.",
              season: "",
              pieces: 0,
              viewAll: true,
              covers,
            },
          ];
  const [index, setIndex] = useState(0);
  const [leaving, setLeaving] = useState<number | null>(null);
  const [reduce, setReduce] = useState(false);
  const [paused, setPaused] = useState(false);
  const prev = useRef(0);
  const dragX = useRef<number | null>(null);
  const dragged = useRef(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const play = usePlayAfterReveal(rootRef);
  const [revealed, setRevealed] = useState(false);
  const cycle = slides.length;

  useEffect(() => {
    setReduce(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }, []);

  useEffect(() => {
    if (prev.current === index) return;
    setLeaving(prev.current);
    prev.current = index;
    const t = window.setTimeout(() => setLeaving(null), 560);
    return () => window.clearTimeout(t);
  }, [index]);

  const go = useCallback(
    (next: number) => {
      if (cycle < 2) return;
      const n = ((next % cycle) + cycle) % cycle;
      setIndex(n);
    },
    [cycle],
  );

  useEffect(() => {
    const el = rootRef.current?.closest(".section-reveal");
    if (!el) return;
    const sync = () => {
      if (el.classList.contains("is-in")) setRevealed(true);
    };
    sync();
    const mo = new MutationObserver(sync);
    mo.observe(el, { attributes: true, attributeFilter: ["class"] });
    return () => mo.disconnect();
  }, []);

  useEffect(() => {
    if (reduce || paused || cycle < 2 || !(play || revealed)) return;
    const t = window.setInterval(() => {
      setIndex((i) => (i + 1) % cycle);
    }, 5200);
    return () => window.clearInterval(t);
  }, [cycle, paused, reduce, play, revealed]);

  if (!slides.length) return null;

  const active = slides[index % slides.length];

  function onPointerDown(e: React.PointerEvent) {
    dragX.current = e.clientX;
    dragged.current = false;
  }

  function onPointerUp(e: React.PointerEvent) {
    const start = dragX.current;
    dragX.current = null;
    if (start == null) return;
    const dx = e.clientX - start;
    if (Math.abs(dx) < 48) return;
    dragged.current = true;
    setPaused(true);
    if (dx > 0) go(index - 1);
    else go(index + 1);
  }

  const hasImage = slides.some((s) => s.imageUrl);

  return (
    <SectionReveal
      as="section"
      variant="fade-up"
      className="magazine-section magazine-band magazine-editions magazine-spread magazine-inset mx-auto w-full py-5 sm:py-6 lg:py-8"
      skeleton={<MagazineEditionsSkeleton />}
    >
      <div
        ref={rootRef}
        className="mx-auto w-full max-w-[1400px]"
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerCancel={() => {
          dragX.current = null;
        }}
      >
        <MagazineSectionHeader
          eyebrow="Other collections"
          className="mb-6 sm:mb-8"
        />
        <div
          className={`magazine-editions-card ${
            hasImage ? "magazine-editions-card--media" : ""
          }`}
        >
          {hasImage ? (
            <div className="magazine-reveal-media magazine-editions-card-media">
              {slides.map((s, i) => {
                const mosaic = s.viewAll ? s.covers?.filter(Boolean) || [] : [];
                if (!s.imageUrl && !mosaic.length) return null;
                return (
                  <div
                    key={`${s.slug}-${i}`}
                    className={`media-crossfade-slide ${i === index ? "is-on" : ""}`}
                    aria-hidden={i !== index}
                  >
                    {mosaic.length > 1 ? (
                      <div className="magazine-editions-mosaic">
                        {mosaic.slice(0, 3).map((src, mi) => (
                          <div key={`${s.slug}-m-${mi}`} className="relative">
                            <FadeImage
                              src={src}
                              alt=""
                              fill
                              className="object-cover"
                              sizes="30vw"
                              showSkeleton={false}
                              settle={false}
                            />
                          </div>
                        ))}
                      </div>
                    ) : s.imageUrl || s.wideUrl ? (
                      <>
                        <FadeImage
                          src={s.imageUrl || s.wideUrl}
                          alt=""
                          fill
                          loading="eager"
                          className="object-cover object-center lg:hidden"
                          sizes="92vw"
                          showSkeleton={i === 0}
                          settle={false}
                        />
                        <FadeImage
                          src={s.wideUrl || s.imageUrl}
                          alt=""
                          fill
                          loading="eager"
                          className="hidden object-cover object-[center_32%] lg:block"
                          sizes="55vw"
                          showSkeleton={false}
                          settle={false}
                        />
                      </>
                    ) : null}
                  </div>
                );
              })}
              <Link
                href={active.href}
                className="absolute inset-0 z-[2] block magazine-still-hit"
                aria-label={active.heading || "Open collection"}
                {...{ [ROUTE_PROGRESS_BAR_ONLY_ATTR]: "" }}
                onClick={(e) => {
                  if (dragged.current) e.preventDefault();
                }}
              />
            </div>
          ) : null}
          <div className="magazine-reveal-text magazine-editions-card-copy">
            <div className="magazine-editions-card-slides">
              {slides.map((s, i) => (
                <div
                  key={`${s.slug}-copy`}
                  className={slideClass(i, index, leaving)}
                  aria-hidden={i !== index}
                >
                  {s.season ? (
                    <p className="text-[11px] font-medium uppercase tracking-[0.22em] text-ink/45">
                      {s.season}
                    </p>
                  ) : null}
                  {s.heading ? (
                    <h3 className="mt-2 font-serif text-2xl tracking-tight text-ink md:text-[1.85rem]">
                      <Link
                        href={s.href}
                        className="tile-route-hit"
                        onClick={(e) => {
                          if (dragged.current) e.preventDefault();
                        }}
                      >
                        {s.heading}
                      </Link>
                    </h3>
                  ) : null}
                  {s.body ? (
                    <p className="mt-3 text-[13px] leading-relaxed text-ink/70 md:text-sm">
                      {s.body}
                    </p>
                  ) : null}
                  {s.pieces > 0 ? (
                    <p className="mt-4 text-[12px] tabular-nums tracking-wide text-ink/50">
                      {piecesLabel(s.pieces)}
                    </p>
                  ) : null}
                  <Link
                    href={s.href}
                    className="cta-link mt-5 inline-block"
                    onClick={(e) => {
                      if (dragged.current) e.preventDefault();
                    }}
                  >
                    {s.viewAll ? "View all collections" : "View collection"}
                  </Link>
                </div>
              ))}
            </div>
          </div>
        </div>
        {cycle > 1 ? (
          <div
            className="magazine-craft-dots mx-auto"
            role="tablist"
            aria-label="Other collections"
          >
            {slides.map((s, i) => (
              <button
                key={s.slug}
                type="button"
                role="tab"
                aria-selected={i === index}
                className={`magazine-craft-dot ${i === index ? "is-on" : ""}`}
                onClick={() => {
                  setPaused(true);
                  go(i);
                }}
              >
                <span className="sr-only">{s.heading || `Edition ${i + 1}`}</span>
              </button>
            ))}
          </div>
        ) : null}
      </div>
    </SectionReveal>
  );
}
