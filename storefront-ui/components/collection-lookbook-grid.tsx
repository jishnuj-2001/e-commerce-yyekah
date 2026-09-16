"use client";

import Link from "next/link";
import { MagazineMedia } from "@/components/magazine-media";
import SectionReveal from "@/components/section-reveal";
import { framesFromSection } from "@/components/magazine-portrait-collage";
import type { CollectionSection } from "@/lib/collections-api";
import {
  itemReveal,
  mediaHref,
  productCaption,
  type MagazineLinkProduct,
} from "@/lib/magazine-shop-links";

const TILTS = [-0.4, 0.35, -0.3, 0.4, -0.35, 0.3];

export function CollectionLookbookGrid({
  section,
  fallbackImages = [],
  products = [],
  shopHref,
}: {
  section: CollectionSection;
  fallbackImages?: string[];
  products?: MagazineLinkProduct[];
  shopHref?: string;
}) {
  const ids = Array.isArray(section.productIds) ? section.productIds : [];
  const gallery = (Array.isArray(section.galleryUrls) ? section.galleryUrls : [])
    .map((u) => String(u || "").trim())
    .filter(Boolean)
    .map((imageUrl) => ({
      imageUrl,
      videoUrl: undefined as string | undefined,
      href: undefined as string | undefined,
      caption: undefined as string | undefined,
    }));
  const extras = fallbackImages
    .map((u) => String(u || "").trim())
    .filter(Boolean)
    .map((imageUrl) => ({ imageUrl }));
  const frames = (
    gallery.length ? gallery : framesFromSection(section, extras, 6)
  )
    .slice(0, 6)
    .map((f, i) => {
      const explicit = ids[i] || ("productId" in f ? f.productId : undefined);
      return {
        ...f,
        videoUrl: undefined,
        href: mediaHref(products, i, explicit, shopHref),
        caption: productCaption(products, i, explicit),
      };
    });
  if (!frames.length) return null;

  return (
    <section className="magazine-section magazine-spread magazine-inset py-5 sm:py-6 lg:py-8">
      <div className="mx-auto grid max-w-[1400px] grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 md:grid-cols-3">
        {frames.map((f, i) => {
          const lift = i % 3 === 1 ? 10 : i % 3 === 2 ? -6 : 0;
          const media = (
            <MagazineMedia
              imageUrl={f.imageUrl}
              className="aspect-[4/5] w-full"
              sizes="(max-width: 639px) 92vw, 30vw"
              kenBurns={false}
            />
          );
          return (
            <SectionReveal
              key={`${f.imageUrl}-${i}`}
              item
              variant={itemReveal(i)}
              delay={i * 70}
            >
              <figure
                className="lookbook-frame w-full overflow-hidden"
                style={{
                  ["--look-tilt" as string]: `${TILTS[i % TILTS.length]}deg`,
                  ["--look-lift" as string]: `${lift}px`,
                  ["--look-nudge" as string]: "0px",
                }}
              >
                {f.href ? (
                  <Link
                    href={f.href}
                    className="block"
                    aria-label={f.caption || "View piece"}
                  >
                    {media}
                  </Link>
                ) : (
                  media
                )}
              </figure>
            </SectionReveal>
          );
        })}
      </div>
    </section>
  );
}
