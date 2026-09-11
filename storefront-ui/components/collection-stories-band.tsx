"use client";

import Link from "next/link";
import { MagazineStillCarousel } from "@/components/magazine-still-carousel";
import { MagazineMedia } from "@/components/magazine-media";
import SectionReveal from "@/components/section-reveal";
import { framesFromSection } from "@/components/magazine-portrait-collage";
import { MagazinePhoneMarquee } from "@/components/magazine-phone-marquee";
import type { CollectionSection } from "@/lib/collections-api";
import {
  mediaHref,
  type MagazineLinkProduct,
} from "@/lib/magazine-shop-links";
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
  const title = magazineBandHeading(heading || section.title);
  const body = String(lede || section.body || "").trim();
  const ids = Array.isArray(section.productIds) ? section.productIds : [];
  const frames = framesFromSection(section)
    .slice(0, maxFrames && maxFrames > 0 ? maxFrames : 3)
    .map((f, i) => ({
      imageUrl: f.imageUrl,
      videoUrl: undefined as string | undefined,
      href: mediaHref(
        products,
        i,
        f.productId || ids[i],
        shopHref,
      ),
      caption: magazineStillCaption(f.caption),
    }));
  if (!frames.length && !body && !title) return null;

  return (
    <SectionReveal
      as="section"
      variant="fade-up"
      className="magazine-section magazine-spread magazine-inset py-5 sm:py-6 lg:py-8"
    >
      {title || body ? (
        <div className="magazine-reveal-text mx-auto mb-5 max-w-[42rem]">
          {title ? (
            <h2 className="font-serif text-[clamp(1.5rem,3.5vw,2.5rem)] font-normal leading-[1.1] tracking-tight text-ink">
              {title}
            </h2>
          ) : null}
          {body ? (
            <p
              className={`${title ? "mt-4" : ""} text-[14px] leading-[1.75] text-ink/60 sm:text-[15px]`}
            >
              {body}
            </p>
          ) : null}
        </div>
      ) : null}
      {frames.length === 1 ? (
        <div className="magazine-reveal-media mx-auto w-full max-w-[520px]">
          <MagazineStillCarousel
            images={frames}
            className="w-full"
            frameClassName="aspect-[4/5]"
            sizes="(max-width: 640px) 92vw, 520px"
          />
        </div>
      ) : frames.length ? (
        <div
          className={`magazine-reveal-media -mx-4 sm:mx-auto sm:grid sm:w-full sm:max-w-[1400px] sm:overflow-visible ${
            frames.length >= 4
              ? "sm:grid-cols-4"
              : frames.length === 3
                ? "sm:grid-cols-3"
                : "sm:grid-cols-2"
          }`}
        >
          <MagazinePhoneMarquee>
            {frames.map((f, i) => (
              <div
                key={`${f.imageUrl}-${i}`}
                className="magazine-phone-marquee__frame w-[58vw] min-w-[58vw] max-w-[16rem] shrink-0 sm:w-auto sm:min-w-0 sm:max-w-none"
              >
                <LookStill
                  frame={f}
                  sizes="(max-width: 639px) 58vw, 30vw"
                />
              </div>
            ))}
          </MagazinePhoneMarquee>
        </div>
      ) : null}
    </SectionReveal>
  );
}

function LookStill({
  frame,
  sizes,
}: {
  frame: { imageUrl: string; href?: string; caption?: string };
  sizes: string;
}) {
  const media = (
    <MagazineMedia
      imageUrl={frame.imageUrl}
      className="aspect-[4/5] w-full"
      sizes={sizes}
      kenBurns={false}
    />
  );
  const inner = (
    <>
      {media}
      {frame.caption ? (
        <span className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-ink/60 to-transparent px-3 pb-3 pt-10 text-[11px] text-white">
          {frame.caption}
        </span>
      ) : null}
    </>
  );
  if (frame.href) {
    return (
      <Link
        href={frame.href}
        className="group relative block overflow-hidden bg-ink/5 tile-route-hit"
        aria-label={frame.caption || "View piece"}
      >
        {inner}
      </Link>
    );
  }
  return <div className="relative overflow-hidden bg-ink/5">{inner}</div>;
}
