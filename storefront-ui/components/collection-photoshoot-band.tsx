"use client";

import { useEffect, useRef, useState } from "react";
import { FadeImage } from "@/components/fade-image";
import EditorialProductLink from "@/components/editorial-product-link";
import SectionReveal from "@/components/section-reveal";
import type { CollectionSection } from "@/lib/collections-api";

type Product = {
  id: string;
  name: string;
  price: number;
  currencyCode?: string;
  images: string[];
};

function revealVariant(
  section: CollectionSection,
): "rise" | "fade" | "fade-up" | "slide" | "fade-down" | "fade-left" | "fade-right" | undefined {
  const r = String(section.reveal || "fade-up");
  if (r === "none") return undefined;
  if (r === "fade") return "fade";
  if (r === "fade-down") return "fade-down";
  if (r === "fade-left") return "fade-left";
  if (r === "fade-right") return "fade-right";
  if (r === "slide") return "slide";
  if (r === "fade-up") return "fade-up";
  return "rise";
}

function swapClass(i: number, active: number, leaving: number | null) {
  if (i === active) return "magazine-swap-item is-enter";
  if (leaving != null && i === leaving) return "magazine-swap-item is-leave";
  return "magazine-swap-item is-wait";
}

function useSwapIndex(length: number, intervalMs: number, reduce: boolean) {
  const [index, setIndex] = useState(0);
  const [leaving, setLeaving] = useState<number | null>(null);
  const prev = useRef(0);

  useEffect(() => {
    if (prev.current === index) return;
    setLeaving(prev.current);
    prev.current = index;
    const t = window.setTimeout(() => setLeaving(null), 560);
    return () => window.clearTimeout(t);
  }, [index]);

  useEffect(() => {
    if (reduce || length < 2) return;
    const t = window.setInterval(() => {
      setIndex((i) => (i + 1) % length);
    }, intervalMs);
    return () => window.clearInterval(t);
  }, [length, intervalMs, reduce]);

  return { index, leaving };
}

function photoshootImages(section: CollectionSection, products: Product[]) {
  const gallery = (Array.isArray(section.galleryUrls) ? section.galleryUrls : [])
    .map((u) => String(u || "").trim())
    .filter(Boolean);
  const fallback = String(section.imageUrl || "").trim();
  if (gallery.length) return gallery;
  if (fallback) return [fallback];
  const fromProducts = products
    .map((p) => String(p.images?.[0] || "").trim())
    .filter(Boolean);
  return [...new Set(fromProducts)];
}

export function CollectionPhotoshootBand({
  section,
  products,
}: {
  section: CollectionSection;
  products: Product[];
}) {
  const images = photoshootImages(section, products);
  const [reduce, setReduce] = useState(false);

  useEffect(() => {
    setReduce(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }, []);

  const img = useSwapIndex(images.length, 4800, reduce);
  const prod = useSwapIndex(products.length, 5200, reduce);

  if (!images.length && !products.length) return null;

  const variant = revealVariant(section);

  return (
    <SectionReveal
      as="section"
      variant={variant || "fade"}
      className="magazine-section magazine-band magazine-photoshoot"
    >
      <div className="magazine-photoshoot-grid">
        {images.length ? (
          <div className="magazine-photoshoot-frame magazine-reveal-media">
            <div className="magazine-swap is-fill">
              {images.map((src, i) => (
                <div
                  key={`${src}-${i}`}
                  className={swapClass(i, img.index, img.leaving)}
                  aria-hidden={i !== img.index}
                >
                  <FadeImage
                    src={src}
                    alt=""
                    fill
                    className="object-cover"
                    sizes="(max-width:768px) 92vw, (max-width:1024px) 48vw, 28rem"
                  />
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="magazine-photoshoot-frame magazine-photoshoot-frame--empty magazine-reveal-media">
            <span>Add photoshoot images</span>
          </div>
        )}

        {products.length ? (
          <div className="magazine-photoshoot-product magazine-reveal-media">
            <div className="magazine-swap magazine-photoshoot-product-swap">
              {products.map((p, i) => (
                <div
                  key={p.id}
                  className={swapClass(i, prod.index, prod.leaving)}
                  aria-hidden={i !== prod.index}
                >
                  <EditorialProductLink
                    id={p.id}
                    name={p.name}
                    price={p.price}
                    currencyCode={p.currencyCode}
                    images={p.images}
                    dual
                    className="magazine-product-slot border-0 shadow-none"
                    frameClassName="magazine-product-frame magazine-photoshoot-product-frame"
                    sizes="(max-width:768px) 88vw, 360px"
                  />
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </SectionReveal>
  );
}
