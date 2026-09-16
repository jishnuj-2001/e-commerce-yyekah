"use client";

import SectionReveal from "@/components/section-reveal";
import { MagazineLooksMarquee } from "@/components/magazine-looks-marquee";
import { framesFromSection } from "@/components/magazine-portrait-collage";
import type { CollectionSection } from "@/lib/collections-api";
import {
  mediaHref,
  type MagazineLinkProduct,
} from "@/lib/magazine-shop-links";
import { MagazineSectionHeader } from "@/components/magazine-section-header";
import { MagazineLooksSkeleton } from "@/components/skeletons";
import {
  magazineBandHeading,
  magazineStillCaption,
} from "@/lib/magazine-band-copy";

export function CollectionStoriesBand({
  section,
  heading,
  lede,
  maxFrames,
  products = [],
  shopHref,
}: {
  section: CollectionSection;
  heading?: string;
  lede?: string;
  maxFrames?: number;
  products?: MagazineLinkProduct[];
  shopHref?: string;
}) {
  const title = magazineBandHeading(heading || section.title) || "Looks";
  const body = String(lede || section.body || "").trim();
  const ids = Array.isArray(section.productIds) ? section.productIds : [];
  const frames = framesFromSection(section)
    .slice(0, maxFrames && maxFrames > 0 ? maxFrames : 3)
    .filter((f) => f.imageUrl)
    .map((f, i) => ({
      imageUrl: f.imageUrl,
      videoUrl: undefined as string | undefined,
      href: mediaHref(products, i, f.productId || ids[i], shopHref),
      caption: magazineStillCaption(f.caption),
    }));
  if (!frames.length && !body && !title) return null;

  return (
    <SectionReveal
      as="section"
      variant="fade-up"
      className="magazine-section magazine-looks magazine-inset py-5 sm:py-6 lg:py-8"
      skeleton={<MagazineLooksSkeleton />}
    >
      {title || body ? (
        <MagazineSectionHeader
          eyebrow={title}
          body={body}
          className="magazine-reveal-text mx-auto mb-6 max-w-[1400px] sm:mb-8"
        />
      ) : null}
      <MagazineLooksMarquee frames={frames} />
    </SectionReveal>
  );
}
