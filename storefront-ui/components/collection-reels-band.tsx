"use client";

import { useLayoutEffect, useRef } from "react";
import { MagazineMedia } from "@/components/magazine-media";
import { MagazineSectionHeader } from "@/components/magazine-section-header";
import SectionReveal from "@/components/section-reveal";
import { framesFromSection } from "@/components/magazine-portrait-collage";
import type { CollectionSection } from "@/lib/collections-api";

function framesTitle(raw: string) {
  const t = raw.trim();
  if (!t || /^(frames?|reels?|in motion|natural|loom)$/i.test(t)) {
    return "Frames";
  }
  return t;
}

/** 9:16 row of portraits, or 16:9 column of landscapes. */
export function framesVideoLayout(
  section: CollectionSection,
): "row-9-16" | "stack-16-9" {
  const aspect = String(section.aspect || "");
  const orientation = String(section.orientation || "");
  if (aspect === "16/9" || orientation === "stack") return "stack-16-9";
  return "row-9-16";
}

export function CollectionReelsBand({
  section,
}: {
  section: CollectionSection;
  productHref?: string | null;
}) {
  const frames = framesFromSection(section);
  const railRef = useRef<HTMLDivElement>(null);
  const title = framesTitle(String(section.title || ""));
  const layout = framesVideoLayout(section);
  const portrait = layout === "row-9-16";

  useLayoutEffect(() => {
    if (!portrait) return;
    const rail = railRef.current;
    if (!rail || frames.length < 2) return;
    const center = () => {
      const kids = Array.from(rail.children) as HTMLElement[];
      if (kids.length < 2) return;
      const mid = kids[Math.floor(kids.length / 2)];
      const left = mid.offsetLeft - (rail.clientWidth - mid.clientWidth) / 2;
      rail.scrollLeft = Math.max(0, left);
    };
    center();
    const id = requestAnimationFrame(center);
    return () => cancelAnimationFrame(id);
  }, [frames.length, portrait]);

  if (!frames.length) return null;

  return (
    <SectionReveal
      as="section"
      variant="fade-up"
      className="magazine-section px-4 py-8 sm:px-6 sm:py-10 md:px-10 lg:px-12 lg:py-16"
    >
      <MagazineSectionHeader eyebrow={title} className="mb-5 sm:mb-8" />
      {portrait ? (
        <>
          <div
            ref={railRef}
            className="magazine-frames-rail -mx-4 flex snap-x snap-mandatory gap-1 overflow-x-auto overscroll-x-contain px-0 sm:hidden"
          >
            {frames.map((f, i) => (
              <div
                key={`${f.videoUrl || f.imageUrl}-${i}`}
                className="aspect-[9/16] w-[54vw] min-w-[54vw] max-w-[16rem] shrink-0 snap-center overflow-hidden bg-ink/5"
              >
                <MagazineMedia
                  imageUrl={f.imageUrl}
                  videoUrl={f.videoUrl}
                  className="h-full w-full"
                  sizes="54vw"
                  kenBurns={false}
                />
              </div>
            ))}
          </div>
          <div className="mx-auto hidden w-full max-w-[980px] grid-cols-3 gap-2 sm:grid">
            {frames.map((f, i) => (
              <div
                key={`${f.videoUrl || f.imageUrl}-${i}`}
                className="aspect-[9/16] min-w-0 overflow-hidden bg-ink/5"
              >
                <MagazineMedia
                  imageUrl={f.imageUrl}
                  videoUrl={f.videoUrl}
                  className="h-full w-full"
                  sizes="(max-width: 768px) 33vw, 28vw"
                  kenBurns={false}
                />
              </div>
            ))}
          </div>
        </>
      ) : (
        <div className="mx-auto flex w-full max-w-[920px] flex-col gap-1 sm:gap-2">
          {frames.map((f, i) => (
            <div
              key={`${f.videoUrl || f.imageUrl}-${i}`}
              className="aspect-video overflow-hidden bg-ink/5"
            >
              <MagazineMedia
                imageUrl={f.imageUrl}
                videoUrl={f.videoUrl}
                className="h-full w-full"
                sizes="(max-width: 768px) 100vw, 920px"
                kenBurns={false}
              />
            </div>
          ))}
        </div>
      )}
    </SectionReveal>
  );
}
