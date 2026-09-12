"use client";

import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";
import Link from "next/link";
import { MagazineMedia } from "@/components/magazine-media";
import { ROUTE_PROGRESS_BAR_ONLY_ATTR } from "@/components/loader";
import { usePlayAfterReveal } from "@/lib/play-after-reveal";

export type StillSlide = {
  imageUrl: string;
  videoUrl?: string;
  href?: string;
  caption?: string;
};

export function MagazineStillCarousel({
  images,
  videoUrl,
  className = "",
  frameClassName = "aspect-[4/5]",
  sizes = "(max-width: 768px) 88vw, 420px",
  intervalMs = 4200,
  preferVideo = false,
  onIndexChange,
}: {
  images: StillSlide[];
  videoUrl?: string;
  className?: string;
  frameClassName?: string;
  sizes?: string;
  intervalMs?: number;
  preferVideo?: boolean;
  onIndexChange?: (index: number) => void;
}) {
  const slides = images.filter((s) => s.imageUrl || s.videoUrl).slice(0, 8);
  const [index, setIndex] = useState(0);
  const [reduce, setReduce] = useState(false);
  const dragX = useRef<number | null>(null);
  const dragged = useRef(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const play = usePlayAfterReveal(rootRef);

  useEffect(() => {
    setReduce(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }, []);

  const go = useCallback(
    (next: number) => {
      if (!slides.length) return;
      setIndex(((next % slides.length) + slides.length) % slides.length);
    },
    [slides.length],
  );

  useEffect(() => {
    onIndexChange?.(index);
  }, [index, onIndexChange]);

  useEffect(() => {
    if (reduce || slides.length < 2 || !play) return;
    const t = window.setInterval(() => {
      setIndex((i) => (i + 1) % slides.length);
    }, intervalMs);
    return () => window.clearInterval(t);
  }, [intervalMs, reduce, slides.length, play]);

  if (!slides.length) return null;

  function onPointerDown(e: PointerEvent) {
    dragX.current = e.clientX;
    dragged.current = false;
  }

  function onPointerUp(e: PointerEvent) {
    const start = dragX.current;
    dragX.current = null;
    if (start == null) return;
    const dx = e.clientX - start;
    if (Math.abs(dx) < 40) return;
    dragged.current = true;
    go(dx > 0 ? index - 1 : index + 1);
  }

  return (
    <div ref={rootRef} className={className}>
      <div
        className={`relative overflow-hidden ${frameClassName}`}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerCancel={() => {
          dragX.current = null;
        }}
      >
        {slides.map((s, i) => {
          const media = (
            <>
              <MagazineMedia
                imageUrl={s.imageUrl}
                videoUrl={
                  preferVideo
                    ? s.videoUrl || (i === 0 ? videoUrl : undefined)
                    : undefined
                }
                className="h-full w-full"
                sizes={sizes}
                kenBurns={false}
              />
              {s.caption && i === index ? (
                <span className="overlay-inward-bottom pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-ink/60 to-transparent px-3 pb-3 pt-10 text-[11px] text-white">
                  {s.caption}
                </span>
              ) : null}
            </>
          );
          const cls = `absolute inset-0 transition-opacity duration-[1100ms] ease-in-out ${
            i === index
              ? "z-10 opacity-100"
              : "pointer-events-none z-0 opacity-0"
          }`;
          if (s.href) {
            return (
              <Link
                key={`${s.imageUrl}-${i}`}
                href={s.href}
                className={`${cls} magazine-still-hit block`}
                aria-hidden={i !== index}
                tabIndex={i === index ? 0 : -1}
                aria-label={s.caption || "View piece"}
                {...{ [ROUTE_PROGRESS_BAR_ONLY_ATTR]: "" }}
                onClick={(e) => {
                  if (dragged.current) e.preventDefault();
                }}
              >
                {media}
              </Link>
            );
          }
          return (
            <div
              key={`${s.imageUrl}-${i}`}
              className={cls}
              aria-hidden={i !== index}
            >
              {media}
            </div>
          );
        })}
      </div>
      {slides.length > 1 ? (
        <div className="mt-4 flex justify-center gap-1">
          {slides.map((_, i) => (
            <button
              key={i}
              type="button"
              aria-label={`Slide ${i + 1}`}
              className="grid h-11 w-11 place-items-center"
              onClick={() => go(i)}
            >
              <span
                className={`block h-1.5 rounded-full transition-all ${
                  i === index ? "w-5 bg-ink" : "w-1.5 bg-ink/25"
                }`}
              />
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
