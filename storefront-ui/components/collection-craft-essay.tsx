"use client";

import { MagazineMedia } from "@/components/magazine-media";
import SectionReveal from "@/components/section-reveal";
import type { CollectionSection } from "@/lib/collections-api";

export function CollectionCraftEssay({
  section,
}: {
  section: CollectionSection;
}) {
  const title = String(section.title || "").trim();
  const body = String(section.body || "").trim();
  const cards = Array.isArray(section.cards) ? section.cards : [];
  const still =
    String(section.imageUrl || "").trim() ||
    String(cards[0]?.imageUrl || "").trim();
  const video =
    String(section.videoUrl || "").trim() ||
    String((cards[0] as { videoUrl?: string } | undefined)?.videoUrl || "");
  if (!title && !body && !still && !video) return null;

  return (
    <SectionReveal
      as="section"
      variant="fade-up"
      className="magazine-section px-4 py-16 sm:px-6 md:px-10 lg:px-12 lg:py-24"
    >
      <div className="mx-auto grid max-w-[1200px] items-start gap-10 lg:grid-cols-12 lg:gap-16">
        <div className="lg:col-span-6">
          <MagazineMedia
            videoUrl={video}
            imageUrl={still}
            className="aspect-[4/5] w-full"
            sizes="(max-width: 1024px) 100vw, 50vw"
          />
        </div>
        <div className="lg:col-span-6 lg:pt-8">
          <p className="text-[10px] uppercase tracking-[0.32em] text-ink/40">
            Craft
          </p>
          {title ? (
            <h2 className="mt-4 font-serif text-[clamp(2rem,5vw,3.25rem)] font-normal leading-[1.08] tracking-tight text-ink">
              {title}
            </h2>
          ) : null}
          {body ? (
            <p className="mt-6 max-w-md whitespace-pre-line text-[15px] leading-[1.75] text-ink/60">
              {body}
            </p>
          ) : null}
          {cards.slice(1).map((c, i) =>
            c.title || c.body ? (
              <div key={`${c.title}-${i}`} className="mt-8 max-w-md">
                {c.title ? (
                  <p className="text-[11px] uppercase tracking-[0.18em] text-ink">
                    {c.title}
                  </p>
                ) : null}
                {c.body ? (
                  <p className="mt-2 text-sm leading-relaxed text-ink/55">
                    {c.body}
                  </p>
                ) : null}
              </div>
            ) : null,
          )}
        </div>
      </div>
    </SectionReveal>
  );
}
