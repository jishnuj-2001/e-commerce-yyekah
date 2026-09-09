"use client";

import Link from "next/link";
import { MagazineMedia } from "@/components/magazine-media";
import SectionReveal from "@/components/section-reveal";
import type { CollectionSection } from "@/lib/collections-api";

export type CollageFrame = {
  imageUrl: string;
  videoUrl?: string;
  href?: string;
  caption?: string;
  productId?: string;
};

const MAX = 3;

export function framesFromSection(
  section: CollectionSection,
  extras: CollageFrame[] = [],
  max = MAX,
): CollageFrame[] {
  const cards = Array.isArray(section.cards) ? section.cards : [];
  const fromCards = cards
    .map((c) => ({
      imageUrl: String(c.imageUrl || "").trim(),
      videoUrl: String((c as { videoUrl?: string }).videoUrl || "").trim(),
      caption: String(c.title || "").trim(),
      productId: String((c as { productId?: string }).productId || "").trim(),
    }))
    .filter((f) => f.imageUrl || f.videoUrl);
  const gallery = (Array.isArray(section.galleryUrls) ? section.galleryUrls : [])
    .map((u) => String(u || "").trim())
    .filter(Boolean)
    .map((imageUrl) => ({ imageUrl, videoUrl: undefined as string | undefined }));
  const hero = String(section.imageUrl || "").trim();
  const video = String(section.videoUrl || "").trim();
  const fromHero =
    hero || video ? [{ imageUrl: hero, videoUrl: video }] : [];
  const merged: CollageFrame[] = [];
  const seen = new Set<string>();
  for (const f of [...fromCards, ...fromHero, ...gallery, ...extras]) {
    const key = `${f.videoUrl || ""}|${f.imageUrl || ""}`;
    if (!key.replace("|", "") || seen.has(key)) continue;
    seen.add(key);
    merged.push(f);
    if (merged.length >= max) break;
  }
  return merged;
}

function Cell({
  frame,
  preferVideo,
  className = "",
  sizes,
}: {
  frame: CollageFrame;
  preferVideo: boolean;
  className?: string;
  sizes: string;
}) {
  const media = (
    <MagazineMedia
      imageUrl={frame.imageUrl}
      videoUrl={preferVideo ? frame.videoUrl : undefined}
      className="h-full w-full"
      sizes={sizes}
      kenBurns={!preferVideo}
    />
  );
  const inner = frame.href ? (
    <Link href={frame.href} className="group relative block h-full w-full">
      {media}
      {frame.caption ? (
        <span className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-ink/50 to-transparent px-2 py-2 text-[10px] uppercase tracking-[0.14em] text-white opacity-0 transition group-hover:opacity-100 sm:px-3 sm:py-3 sm:text-[11px]">
          {frame.caption}
        </span>
      ) : null}
    </Link>
  ) : (
    <div className="relative h-full w-full">{media}</div>
  );
  return <div className={`min-h-0 min-w-0 overflow-hidden ${className}`}>{inner}</div>;
}

/** Up to 3 mixed crops (4:5, 1:1, landscape) that tile into one rectangle. */
export function MagazineRectCollage({
  title,
  frames,
  preferVideo = false,
}: {
  title?: string;
  frames: CollageFrame[];
  preferVideo?: boolean;
}) {
  const list = frames.slice(0, MAX).filter((f) => f.imageUrl || f.videoUrl);
  if (!list.length) return null;
  const heading = String(title || "").trim();
  const n = list.length;
  const sizes = "(max-width: 768px) 50vw, 40vw";

  return (
    <SectionReveal
      as="section"
      variant="fade-up"
      className="magazine-section px-4 py-8 sm:px-6 sm:py-10 md:px-10 lg:px-12 lg:py-16"
    >
      {heading ? (
        <p className="mb-4 text-[10px] uppercase tracking-[0.32em] text-ink/40 sm:mb-8">
          {heading}
        </p>
      ) : null}

      {n === 1 ? (
        <div className="mx-auto aspect-[4/5] w-full max-w-[220px] sm:max-w-[380px]">
          <Cell frame={list[0]} preferVideo={preferVideo} className="h-full" sizes={sizes} />
        </div>
      ) : null}

      {n === 2 ? (
        <div className="mx-auto grid aspect-[9/5] w-full max-w-[920px] grid-cols-[4fr_5fr] gap-0.5 sm:gap-2">
          <Cell frame={list[0]} preferVideo={preferVideo} className="h-full" sizes={sizes} />
          <Cell frame={list[1]} preferVideo={preferVideo} className="h-full" sizes={sizes} />
        </div>
      ) : null}

      {n >= 3 ? (
        <div className="mx-auto grid aspect-[8/5] w-full max-w-[980px] grid-cols-[5fr_8fr] grid-rows-[8fr_5fr] gap-0.5 sm:gap-2">
          <Cell
            frame={list[0]}
            preferVideo={preferVideo}
            className="row-span-2 h-full"
            sizes="(max-width: 768px) 50vw, 45vw"
          />
          <Cell frame={list[1]} preferVideo={preferVideo} className="h-full" sizes="(max-width: 768px) 50vw, 28vw" />
          <Cell frame={list[2]} preferVideo={preferVideo} className="h-full" sizes="(max-width: 768px) 50vw, 28vw" />
        </div>
      ) : null}
    </SectionReveal>
  );
}
