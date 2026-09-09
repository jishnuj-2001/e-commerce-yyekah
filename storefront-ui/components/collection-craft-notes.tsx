"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { FadeImage } from "@/components/fade-image";
import SectionReveal from "@/components/section-reveal";
import type { CollectionSection } from "@/lib/collections-api";
import {
  mediaHref,
  productCaption,
  type MagazineLinkProduct,
} from "@/lib/magazine-shop-links";
import { usePlayAfterReveal } from "@/lib/play-after-reveal";

function slideClass(i: number, active: number, leaving: number | null) {
  if (i === active) return "magazine-craft-slide is-enter";
  if (leaving != null && i === leaving) return "magazine-craft-slide is-leave";
  return "magazine-craft-slide is-wait";
}

export function CollectionCraftNotes({
  section,
  products = [],
  shopHref,
}: {
  section: CollectionSection;
  products?: MagazineLinkProduct[];
  shopHref?: string;
}) {
  const extras = [
    String(section.imageUrl || "").trim(),
    ...(Array.isArray(section.galleryUrls) ? section.galleryUrls : []).map((u) =>
      String(u || "").trim(),
    ),
  ].filter(Boolean);
  const rawCards = (Array.isArray(section.cards) ? section.cards : [])
    .map((c, i) => ({
      ...c,
      imageUrl:
        String(c.imageUrl || "").trim() || extras[i] || extras[0] || "",
    }))
    .filter(
      (c) =>
        String(c.imageUrl || "").trim() ||
        String(c.title || "").trim() ||
        String(c.body || "").trim(),
    );
  const authoredSlides = (Array.isArray(section.textSlides) ? section.textSlides : [])
    .map((s) => ({
      heading: String(s.heading || "").trim(),
      body: String(s.body || "").trim(),
    }))
    .filter((s) => s.heading || s.body);
  const cards = rawCards.map((c, i) => ({
    ...c,
    title: String(c.title || "").trim() || String(authoredSlides[i]?.heading || "").trim(),
    body: String(c.body || "").trim() || String(authoredSlides[i]?.body || "").trim(),
  }));
  const slides =
    authoredSlides.length > 0
      ? authoredSlides
      : cards
          .map((c) => ({
            heading: String(c.title || "").trim(),
            body: String(c.body || "").trim(),
          }))
          .filter((s) => s.heading || s.body);
  const [index, setIndex] = useState(0);
  const [leaving, setLeaving] = useState<number | null>(null);
  const [reduce, setReduce] = useState(false);
  const [paused, setPaused] = useState(false);
  const prev = useRef(0);
  const dragX = useRef<number | null>(null);
  const dragged = useRef(false);
  const rootRef = useRef<HTMLElement>(null);
  const play = usePlayAfterReveal(rootRef);
  const cycle = Math.max(cards.length, slides.length, 1);

  useEffect(() => {
    setReduce(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }, []);

  useEffect(() => {
    if (prev.current === index) return;
    setLeaving(prev.current);
    prev.current = index;
    const t = window.setTimeout(() => setLeaving(null), 500);
    return () => window.clearTimeout(t);
  }, [index]);

  const go = useCallback(
    (next: number) => {
      if (cycle < 2) return;
      const n = ((next % cycle) + cycle) % cycle;
      setIndex(n);
    },
    [cycle],
  );

  useEffect(() => {
    if (reduce || paused || cycle < 2 || !play) return;
    const t = window.setInterval(() => {
      setIndex((i) => (i + 1) % cycle);
    }, 5000);
    return () => window.clearInterval(t);
  }, [cycle, paused, reduce, play]);

  if (!cards.length && !slides.length) return null;

  const cardI = cards.length ? index % cards.length : 0;
  const slideI = slides.length ? index % slides.length : 0;
  const slideLeaving =
    leaving != null && slides.length ? leaving % slides.length : null;
  const activeSrc = String(cards[cardI]?.imageUrl || extras[0] || "").trim();
  const imageRight = String(section.orientation || "") === "image-right";
  const activeHref = mediaHref(
    products,
    cardI,
    String(cards[cardI]?.productId || "").trim(),
    shopHref,
  );
  const activeCaption = productCaption(
    products,
    cardI,
    String(cards[cardI]?.productId || "").trim(),
  );

  function onPointerDown(e: React.PointerEvent) {
    dragX.current = e.clientX;
    dragged.current = false;
  }

  function onPointerUp(e: React.PointerEvent) {
    const start = dragX.current;
    dragX.current = null;
    if (start == null) return;
    const dx = e.clientX - start;
    if (Math.abs(dx) < 48) return;
    dragged.current = true;
    setPaused(true);
    if (dx > 0) go(index - 1);
    else go(index + 1);
  }

  return (
    <section
      ref={rootRef}
      className="magazine-section magazine-band magazine-craft magazine-spread mx-auto w-full py-5 sm:py-6 lg:py-8"
    >
      <div
        className={`mx-auto grid max-w-[1400px] items-center gap-6 lg:grid-cols-12 lg:gap-10 ${
          imageRight ? "lg:[&>*:first-child]:order-2" : ""
        }`}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerCancel={() => {
          dragX.current = null;
        }}
      >
        {activeSrc ? (
          <SectionReveal
            item
            variant="fade-up"
            className="relative aspect-[4/5] w-full overflow-hidden bg-ink/5 lg:col-span-6"
          >
            {cards.map((c, i) => {
              const src = String(c.imageUrl || "").trim();
              if (!src) return null;
              return (
                <div
                  key={`${src}-${i}`}
                  className={`media-crossfade-slide ${i === cardI ? "is-on" : ""}`}
                  aria-hidden={i !== cardI}
                >
                  <FadeImage
                    src={src}
                    alt=""
                    fill
                    className="object-cover"
                    sizes="(max-width: 1024px) 92vw, 50vw"
                    showSkeleton={i === 0}
                    settle={false}
                  />
                </div>
              );
            })}
            {activeHref ? (
              <Link
                href={activeHref}
                className="absolute inset-0 z-[2] block"
                aria-label={activeCaption || "View piece"}
                onClick={(e) => {
                  if (dragged.current) e.preventDefault();
                }}
              />
            ) : null}
          </SectionReveal>
        ) : null}
        {slides.length ? (
          <SectionReveal
            item
            variant="fade-left"
            delay={100}
            className={activeSrc ? "lg:col-span-6" : "lg:col-span-12"}
          >
            <div className="magazine-craft-copy-panel mx-auto lg:mx-0">
              {slides.map((s, i) => (
                <div
                  key={`${s.heading}-${i}`}
                  className={slideClass(i, slideI, slideLeaving)}
                  aria-hidden={i !== slideI}
                >
                  {s.heading ? (
                    <h3 className="font-serif text-2xl tracking-tight text-ink md:text-[1.65rem]">
                      {s.heading}
                    </h3>
                  ) : null}
                  {s.body ? (
                    <p className="mt-3 text-[13px] leading-relaxed text-ink/70 md:text-sm">
                      {s.body}
                    </p>
                  ) : null}
                </div>
              ))}
            </div>
            {cycle > 1 ? (
              <div
                className="magazine-craft-dots mx-auto lg:mx-0"
                role="tablist"
                aria-label="Craft notes"
              >
                {Array.from({ length: cycle }, (_, i) => (
                  <button
                    key={i}
                    type="button"
                    role="tab"
                    aria-selected={i === index}
                    className={`magazine-craft-dot ${i === index ? "is-on" : ""}`}
                    onClick={() => {
                      setPaused(true);
                      go(i);
                    }}
                  >
                    <span className="sr-only">Note {i + 1}</span>
                  </button>
                ))}
              </div>
            ) : null}
          </SectionReveal>
        ) : null}
      </div>
    </section>
  );
}
