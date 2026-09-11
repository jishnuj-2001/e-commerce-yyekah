"use client";

import SectionReveal from "@/components/section-reveal";
import { MagazineFramesLock } from "@/components/magazine-frames-lock";
import {
  framesFromSection,
  type CollageFrame,
} from "@/components/magazine-portrait-collage";
import type { CollectionSection } from "@/lib/collections-api";
import { mediaHref } from "@/lib/magazine-shop-links";
import { MagazineSectionHeader } from "@/components/magazine-section-header";
import { MagazineFramesSkeleton } from "@/components/skeletons";
import {
  magazineBandHeading,
  magazineStillCaption,
} from "@/lib/magazine-band-copy";

export const FRAMES_MAX = 3;

type FrameProduct = { id: string; name: string };

function resolveFrame(
  frame: CollageFrame,
  index: number,
  products: FrameProduct[],
  shopHref?: string,
): CollageFrame {
  const explicit = String(frame.productId || "").trim();
  const fallback = products[index];
  const product =
    (explicit && products.find((p) => p.id === explicit)) || fallback || null;
  const href =
    (product ? `/product/${product.id}` : "") ||
    mediaHref(products, index, explicit, shopHref);
  const caption = magazineStillCaption(
    String(frame.caption || "").trim() || String(product?.name || "").trim(),
  );
  return { ...frame, href, caption, productId: product?.id || explicit };
}

export function CollectionReelsBand({
  section,
  products = [],
  shopHref,
}: {
  section: CollectionSection;
  products?: FrameProduct[];
  shopHref?: string;
}) {
  const frames = framesFromSection(section, [], FRAMES_MAX)
    .filter((f) => f.imageUrl || f.videoUrl)
    .map((f, i) => resolveFrame(f, i, products, shopHref));

  if (!frames.length) return null;
  const title = magazineBandHeading(section.title) || "Frames";

  return (
    <SectionReveal
      as="section"
      variant="fade-up"
      className="magazine-section magazine-frames magazine-inset py-5 sm:py-6 lg:py-8"
      skeleton={<MagazineFramesSkeleton />}
    >
      <MagazineSectionHeader
        eyebrow={title}
        className="mx-auto mb-6 max-w-[1400px] sm:mb-8"
      />
      <MagazineFramesLock frames={frames} />
    </SectionReveal>
  );
}
