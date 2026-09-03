"use client";

import { useEffect, useRef, useState } from "react";
import { FadeImage } from "@/components/fade-image";
import SectionReveal from "@/components/section-reveal";
import type { CollectionSection } from "@/lib/collections-api";

function revealVariant(
  section: CollectionSection,
): "rise" | "fade" | "fade-up" | "slide" | "fade-down" | "fade-left" | "fade-right" | undefined {
  const r = String(section.reveal || "fade-up");
  if (r === "none") return undefined;
  if (r === "fade") return "fade";
  if (r === "fade-down") return "fade-down";
  if (r === "fade-left") return "fade-left";
  if (r === "fade-right") return "fade-right";
  if (r === "slide") return "slide";
  if (r === "fade-up") return "fade-up";
  return "rise";
}

function overviewImages(section: CollectionSection, fallbacks: string[]) {
  const gallery = (Array.isArray(section.galleryUrls) ? section.galleryUrls : [])
    .map((u) => String(u || "").trim())
    .filter(Boolean);
  if (gallery.length) return gallery;
  const single = String(section.imageUrl || "").trim();
  if (single) return [single];
  return fallbacks.filter(Boolean);
}

export function CollectionOverviewBand({
  section,
  fallbackImages = [],
}: {
  section: CollectionSection;
  fallbackImages?: string[];
}) {
  const images = overviewImages(section, fallbackImages);
  const title = String(section.title || "").trim();
  const body = String(section.body || "").trim();
  const [index, setIndex] = useState(0);
  const [leaving, setLeaving] = useState<number | null>(null);
  const [reduce, setReduce] = useState(false);
  const prev = useRef(0);

  useEffect(() => {
    setReduce(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }, []);

  useEffect(() => {
    if (prev.current === index) return;
    setLeaving(prev.current);
    prev.current = index;
    const t = window.setTimeout(() => setLeaving(null), 620);
    return () => window.clearTimeout(t);
  }, [index]);

  useEffect(() => {
    if (reduce || images.length < 2) return;
    const t = window.setInterval(() => {
      setIndex((i) => (i + 1) % images.length);
    }, 4600);
    return () => window.clearInterval(t);
  }, [images.length, reduce]);

  if (!images.length && !title && !body) return null;

  const variant = revealVariant(section);

  return (
    <SectionReveal
      as="section"
      variant={variant || "fade"}
      className="magazine-section magazine-band magazine-overview"
    >
      <div className="magazine-overview-frame">
        {images.length ? (
          <div className="magazine-overview-stage">
            {images.map((src, i) => {
              const enter = i === index;
              const leave = leaving != null && i === leaving;
              return (
                <div
                  key={`${src}-${i}`}
                  className={`magazine-overview-slide ${
                    enter ? "is-enter" : leave ? "is-leave" : "is-wait"
                  }`}
                  aria-hidden={!enter}
                >
                  <FadeImage
                    src={src}
                    alt=""
                    fill
                    className="object-cover"
                    sizes="(max-width:768px) 92vw, 75vw"
                  />
                </div>
              );
            })}
          </div>
        ) : (
          <div className="magazine-overview-stage magazine-overview-stage--empty" />
        )}

        {title || body ? (
          <div className="magazine-overview-copy liquid-glass-ink">
            {title ? (
              <h2 className="font-serif text-[clamp(1.35rem,3.2vw,2.15rem)] font-normal tracking-tight text-white">
                {title}
              </h2>
            ) : null}
            {body ? (
              <p className={`text-[13px] leading-relaxed text-white/78 sm:text-[14px] ${title ? "mt-2.5" : ""}`}>
                {body}
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
    </SectionReveal>
  );
}
