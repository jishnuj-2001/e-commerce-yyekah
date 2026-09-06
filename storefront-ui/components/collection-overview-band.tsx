"use client";

import { MagazineStillCarousel } from "@/components/magazine-still-carousel";
import SectionReveal from "@/components/section-reveal";
import type { CollectionSection } from "@/lib/collections-api";

function overviewImages(section: CollectionSection, fallbacks: string[]) {
  const gallery = (Array.isArray(section.galleryUrls) ? section.galleryUrls : [])
    .map((u) => String(u || "").trim())
    .filter(Boolean);
  if (gallery.length) return gallery;
  const single = String(section.imageUrl || "").trim();
  if (single) return [single];
  return fallbacks.filter(Boolean);
}

export function CollectionOverviewBand({
  section,
  fallbackImages = [],
}: {
  section: CollectionSection;
  fallbackImages?: string[];
}) {
  const images = overviewImages(section, fallbackImages)
    .slice(0, 6)
    .map((imageUrl) => ({ imageUrl }));
  const title = String(section.title || "").trim();
  const body = String(section.body || "").trim();
  if (!images.length && !title && !body) return null;

  return (
    <SectionReveal
      as="section"
      variant="fade-up"
      className="magazine-section px-4 py-8 sm:px-6 sm:py-12 md:px-10 lg:px-12 lg:py-20"
    >
      <div className="mx-auto grid max-w-[1400px] items-center gap-8 lg:grid-cols-12 lg:gap-16">
        <div className="lg:col-span-5">
          {title ? (
            <h2 className="font-serif text-[clamp(1.75rem,4.5vw,3.25rem)] font-normal leading-[1.08] tracking-tight text-ink">
              {title}
            </h2>
          ) : null}
          {body ? (
            <p className="mt-4 max-w-md text-[14px] leading-[1.75] text-ink/60 sm:mt-6 sm:text-[15px]">
              {body}
            </p>
          ) : null}
        </div>
        {images.length ? (
          <div className="lg:col-span-7">
            <MagazineStillCarousel
              images={images}
              className="mx-auto w-[min(62%,240px)] sm:w-[min(56%,380px)] lg:ml-auto lg:mr-0 lg:w-[min(72%,440px)]"
              frameClassName="aspect-[4/5]"
              sizes="(max-width: 1024px) 70vw, 440px"
            />
          </div>
        ) : null}
      </div>
    </SectionReveal>
  );
}
