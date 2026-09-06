"use client";

import { MagazineStillCarousel } from "@/components/magazine-still-carousel";
import { MagazineSectionHeader } from "@/components/magazine-section-header";
import { framesFromSection } from "@/components/magazine-portrait-collage";
import SectionReveal from "@/components/section-reveal";
import type { CollectionSection } from "@/lib/collections-api";

function looksTitle(raw: string) {
  const t = raw.trim();
  if (!t || /^frames?$/i.test(t) || /^on camera$/i.test(t)) return "Looks";
  return t;
}

export function CollectionStoriesBand({
  section,
  heading,
  lede,
}: {
  section: CollectionSection;
  heading?: string;
  lede?: string;
}) {
  const frames = framesFromSection(section).map((f) => ({
    imageUrl: f.imageUrl,
    videoUrl: undefined,
  }));
  const eyebrow = looksTitle(String(section.title || ""));
  const title = String(heading || "").trim();
  const body = String(section.body || lede || "").trim();
  if (!frames.length && !title && !body) return null;

  return (
    <SectionReveal
      as="section"
      variant="fade-up"
      className="magazine-section px-4 py-8 sm:px-6 sm:py-12 md:px-10 lg:px-12 lg:py-20"
    >
      <div className="mx-auto grid max-w-[1400px] items-center gap-8 lg:grid-cols-12 lg:gap-16">
        <div className="lg:col-span-5">
          <MagazineSectionHeader
            eyebrow={eyebrow}
            title={title}
            body={body}
          />
        </div>
        {frames.length ? (
          <div className="lg:col-span-7">
            <MagazineStillCarousel
              images={frames}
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
