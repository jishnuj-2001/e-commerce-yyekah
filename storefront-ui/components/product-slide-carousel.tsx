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
  const slides = products.filter((p) => p.images?.[0]).slice(0, 2);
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

  function goTo(i: number) {
    if (i === index) return;
    setLeaving(true);
    window.setTimeout(() => {
      setIndex(i);
      setLeaving(false);
    }, 320);
  }

  return (
    <div className={wide ? "magazine-product-slot-inline" : "magazine-product-slot"}>
      <div
        className={`transition-all duration-[480ms] ease-[cubic-bezier(0.2,0,0,1)] ${
          leaving ? "translate-y-1 opacity-0" : "translate-y-0 opacity-100"
        }`}
      >
        <EditorialProductLink
          id={current.id}
          name={current.name}
          price={current.price}
          currencyCode={current.currencyCode}
          images={current.images}
          dual={false}
          frameClassName="magazine-product-frame"
          sizes="(max-width:768px) 92vw, 448px"
        />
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
                i === index ? "w-5 bg-ink" : "bg-ink/25 hover:bg-ink/45"
              }`}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}
