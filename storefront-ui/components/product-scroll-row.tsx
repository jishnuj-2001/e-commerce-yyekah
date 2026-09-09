"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import ProductCard from "@/components/product-card";
import type { Product } from "@/types";

/**
 * Horizontal product row with lightweight prev/next — native scroll, no index state.
 */
export default function ProductScrollRow({
  products,
  priorityCount = 2,
}: {
  products: Product[];
  priorityCount?: number;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [canPrev, setCanPrev] = useState(false);
  const [canNext, setCanNext] = useState(false);

  const syncArrows = useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    if (max <= 4) {
      setCanPrev(false);
      setCanNext(false);
      return;
    }
    setCanPrev(el.scrollLeft > 4);
    setCanNext(el.scrollLeft < max - 4);
  }, []);

  useEffect(() => {
    const el = trackRef.current;
    if (!el) return;
    syncArrows();
    el.addEventListener("scroll", syncArrows, { passive: true });
    const ro = new ResizeObserver(syncArrows);
    ro.observe(el);
    return () => {
      el.removeEventListener("scroll", syncArrows);
      ro.disconnect();
    };
  }, [products.length, syncArrows]);

  function scrollByPage(dir: -1 | 1) {
    const el = trackRef.current;
    if (!el) return;
    const card = el.querySelector<HTMLElement>("[data-scroll-card]");
    const step = card
      ? card.offsetWidth + parseFloat(getComputedStyle(el).gap || "0")
      : el.clientWidth * 0.85;
    el.scrollBy({ left: dir * step, behavior: "smooth" });
  }

  if (!products.length) return null;

  const showArrows = products.length > 2;

  return (
    <div className="relative min-w-0">
      {showArrows && canPrev ? (
        <button
          type="button"
          aria-label="Previous products"
          onClick={() => scrollByPage(-1)}
          className="absolute -left-1 top-[38%] z-10 hidden h-9 w-9 -translate-y-1/2 items-center justify-center border border-ink/15 bg-paper/95 text-ink shadow-sm transition hover:border-ink/35 md:flex"
        >
          ‹
        </button>
      ) : null}
      {showArrows && canNext ? (
        <button
          type="button"
          aria-label="Next products"
          onClick={() => scrollByPage(1)}
          className="absolute -right-1 top-[38%] z-10 hidden h-9 w-9 -translate-y-1/2 items-center justify-center border border-ink/15 bg-paper/95 text-ink shadow-sm transition hover:border-ink/35 md:flex"
        >
          ›
        </button>
      ) : null}
      <div
        ref={trackRef}
        className="flex snap-x snap-mandatory gap-x-4 gap-y-12 overflow-x-auto overscroll-x-contain pb-1 [-ms-overflow-style:none] [scrollbar-width:none] sm:gap-x-8 md:gap-x-6 [&::-webkit-scrollbar]:hidden"
      >
        {products.map((p, i) => (
          <div
            key={p.id}
            data-scroll-card
            className="w-[calc(50%-0.5rem)] shrink-0 snap-start sm:w-[calc(50%-1rem)] md:w-[calc(33.333%-1rem)] lg:w-[calc(25%-1.125rem)]"
          >
            <ProductCard product={p} priority={i < priorityCount} />
          </div>
        ))}
      </div>
    </div>
  );
}
