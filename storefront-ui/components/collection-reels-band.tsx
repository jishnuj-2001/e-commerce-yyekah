"use client";

import Link from "next/link";
import { MagazineMedia } from "@/components/magazine-media";
import SectionReveal from "@/components/section-reveal";
import {
  framesFromSection,
  type CollageFrame,
} from "@/components/magazine-portrait-collage";
import { MagazinePhoneMarquee } from "@/components/magazine-phone-marquee";
import type { CollectionSection } from "@/lib/collections-api";
import { itemReveal, mediaHref } from "@/lib/magazine-shop-links";

export const FRAMES_MAX = 4;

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
  const caption =
    String(frame.caption || "").trim() || String(product?.name || "").trim();
  return { ...frame, href, caption, productId: product?.id || explicit };
}

function FrameTile({
  frame,
  sizes,
  preload,
}: {
  frame: CollageFrame;
  sizes: string;
  preload?: "none" | "metadata" | "auto";
}) {
  const media = (
    <MagazineMedia
      imageUrl={frame.imageUrl}
      videoUrl={frame.videoUrl}
      className="h-full w-full"
      sizes={sizes}
      kenBurns={false}
      preload={preload}
    />
  );
  const label = frame.caption || "View piece";
  const inner = (
    <>
      {media}
      {frame.caption ? (
        <span className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-ink/65 to-transparent px-2.5 pb-2.5 pt-8 text-[11px] leading-snug text-white sm:px-3 sm:pb-3">
          {frame.caption}
        </span>
      ) : null}
    </>
  );

  if (frame.href) {
    return (
      <Link
        href={frame.href}
        className="group relative block aspect-[9/16] min-w-0 overflow-hidden bg-ink/5 tile-route-hit"
        aria-label={label}
      >
        {inner}
      </Link>
    );
  }

  return (
    <div className="relative aspect-[9/16] min-w-0 overflow-hidden bg-ink/5">
      {inner}
    </div>
  );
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

  const desktopCols =
    frames.length >= 4
      ? "sm:grid-cols-4"
      : frames.length === 3
        ? "sm:grid-cols-3"
        : frames.length === 2
          ? "sm:grid-cols-2"
          : "sm:grid-cols-1";

  return (
    <section className="magazine-section magazine-spread magazine-inset py-5 sm:py-6 lg:py-8">
      <div
        className={`-mx-4 sm:mx-auto sm:grid sm:w-full sm:max-w-[1400px] sm:overflow-visible ${desktopCols}`}
      >
        <MagazinePhoneMarquee reverse>
          {frames.map((f, i) => (
            <div
              key={`${f.videoUrl || f.imageUrl}-${i}`}
              className="magazine-phone-marquee__frame w-[42vw] min-w-[42vw] max-w-[12.5rem] shrink-0 sm:w-auto sm:min-w-0 sm:max-w-none"
            >
              <SectionReveal
                item
                variant={itemReveal(i)}
                delay={i * 80}
                className="block w-full"
              >
                <FrameTile
                  frame={f}
                  sizes="(max-width: 639px) 42vw, 24vw"
                  preload={i < 2 ? "auto" : "metadata"}
                />
              </SectionReveal>
            </div>
          ))}
        </MagazinePhoneMarquee>
      </div>
    </section>
  );
}
