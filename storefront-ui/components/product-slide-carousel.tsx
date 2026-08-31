"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { FadeImage } from "@/components/fade-image";
import { formatINR } from "@/lib/format";

export type SlideProduct = {
  id: string;
  name: string;
  price: number;
  images: string[];
};

/**
 * Magazine blog slides — one primary image per product.
 * Auto-advances between products only (no dual-image swap; that is shop tiles only).
 */
export default function ProductSlideCarousel({
  products,
  intervalMs = 4200,
  wide = false,
}: {
  products: SlideProduct[];
  intervalMs?: number;
  wide?: boolean;
}) {
  const slides = products.filter((p) => p.images?.[0]).slice(0, 4);
  const [index, setIndex] = useState(0);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (slides.length < 2) return;
    const t = window.setInterval(() => {
      setLeaving(true);
      window.setTimeout(() => {
        setIndex((i) => (i + 1) % slides.length);
        setLeaving(false);
      }, 380);
    }, intervalMs);
    return () => window.clearInterval(t);
  }, [slides.length, intervalMs]);

  if (!slides.length) return null;

  const current = slides[index] || slides[0];
  const primary = current.images[0];

  function goTo(i: number) {
    if (i === index) return;
    setLeaving(true);
    window.setTimeout(() => {
      setIndex(i);
      setLeaving(false);
    }, 320);
  }

  return (
    <div
      className={`mx-auto w-full px-4 sm:px-6 ${
        wide ? "max-w-xl lg:max-w-none lg:px-0" : "max-w-xl"
      }`}
    >
      <Link
        href={`/product/${current.id}`}
        className="group block outline-none"
      >
        <div className="relative aspect-[3/4] overflow-hidden bg-[#f0f0f0]">
          <FadeImage
            key={current.id}
            src={primary}
            alt={current.name}
            fill
            className={`object-cover transition-all duration-[480ms] ease-[cubic-bezier(0.2,0,0,1)] ${
              leaving
                ? "scale-[1.02] opacity-0"
                : "scale-100 opacity-100"
            }`}
            sizes="(max-width:768px) 92vw, 560px"
          />
        </div>
        <div
          className={`mt-4 flex items-baseline justify-between gap-4 transition-all duration-[480ms] ease-[cubic-bezier(0.2,0,0,1)] ${
            leaving ? "translate-y-1 opacity-0" : "translate-y-0 opacity-100"
          }`}
        >
          <h3 className="min-w-0 flex-1 truncate font-serif text-[15px] font-normal tracking-tight text-ink">
            {current.name}
          </h3>
          <p className="shrink-0 text-[13px] tabular-nums text-ink/55">
            {formatINR(current.price)}
          </p>
        </div>
      </Link>
      {slides.length > 1 ? (
        <div className="mt-5 flex justify-center gap-2">
          {slides.map((s, i) => (
            <button
              key={s.id}
              type="button"
              aria-label={`Show ${s.name}`}
              onClick={() => goTo(i)}
              className={`h-1.5 w-1.5 rounded-full transition-all duration-500 ease-[cubic-bezier(0.2,0,0,1)] ${
                i === index ? "w-5 bg-ink" : "bg-ink/25 hover:bg-ink/45"
              }`}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}
