"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { MagazineStillCarousel } from "@/components/magazine-still-carousel";
import { MagazineSectionHeader } from "@/components/magazine-section-header";
import SectionReveal from "@/components/section-reveal";
import { MagazineOverviewSkeleton } from "@/components/skeletons";
import type { CollectionSection } from "@/lib/collections-api";
import {
  mediaHref,
  productCaption,
  type MagazineLinkProduct,
} from "@/lib/magazine-shop-links";

function overviewImages(section: CollectionSection, fallbacks: string[]) {
  const gallery = (Array.isArray(section.galleryUrls) ? section.galleryUrls : [])
    .map((u) => String(u || "").trim())
    .filter(Boolean);
  if (gallery.length) return gallery;
  const single = String(section.imageUrl || "").trim();
  if (single) return [single];
  return fallbacks.filter(Boolean);
}

function sameCopy(a: string, b: string) {
  return (
    a.trim().length > 0 && a.trim().toLowerCase() === b.trim().toLowerCase()
  );
}

function slideClass(i: number, active: number, leaving: number | null, ready: boolean) {
  if (ready && i === active) return "magazine-craft-slide is-enter";
  if (leaving != null && i === leaving) return "magazine-craft-slide is-leave";
  return "magazine-craft-slide is-wait";
}

export function CollectionOverviewBand({
  section,
  fallbackImages = [],
  products = [],
  heroTitle = "",
  heroSubtitle = "",
  shopHref,
}: {
  section: CollectionSection;
  fallbackImages?: string[];
  products?: MagazineLinkProduct[];
  heroTitle?: string;
  heroSubtitle?: string;
  shopHref?: string;
}) {
  const ids = Array.isArray(section.productIds) ? section.productIds : [];
  const authored = Array.isArray(section.textSlides) ? section.textSlides : [];
  const perImage = section.copyMode === "perImage";
  const images = overviewImages(section, fallbackImages)
    .slice(0, 5)
    .map((imageUrl, i) => ({
      imageUrl,
      href: mediaHref(products, i, ids[i], shopHref),
      caption: productCaption(products, i, ids[i]),
    }));
  let title = String(section.title || "").trim();
  let body = String(section.body || "").trim();
  if (
    sameCopy(title, heroTitle) ||
    /^overview$/i.test(title) ||
    /^the season$/i.test(title)
  ) {
    title = "";
  }
  if (sameCopy(body, heroSubtitle)) {
    body = "";
  }
  const copySlides = perImage
    ? (images.length ? images : [{ imageUrl: "" }]).map((_, i) => ({
        heading: String(authored[i]?.heading || title || "").trim(),
        body: String(authored[i]?.body || body || "").trim(),
      }))
    : [{ heading: title, body }];
  const hasCopy = copySlides.some((s) => s.heading || s.body);
  const [slide, setSlide] = useState(0);
  const [leaving, setLeaving] = useState<number | null>(null);
  const [ready, setReady] = useState(false);
  const prev = useRef(0);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = rootRef.current?.closest(".section-reveal");
    if (!el) return;
    const sync = () => {
      if (el.classList.contains("is-in")) setReady(true);
    };
    sync();
    const mo = new MutationObserver(sync);
    mo.observe(el, { attributes: true, attributeFilter: ["class"] });
    return () => mo.disconnect();
  }, []);

  useEffect(() => {
    if (prev.current === slide) return;
    setLeaving(prev.current);
    prev.current = slide;
    const t = window.setTimeout(() => setLeaving(null), 560);
    return () => window.clearTimeout(t);
  }, [slide]);

  const onIndexChange = useCallback((i: number) => setSlide(i), []);

  if (!images.length && !hasCopy) return null;

  return (
    <SectionReveal
      as="section"
      variant="fade-up"
      className="magazine-section magazine-spread magazine-inset py-5 sm:py-6 lg:py-8"
      skeleton={<MagazineOverviewSkeleton />}
    >
      <MagazineSectionHeader
        eyebrow="Overview"
        className="mx-auto mb-6 max-w-[1400px] sm:mb-8"
      />
      <div
        ref={rootRef}
        className={`mx-auto grid max-w-[1400px] items-center gap-6 md:grid-cols-12 md:gap-8 lg:gap-10`}
      >
        {images.length ? (
          <div
            className={`magazine-reveal-media ${hasCopy ? "md:col-span-7" : "md:col-span-12"}`}
          >
            <MagazineStillCarousel
              images={images}
              className="w-full"
              frameClassName="aspect-[4/5] md:aspect-[16/10]"
              sizes="(max-width: 768px) 100vw, 75vw"
              onIndexChange={perImage ? onIndexChange : undefined}
            />
          </div>
        ) : null}
        {hasCopy ? (
          <div className="magazine-overview-copy magazine-reveal-text md:col-span-5 md:text-left">
            {copySlides.map((s, i) => (
              <div
                key={`overview-copy-${i}`}
                className={slideClass(i, slide, leaving, ready)}
                aria-hidden={i !== slide}
              >
                {s.heading ? (
                  <h2 className="font-serif text-[clamp(1.5rem,3.5vw,2.5rem)] font-normal leading-[1.1] tracking-tight text-ink">
                    {s.heading}
                  </h2>
                ) : null}
                {s.body ? (
                  <p
                    className={`${s.heading ? "mt-4" : ""} max-w-md text-[14px] leading-[1.75] text-ink/60 sm:text-[15px]`}
                  >
                    {s.body}
                  </p>
                ) : null}
              </div>
            ))}
          </div>
        ) : null}
      </div>
    </SectionReveal>
  );
}
