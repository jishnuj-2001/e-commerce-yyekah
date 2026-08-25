"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { StorefrontBanner } from "@/lib/customer-api";
import { HeroCarouselSkeleton } from "@/components/skeletons";
import { IMAGES } from "@/lib/mock-data";
import { preloadImages } from "@/lib/fetch-json";
import { IconHand, IconNaturalDye, IconSlow } from "@/components/icons";

type Slide = {
  id: string;
  title: string;
  subtitle?: string | null;
  imageUrl: string;
  ctaLabel?: string | null;
  ctaHref?: string | null;
};

/** Shown only after CMS load completes with zero banners — not during initial fetch. */
const FALLBACK: Slide[] = [
  {
    id: "fallback-1",
    title: "Wear the quiet of natural linen.",
    subtitle: "Originals we design. Selects we curate. Made slowly in India.",
    imageUrl: IMAGES.hero,
    ctaLabel: "Shop the edit",
    ctaHref: "/shop",
  },
  {
    id: "fallback-2",
    title: "Threads of tradition, woven for today.",
    subtitle:
      "Hand block printing, natural dyeing, hand embroidery, and weaving.",
    imageUrl: IMAGES.loom,
    ctaLabel: "Our craft",
    ctaHref: "/about",
  },
  {
    id: "fallback-3",
    title: "Colour from the earth, gentle on you.",
    subtitle: "Buy less. Choose better. Wear longer.",
    imageUrl: IMAGES.heroAlt,
    ctaLabel: "Shop Originals",
    ctaHref: "/originals",
  },
];

const VALUE_STRIP = [
  { icon: IconHand, title: "Handcrafted", body: "Made by artisan hands" },
  { icon: IconNaturalDye, title: "Natural dye", body: "Gentle on you, kinder to earth" },
  { icon: IconSlow, title: "Small batches", body: "Thoughtful, not mass-made" },
] as const;

function toSlides(banners: StorefrontBanner[] | null): Slide[] {
  if (banners === null || !banners.length) return FALLBACK;
  return banners.map((b) => ({
    id: b.id,
    title: b.title,
    subtitle: b.subtitle,
    imageUrl: b.imageUrl,
    ctaLabel: b.ctaLabel,
    ctaHref: b.ctaHref,
  }));
}

function usePreloadHeroImages(slides: Slide[]) {
  useEffect(() => {
    if (slides.length) preloadImages(slides.map((s) => s.imageUrl));
  }, [slides]);
}

function HeroCopy({ slide }: { slide: Slide }) {
  const ctaHref = slide.ctaHref || "/shop";
  const ctaLabel = slide.ctaLabel || "Shop";

  return (
    <div key={slide.id} className="animate-panel-in max-w-xl text-cream sm:max-w-2xl">
      <h1 className="font-serif text-[1.65rem] leading-[1.12] tracking-tight sm:text-[2rem] md:text-[2.35rem] lg:text-[2.75rem]">
        {slide.title}
      </h1>
      {slide.subtitle ? (
        <p className="mt-2 max-w-md text-[13px] leading-relaxed text-cream/92 sm:mt-2.5 sm:text-sm md:text-[15px]">
          {slide.subtitle}
        </p>
      ) : null}
      <Link
        href={ctaHref}
        className="btn-primary mt-3.5 inline-flex min-h-11 w-full max-w-[min(100%,240px)] justify-center sm:mt-5 sm:w-auto sm:justify-start"
      >
        {ctaLabel}
        <span aria-hidden>→</span>
      </Link>
    </div>
  );
}

