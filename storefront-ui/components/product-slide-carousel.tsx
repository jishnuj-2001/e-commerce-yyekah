"use client";

import { useEffect, useState } from "react";
import EditorialProductLink from "@/components/editorial-product-link";

export type SlideProduct = {
  id: string;
  name: string;
  price: number;
  currencyCode?: string | null;
  images: string[];
};

/**
 * Magazine product tile — dual-image swap on each slide.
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
  const slides = products.filter((p) => p.images?.[0]).slice(0, 2);
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (slides.length < 2) return;
    const t = window.setInterval(() => {
      setIndex((i) => (i + 1) % slides.length);
    }, intervalMs);
    return () => window.clearInterval(t);
  }, [slides.length, intervalMs]);

  if (!slides.length) return null;

  function goTo(i: number) {
    if (i === index) return;
    setIndex(i);
  }

  return (
    <div className={wide ? "magazine-product-slot-inline" : "magazine-product-slot"}>
      <div className="relative">
        {slides.map((s, i) => {
          const on = i === index;
          return (
            <div
              key={s.id}
              className={
                on
                  ? "relative z-[1] transition-opacity duration-[1100ms] ease-in-out"
                  : "pointer-events-none absolute inset-0 z-0 transition-opacity duration-[1100ms] ease-in-out"
              }
              style={{ opacity: on ? 1 : 0 }}
              aria-hidden={!on}
            >
              <EditorialProductLink
                id={s.id}
                name={s.name}
                price={s.price}
                currencyCode={s.currencyCode}
                images={s.images}
                frameClassName="magazine-product-frame"
                sizes="(max-width:768px) 92vw, 448px"
              />
            </div>
          );
        })}
      </div>
      {slides.length > 1 ? (
        <div className="mt-5 flex justify-center gap-2">
          {slides.map((s, i) => (
            <button
              key={s.id}
              type="button"
              aria-label={`Show ${s.name}`}
              onClick={() => goTo(i)}
              className={`h-1.5 w-1.5 rounded-full transition-all duration-500 ease-[cubic-bezier(0.2,0,0,1)] ${
                i === index ? "w-4 bg-ink" : "bg-ink/25"
              }`}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}
