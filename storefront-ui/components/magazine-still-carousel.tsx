"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { MagazineMedia } from "@/components/magazine-media";

export function MagazineStillCarousel({
  images,
  videoUrl,
  className = "",
  frameClassName = "aspect-[4/5]",
  sizes = "(max-width: 768px) 88vw, 420px",
  intervalMs = 4200,
  preferVideo = false,
}: {
  images: { imageUrl: string; videoUrl?: string }[];
  videoUrl?: string;
  className?: string;
  frameClassName?: string;
  sizes?: string;
  intervalMs?: number;
  preferVideo?: boolean;
}) {
  const slides = images.filter((s) => s.imageUrl || s.videoUrl).slice(0, 8);
  const [index, setIndex] = useState(0);
  const [reduce, setReduce] = useState(false);
  const dragX = useRef<number | null>(null);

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
    if (reduce || slides.length < 2) return;
    const t = window.setInterval(() => {
      setIndex((i) => (i + 1) % slides.length);
    }, intervalMs);
    return () => window.clearInterval(t);
  }, [intervalMs, reduce, slides.length]);

  if (!slides.length) return null;
  const current = slides[index];

  return (
    <div className={className}>
      <div
        className={`relative overflow-hidden ${frameClassName}`}
        onPointerDown={(e) => {
          dragX.current = e.clientX;
        }}
        onPointerUp={(e) => {
          const start = dragX.current;
          dragX.current = null;
          if (start == null) return;
          const dx = e.clientX - start;
          if (Math.abs(dx) < 40) return;
          go(dx > 0 ? index - 1 : index + 1);
        }}
        onPointerCancel={() => {
          dragX.current = null;
        }}
      >
        {slides.map((s, i) => (
          <div
            key={`${s.imageUrl}-${i}`}
            className={`absolute inset-0 transition-opacity duration-500 ${
              i === index ? "opacity-100" : "opacity-0"
            }`}
            aria-hidden={i !== index}
          >
            <MagazineMedia
              imageUrl={s.imageUrl}
              videoUrl={
                preferVideo
                  ? s.videoUrl || (i === 0 ? videoUrl : undefined)
                  : undefined
              }
              className="h-full w-full"
              sizes={sizes}
              kenBurns={!preferVideo && i === index}
            />
          </div>
        ))}
      </div>
      {slides.length > 1 ? (
        <div className="mt-4 flex justify-center gap-2">
          {slides.map((_, i) => (
            <button
              key={i}
              type="button"
              aria-label={`Slide ${i + 1}`}
              className={`h-1.5 rounded-full transition-all ${
                i === index ? "w-5 bg-ink" : "w-1.5 bg-ink/25"
              }`}
              onClick={() => go(i)}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}