export function HeroCarousel({
  banners,
  loading,
}: {
  banners: StorefrontBanner[] | null;
  loading?: boolean;
}) {
  const isInitialLoad = Boolean(loading && banners === null);
  const slides = isInitialLoad ? [] : toSlides(banners);
  usePreloadHeroImages(slides);
  const [index, setIndex] = useState(0);
  const indexRef = useRef(0);
  const len = slides.length;

  const go = useCallback(
    (dir: -1 | 1) => {
      if (len < 1) return;
      setIndex((i) => {
        const next = (i + dir + len) % len;
        indexRef.current = next;
        return next;
      });
    },
    [len],
  );

  useEffect(() => {
    indexRef.current = 0;
    setIndex(0);
  }, [len, banners]);

  useEffect(() => {
    if (len < 2) return;
    const t = window.setInterval(() => {
      setIndex((i) => {
        const next = (i + 1) % len;
        indexRef.current = next;
        return next;
      });
    }, 6200);
    return () => window.clearInterval(t);
  }, [len]);

  if (isInitialLoad) {
    return <HeroCarouselSkeleton />;
  }

  const slide = slides[index] ?? slides[0];
  if (!slide) return null;

  const showControls = len > 1;

  return (
    <section
      className="relative w-full"
      aria-roledescription="carousel"
      aria-label="Featured"
    >
      <div className="relative isolate w-full overflow-hidden aspect-[4/3] max-h-[min(47vh,420px)] sm:aspect-[16/10] sm:max-h-[min(50vh,460px)] md:aspect-[21/9] md:max-h-[min(52vh,500px)]">
        {slides.map((s, i) => (
          <div
            key={s.id}
            className={`absolute inset-0 overflow-hidden transition-opacity duration-[1000ms] ease-out ${
              i === index ? "opacity-100" : "pointer-events-none opacity-0"
            }`}
            aria-hidden={i !== index}
          >
            <div className="absolute inset-0 overflow-hidden">
              <Image
                src={s.imageUrl}
                alt=""
                fill
                className={`object-cover object-center ${
                  i === index ? "animate-slow-zoom" : ""
                }`}
                priority={i === 0}
                sizes="100vw"
              />
            </div>
          </div>
        ))}

        <div
          className="pointer-events-none absolute inset-0 z-[1] bg-gradient-to-r from-ink/62 via-ink/28 to-transparent"
          aria-hidden
        />

        <div className="absolute inset-0 z-[2] grid grid-rows-[minmax(0,1fr)_auto]">
          <div className="container-site flex min-h-0 items-center py-5 sm:py-6 md:py-8">
            <HeroCopy slide={slide} />
          </div>

          {showControls ? (
            <div className="container-site flex items-center justify-between gap-3 pb-3 pt-1 sm:pb-4">
              <div className="hidden w-20 sm:block" aria-hidden />
              <div className="flex flex-1 justify-center gap-1.5">
                {slides.map((s, i) => (
                  <button
                    key={s.id}
                    type="button"
                    aria-label={`Go to slide ${i + 1}`}
                    aria-current={i === index ? "true" : undefined}
                    onClick={() => {
                      indexRef.current = i;
                      setIndex(i);
                    }}
                    className={`h-1.5 rounded-full transition-all ${
                      i === index
                        ? "w-6 bg-cream"
                        : "w-1.5 bg-cream/45 hover:bg-cream/70"
                    }`}
                  />
                ))}
              </div>
              <div className="flex shrink-0 gap-1.5">
                <button
                  type="button"
                  aria-label="Previous"
                  onClick={() => go(-1)}
                  className="inline-flex h-9 w-9 items-center justify-center border border-cream/40 bg-ink/50 text-lg text-cream backdrop-blur-sm transition hover:bg-ink/70 sm:h-10 sm:w-10"
                >
                  ‹
                </button>
                <button
                  type="button"
                  aria-label="Next"
                  onClick={() => go(1)}
                  className="inline-flex h-9 w-9 items-center justify-center border border-cream/40 bg-ink/50 text-lg text-cream backdrop-blur-sm transition hover:bg-ink/70 sm:h-10 sm:w-10"
                >
                  ›
                </button>
              </div>
            </div>
          ) : null}
        </div>
      </div>

      <div className="border-t border-ink/10 bg-cream">
        <ul className="mx-auto flex max-w-[1400px] snap-x snap-mandatory divide-x divide-ink/10 overflow-x-auto overscroll-x-contain [-ms-overflow-style:none] [scrollbar-width:none] md:grid md:grid-cols-3 md:overflow-visible md:snap-none [&::-webkit-scrollbar]:hidden">
          {VALUE_STRIP.map(({ icon: Icon, title, body }) => (
            <li
              key={title}
              className="flex min-w-[min(100%,280px)] flex-1 shrink-0 snap-start items-center gap-3 px-5 py-3.5 sm:min-w-[240px] md:min-w-0 md:justify-center md:px-6 md:py-4"
            >
              <Icon className="shrink-0 text-terracotta" />
              <div className="min-w-0">
                <p className="text-[13px] font-semibold tracking-wide text-ink">
                  {title}
                </p>
                <p className="mt-0.5 text-[12px] leading-snug text-muted">
                  {body}
                </p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
