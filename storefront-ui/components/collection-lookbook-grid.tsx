"use client";

import { MagazineMedia } from "@/components/magazine-media";
import { MagazineSectionHeader } from "@/components/magazine-section-header";
import SectionReveal from "@/components/section-reveal";
import { framesFromSection } from "@/components/magazine-portrait-collage";
import type { CollectionSection } from "@/lib/collections-api";

const TILTS = [-5.5, 3.8, -2.6, 4.4, -4.2, 2.9];

export function CollectionLookbookGrid({
  section,
}: {
  section: CollectionSection;
  products?: { id: string; name: string; images: string[] }[];
}) {
  const gallery = (Array.isArray(section.galleryUrls) ? section.galleryUrls : [])
    .map((u) => String(u || "").trim())
    .filter(Boolean)
    .map((imageUrl) => ({
      imageUrl,
      videoUrl: undefined as string | undefined,
      href: undefined as string | undefined,
      caption: undefined as string | undefined,
    }));
  const frames = (
    gallery.length ? gallery : framesFromSection(section, [], 6)
  )
    .slice(0, 6)
    .map((f) => ({ ...f, videoUrl: undefined, href: undefined, caption: undefined }));
  if (!frames.length) return null;
  const title = String(section.title || "").trim() || "Lookbook";

  return (
    <SectionReveal
      as="section"
      variant="fade-up"
      className="magazine-section px-4 py-8 sm:px-6 sm:py-10 md:px-10 lg:px-12"
    >
      <MagazineSectionHeader eyebrow={title} className="mb-6 sm:mb-10" />
      <div className="lookbook-mobile-stack mx-auto flex max-w-[1100px] flex-col items-center gap-7 sm:grid sm:grid-cols-2 sm:items-end sm:gap-x-8 sm:gap-y-12 md:grid-cols-3">
        {frames.map((f, i) => {
          const lift = i % 3 === 1 ? 18 : i % 3 === 2 ? -10 : 0;
          const nudge = i % 2 === 0 ? -10 : 12;
          return (
          <figure
            key={`${f.imageUrl}-${i}`}
            className="lookbook-polaroid w-[min(78%,18.5rem)] bg-white p-1.5 pb-6 shadow-[0_8px_20px_rgba(10,10,10,0.1)] sm:w-auto sm:p-2 sm:pb-9"
            style={{
              ["--look-tilt" as string]: `${TILTS[i % TILTS.length]}deg`,
              ["--look-lift" as string]: `${lift}px`,
              ["--look-nudge" as string]: `${nudge}px`,
            }}
          >
            <MagazineMedia
              imageUrl={f.imageUrl}
              className="aspect-[4/5] w-full"
              sizes="(max-width: 639px) 78vw, 30vw"
              kenBurns={false}
            />
          </figure>
          );
        })}
      </div>
    </SectionReveal>
  );
}
