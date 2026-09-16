"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { FadeImage } from "@/components/fade-image";

function ThumbRail({
  images,
  activeIndex,
  onSelect,
  size,
}: {
  images: string[];
  activeIndex: number;
  onSelect: (index: number) => void;
  size: "mobile" | "desktop";
}) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [overflow, setOverflow] = useState({ left: false, right: false });

  const syncOverflow = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    const left = el.scrollLeft > 6;
    const right = max > 6 && el.scrollLeft < max - 6;
    setOverflow((prev) =>
      prev.left === left && prev.right === right ? prev : { left, right },
    );
  }, []);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    syncOverflow();
    const ro = new ResizeObserver(syncOverflow);
    ro.observe(el);
    el.addEventListener("scroll", syncOverflow, { passive: true });
    window.addEventListener("resize", syncOverflow);
    return () => {
      ro.disconnect();
      el.removeEventListener("scroll", syncOverflow);
      window.removeEventListener("resize", syncOverflow);
    };
  }, [images.length, syncOverflow]);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const thumb = el.children[activeIndex] as HTMLElement | undefined;
    if (!thumb) return;
    const thumbLeft = thumb.offsetLeft;
    const thumbRight = thumbLeft + thumb.offsetWidth;
    const viewLeft = el.scrollLeft;
    const viewRight = viewLeft + el.clientWidth;
    if (thumbLeft < viewLeft + 8) {
      el.scrollTo({ left: Math.max(0, thumbLeft - 12), behavior: "smooth" });
    } else if (thumbRight > viewRight - 8) {
      el.scrollTo({
        left: thumbRight - el.clientWidth + 12,
        behavior: "smooth",
      });
    }
  }, [activeIndex]);

  return (
    <div className="pdp-thumb-rail">
      <div
        ref={scrollerRef}
        className="pdp-thumb-scroller"
        onScroll={syncOverflow}
      >
        {images.map((src, i) => (
          <button
            key={`thumb-${src}-${i}`}
            type="button"
            aria-label={`View image ${i + 1}`}
            aria-current={activeIndex === i ? "true" : undefined}
            onClick={() => onSelect(i)}
            className={`relative shrink-0 overflow-hidden border transition ${
              size === "desktop"
                ? "h-[4.5rem] w-[3.25rem] duration-200"
                : "h-14 w-11"
            } ${
              activeIndex === i
                ? "border-ink opacity-100"
                : "border-ink/15 opacity-50 hover:opacity-80"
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
      <span
        className={`pdp-thumb-fade is-left ${overflow.left ? "is-on" : ""}`}
        aria-hidden
      />
      <span
        className={`pdp-thumb-fade is-right ${overflow.right ? "is-on" : ""}`}
        aria-hidden
      />
      {overflow.right ? (
        <span className="pdp-thumb-more" aria-hidden>
          More →
        </span>
      ) : null}
    </div>
  );
}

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
                sizes="100%"
              />
            </div>
          ))}
        </div>
        {imgs.length > 1 ? (
          <>
            <p className="mt-4 text-center text-[10px] uppercase tracking-[0.24em] text-ink/35">
              {activeIndex + 1} / {imgs.length}
            </p>
            <div className="mt-3">
              <ThumbRail
                images={imgs}
                activeIndex={activeIndex}
                onSelect={onSelect}
                size="mobile"
              />
            </div>
          </>
        ) : null}
      </div>

      <div className="hidden lg:block">
        <div className="relative aspect-[3/4] w-full overflow-hidden bg-paper-muted/20">
          {imgs.map((src, i) => (
            <div
              key={`${src}-${i}`}
              className={`media-crossfade-slide ${i === activeIndex ? "is-on" : ""}`}
              aria-hidden={i !== activeIndex}
            >
              <FadeImage
                src={src}
                alt={i === activeIndex ? name : ""}
                fill
                priority={i === 0}
                className="object-cover"
                sizes="(max-width: 1280px) 55vw, 680px"
                showSkeleton={i === 0}
                settle={false}
              />
            </div>
          ))}
        </div>
        {imgs.length > 1 ? (
          <div className="mt-4">
            <ThumbRail
              images={imgs}
              activeIndex={activeIndex}
              onSelect={onSelect}
              size="desktop"
            />
          </div>
        ) : null}
      </div>
    </div>
  );
}
