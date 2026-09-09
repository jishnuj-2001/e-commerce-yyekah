"use client";

import { MagazineStillCarousel } from "@/components/magazine-still-carousel";
import SectionReveal from "@/components/section-reveal";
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
  const images = overviewImages(section, fallbackImages)
    .slice(0, 6)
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
  if (!images.length && !title && !body) return null;
  const hasCopy = Boolean(title || body);

  return (
    <section className="magazine-section magazine-spread magazine-inset py-5 sm:py-6 lg:py-8">
      <div
        className={`mx-auto grid max-w-[1400px] items-center gap-6 lg:grid-cols-12 lg:gap-10`}
      >
        {hasCopy ? (
          <SectionReveal
            item
            variant="fade-left"
            className="lg:col-span-5"
          >
            {title ? (
              <h2 className="font-serif text-[clamp(1.5rem,3.5vw,2.5rem)] font-normal leading-[1.1] tracking-tight text-ink">
                {title}
              </h2>
            ) : null}
            {body ? (
              <p
                className={`${title ? "mt-4" : ""} max-w-md text-[14px] leading-[1.75] text-ink/60 sm:text-[15px]`}
              >
                {body}
              </p>
            ) : null}
          </SectionReveal>
        ) : null}
        {images.length ? (
          <SectionReveal
            item
            variant="fade-up"
            delay={120}
            className={hasCopy ? "lg:col-span-7" : "lg:col-span-12"}
          >
            <MagazineStillCarousel
              images={images}
              className="w-full"
              frameClassName="aspect-[4/5] md:aspect-[16/10]"
              sizes="(max-width: 768px) 100vw, 75vw"
            />
          </SectionReveal>
        ) : null}
      </div>
    </section>
  );
}
