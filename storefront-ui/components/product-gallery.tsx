"use client";

import { useCallback, useEffect, useRef } from "react";
import { FadeImage } from "@/components/fade-image";

export function ProductGallery({
  images,
  name,
  activeIndex,
  onSelect,
}: {
  images: string[];
  name: string;
  activeIndex: number;
  onSelect: (index: number) => void;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const slideRefs = useRef<Array<HTMLDivElement | null>>([]);
  const programmaticScroll = useRef(false);
  const imgs = images.length ? images : [];
  const active = imgs[activeIndex] || imgs[0];

  const syncScrollIndex = useCallback(() => {
    if (programmaticScroll.current) return;
    const track = trackRef.current;
    if (!track || !track.clientWidth) return;
    const idx = Math.round(track.scrollLeft / track.clientWidth);
    if (idx >= 0 && idx < imgs.length && idx !== activeIndex) {
      onSelect(idx);
    }
  }, [activeIndex, imgs.length, onSelect]);

  useEffect(() => {
    const track = trackRef.current;
    const slide = slideRefs.current[activeIndex];
    if (!track || !slide) return;

    programmaticScroll.current = true;
    track.scrollTo({
      left: slide.offsetLeft,
      behavior: "smooth",
    });
    const timer = window.setTimeout(() => {
      programmaticScroll.current = false;
    }, 420);
    return () => window.clearTimeout(timer);
  }, [activeIndex]);

  if (!imgs.length) {
    return <div className="aspect-[3/4] w-full bg-paper-muted/30" aria-hidden />;
  }

  return (
    <div className="pdp-gallery">
      <div className="lg:hidden">
        <div
          ref={trackRef}
          className="pdp-gallery-track flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain"
          onScroll={syncScrollIndex}
        >
          {imgs.map((src, i) => (
            <div
              key={`${src}-${i}`}
              ref={(el) => {
                slideRefs.current[i] = el;
              }}
              className="relative aspect-[3/4] w-full min-w-full flex-[0_0_100%] snap-start snap-always"
            >
              <FadeImage
                src={src}
                alt={i === activeIndex ? name : ""}
                fill
                priority={i === 0}
                className="object-cover"
                sizes="100vw"
              />
            </div>
          ))}
        </div>
        {imgs.length > 1 ? (
          <>
            <p className="mt-4 text-center text-[10px] uppercase tracking-[0.24em] text-ink/35">
              {activeIndex + 1} / {imgs.length}
            </p>
            <div className="mt-3 flex justify-center gap-2 overflow-x-auto px-1 pb-1">
              {imgs.map((src, i) => (
                <button
                  key={`dot-${src}-${i}`}
                  type="button"
                  aria-label={`View image ${i + 1}`}
                  aria-current={activeIndex === i ? "true" : undefined}
                  onClick={() => onSelect(i)}
                  className={`relative h-14 w-11 shrink-0 overflow-hidden border transition ${
                    activeIndex === i
                      ? "border-ink opacity-100"
                      : "border-ink/15 opacity-50"
                  }`}
                >
                  <FadeImage
                    src={src}
                    alt=""
                    fill
                    className="pointer-events-none object-cover"
                    sizes="44px"
                  />
                </button>
              ))}
            </div>
          </>
        ) : null}
      </div>

      <div className="hidden lg:block">
        <div className="relative aspect-[3/4] w-full overflow-hidden bg-paper-muted/20">
          <FadeImage
            key={active}
            src={active}
            alt={name}
            fill
            priority
            className="object-cover"
            sizes="(max-width: 1280px) 55vw, 680px"
          />
        </div>
        {imgs.length > 1 ? (
          <div className="mt-4 flex gap-2 overflow-x-auto pb-1">
            {imgs.map((src, i) => (
              <button
                key={`thumb-${src}-${i}`}
                type="button"
                aria-label={`View image ${i + 1}`}
                aria-current={activeIndex === i ? "true" : undefined}
                onClick={() => onSelect(i)}
                className={`relative h-[4.5rem] w-[3.25rem] shrink-0 overflow-hidden border transition duration-200 ${
                  activeIndex === i
                    ? "border-ink opacity-100"
                    : "border-ink/15 opacity-45 hover:opacity-80"
                }`}
              >
                <FadeImage
                  src={src}
                  alt=""
                  fill
                  className="pointer-events-none object-cover"
                  sizes="52px"
                />
              </button>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}
