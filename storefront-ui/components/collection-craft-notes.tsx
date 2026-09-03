"use client";

import { useCallback, useEffect, useRef, useState } from "react";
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

function wrapDelta(i: number, active: number, count: number) {
  let d = i - active;
  const half = Math.floor(count / 2);
  if (d > half) d -= count;
  if (d < -half) d += count;
  return d;
}

function copyClass(i: number, active: number, leaving: number | null) {
  if (i === active) return "magazine-craft-copy-item is-enter";
  if (leaving != null && i === leaving) return "magazine-craft-copy-item is-leave";
  return "magazine-craft-copy-item is-wait";
}

function slideClass(i: number, active: number, leaving: number | null) {
  if (i === active) return "magazine-craft-slide is-enter";
  if (leaving != null && i === leaving) return "magazine-craft-slide is-leave";
  return "magazine-craft-slide is-wait";
}

export function CollectionCraftNotes({
  section,
}: {
  section: CollectionSection;
}) {
  const rawCards = (Array.isArray(section.cards) ? section.cards : []).filter(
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
  const manual = String(section.craftMode || "auto") === "manual";
  const [index, setIndex] = useState(0);
  const [textIndex, setTextIndex] = useState(0);
  const [leaving, setLeaving] = useState<number | null>(null);
  const [textLeaving, setTextLeaving] = useState<number | null>(null);
  const [reduce, setReduce] = useState(false);
  const [paused, setPaused] = useState(false);
  const prev = useRef(0);
  const prevText = useRef(0);
  const dragX = useRef<number | null>(null);

  useEffect(() => {
    setReduce(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }, []);

  useEffect(() => {
    if (prev.current === index) return;
    setLeaving(prev.current);
    prev.current = index;
    const t = window.setTimeout(() => setLeaving(null), 480);
    return () => window.clearTimeout(t);
  }, [index]);

  useEffect(() => {
    if (prevText.current === textIndex) return;
    setTextLeaving(prevText.current);
    prevText.current = textIndex;
    const t = window.setTimeout(() => setTextLeaving(null), 500);
    return () => window.clearTimeout(t);
  }, [textIndex]);

  const go = useCallback(
    (next: number) => {
      if (!cards.length) return;
      const n = ((next % cards.length) + cards.length) % cards.length;
      setIndex(n);
    },
    [cards.length],
  );

  useEffect(() => {
    if (reduce || manual || paused || cards.length < 2) return;
    const t = window.setInterval(() => {
      setIndex((i) => (i + 1) % cards.length);
    }, 5400);
    return () => window.clearInterval(t);
  }, [cards.length, manual, paused, reduce]);

  useEffect(() => {
    if (reduce || slides.length < 2) return;
    const t = window.setInterval(() => {
      setTextIndex((i) => (i + 1) % slides.length);
    }, 4800);
    return () => window.clearInterval(t);
  }, [slides.length, reduce]);

  if (!cards.length && !slides.length) return null;

  const variant = revealVariant(section);

  function onPointerDown(e: React.PointerEvent) {
    dragX.current = e.clientX;
  }

  function onPointerUp(e: React.PointerEvent) {
    const start = dragX.current;
    dragX.current = null;
    if (start == null) return;
    const dx = e.clientX - start;
    if (Math.abs(dx) < 48) return;
    setPaused(true);
    if (dx > 0) go(index - 1);
    else go(index + 1);
  }

  return (
    <SectionReveal
      as="section"
      variant={variant || "fade"}
      className="magazine-section magazine-band magazine-craft mx-auto w-full"
    >
      <div className="magazine-craft-notes-row">
        {cards.length ? (
          <div className="magazine-reveal-media flex flex-col items-center">
            <div
              className="magazine-craft-deck"
              aria-roledescription="carousel"
              onPointerDown={onPointerDown}
              onPointerUp={onPointerUp}
              onPointerCancel={() => {
                dragX.current = null;
              }}
            >
              {cards.map((card, i) => {
                const d = wrapDelta(i, index, cards.length);
                const abs = Math.abs(d);
                const hidden = abs > 2;
                const src = String(card.imageUrl || "").trim();
                return (
                  <div
                    key={`${src}-${i}`}
                    className={`magazine-craft-card ${i === index ? "is-front" : ""}`}
                    style={{
                      zIndex: cards.length - abs,
                      opacity: hidden ? 0 : 1 - abs * 0.16,
                      transform: `translateX(${d * 2.35}rem) translateY(${abs * 0.4}rem) scale(${1 - abs * 0.1})`,
                      filter: abs ? "brightness(0.72)" : "brightness(1)",
                      pointerEvents: "none",
                    }}
                    aria-hidden={i !== index}
                  >
                    {src ? (
                      <FadeImage
                        src={src}
                        alt=""
                        fill
                        className="object-cover"
                        sizes="248px"
                      />
                    ) : null}
                  </div>
                );
              })}
              <div className="magazine-craft-copy" style={{ zIndex: 40 }}>
                <div className="relative min-h-[4.75rem]">
                  {cards.map((card, i) => {
                    const title = String(card.title || "").trim();
                    const body = String(card.body || "").trim();
                    if (!title && !body) return null;
                    return (
                      <div
                        key={`copy-${i}`}
                        className={copyClass(i, index, leaving)}
                        aria-hidden={i !== index}
                      >
                        {title ? (
                          <h3 className="font-serif text-lg tracking-tight text-white">
                            {title}
                          </h3>
                        ) : null}
                        {body ? (
                          <p className="mt-1.5 line-clamp-3 text-[12px] leading-relaxed text-white/85">
                            {body}
                          </p>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
            {cards.length > 1 ? (
              <div className="magazine-craft-dots" role="tablist" aria-label="Cards">
                {cards.map((_, i) => (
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
                    <span className="sr-only">Card {i + 1}</span>
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}

        {slides.length ? (
          <div className="magazine-reveal-text w-full max-w-sm lg:flex-1">
            <div className="magazine-craft-copy-panel liquid-glass mx-auto">
              {slides.map((s, i) => (
                <div
                  key={`${s.heading}-${i}`}
                  className={slideClass(i, textIndex, textLeaving)}
                  aria-hidden={i !== textIndex}
                >
                  {s.heading ? (
                    <h3 className="font-serif text-2xl tracking-tight text-ink md:text-[1.65rem]">
                      {s.heading}
                    </h3>
                  ) : null}
                  {s.body ? (
                    <p className="mt-3 line-clamp-5 text-[13px] leading-relaxed text-ink/70 md:text-sm">
                      {s.body}
                    </p>
                  ) : null}
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </SectionReveal>
  );
}
