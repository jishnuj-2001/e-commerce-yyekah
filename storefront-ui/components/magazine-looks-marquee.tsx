"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { MagazineMedia } from "@/components/magazine-media";
import type { CollageFrame } from "@/components/magazine-portrait-collage";
import { waitForContent } from "@/lib/content-ready";

const HOLD_MS = 880;
const TRAVEL_MS = 2100;

function easeIn(u: number) {
  return u * u * u;
}

function easeOut(u: number) {
  return 1 - (1 - u) * (1 - u) * (1 - u);
}

/** Slide-away ease-in, settle ease-out — same beat as the blur. */
function travelEase(u: number) {
  const x = Math.min(Math.max(u, 0), 1);
  return x < 0.5 ? 0.5 * easeIn(x * 2) : 0.5 + 0.5 * easeOut(x * 2 - 1);
}

function LookCard({
  frame,
  sizes,
  focused,
}: {
  frame: CollageFrame;
  sizes: string;
  focused: boolean;
}) {
  const media = (
    <div className="magazine-looks-card-media">
      <MagazineMedia
        imageUrl={frame.imageUrl}
        className="h-full w-full"
        sizes={sizes}
        kenBurns={false}
        preload="auto"
        priority
      />
      {frame.caption ? (
        <span className="overlay-inward-bottom pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-ink/65 to-transparent px-3 pb-3 pt-10 text-[11px] leading-snug text-white">
          {frame.caption}
        </span>
      ) : null}
    </div>
  );
  const box = `magazine-looks-card relative block overflow-hidden bg-ink/5 ${
    focused ? "is-focus" : ""
  }`;
  if (frame.href) {
    return (
      <Link href={frame.href} className={box} aria-label={frame.caption || "View piece"}>
        {media}
      </Link>
    );
  }
  return <div className={box}>{media}</div>;
}

export function MagazineLooksMarquee({ frames }: { frames: CollageFrame[] }) {
  const n = frames.length;
  const viewportRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const copyRef = useRef<HTMLDivElement>(null);
  const offset = useRef(0);
  const loopW = useRef(0);
  const itemW = useRef(0);
  const raf = useRef(0);
  const inView = useRef(true);
  const [reduce, setReduce] = useState(false);
  const [wide, setWide] = useState(false);
  const [focus, setFocus] = useState(0);
  const staticMode = reduce || wide || n < 2;

  useEffect(() => {
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const desktop = window.matchMedia("(min-width: 1024px)");
    const syncMotion = () => setReduce(motion.matches);
    const syncWide = () => setWide(desktop.matches);
    syncMotion();
    syncWide();
    motion.addEventListener("change", syncMotion);
    desktop.addEventListener("change", syncWide);
    return () => {
      motion.removeEventListener("change", syncMotion);
      desktop.removeEventListener("change", syncWide);
    };
  }, []);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        inView.current = entry.isIntersecting;
      },
      { rootMargin: "80px 0px", threshold: 0.05 },
    );
    io.observe(viewport);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    const viewport = viewportRef.current;
    const track = trackRef.current;
    const copy = copyRef.current;
    if (!viewport || !track || !copy || staticMode) return;
    let cancelled = false;

    const measure = () => {
      loopW.current = copy.getBoundingClientRect().width;
      const first = copy.querySelector<HTMLElement>(".magazine-looks-marquee__item");
      itemW.current = first?.getBoundingClientRect().width || loopW.current / n;
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(copy);
    ro.observe(viewport);

    const wrap = () => {
      const w = loopW.current;
      if (w > 1) offset.current = ((offset.current % w) + w) % w;
    };

    const apply = () => {
      wrap();
      track.style.transform = `translate3d(${-offset.current}px,0,0)`;
    };

    let mode: "hold" | "travel" = "hold";
    let card = 0;
    let modeStarted = performance.now();
    let travelFrom = 0;
    let last = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(now - last, 48);
      last = now;

      if (!inView.current) {
        modeStarted += dt;
      } else if (itemW.current > 8) {
        const elapsed = now - modeStarted;
        if (mode === "hold") {
          if (elapsed >= HOLD_MS) {
            mode = "travel";
            modeStarted = now;
            travelFrom = offset.current;
            setFocus((card + 1) % n);
          }
        } else {
          const u = Math.min(elapsed / TRAVEL_MS, 1);
          offset.current = travelFrom + itemW.current * travelEase(u);
          apply();
          if (u >= 1) {
            card = (card + 1) % n;
            mode = "hold";
            modeStarted = now;
            wrap();
            travelFrom = offset.current;
            setFocus(card);
          }
        }
      }

      raf.current = requestAnimationFrame(tick);
    };

    apply();
    setFocus(0);
    void waitForContent(viewport).then(() => {
      if (cancelled) return;
      raf.current = requestAnimationFrame(tick);
    });

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf.current);
      ro.disconnect();
    };
  }, [staticMode, n, frames]);

  if (!n) return null;

  const strip = (dup: boolean) =>
    frames.map((frame, i) => (
      <div
        key={`${dup ? "b" : "a"}-${frame.imageUrl}-${i}`}
        data-look-i={i}
        className="magazine-looks-marquee__item"
      >
        <LookCard
          frame={frame}
          sizes="(max-width: 639px) 92vw, 22rem"
          focused={staticMode ? true : i === focus}
        />
      </div>
    ));

  return (
    <div
      ref={viewportRef}
      className={`magazine-looks-marquee mx-auto w-full max-w-[1400px] ${
        staticMode ? "is-static" : ""
      }`}
    >
      <div ref={trackRef} className="magazine-looks-marquee__track">
        <div ref={copyRef} className="magazine-looks-marquee__copy">
          {strip(false)}
        </div>
        {!staticMode ? (
          <div className="magazine-looks-marquee__copy" aria-hidden>
            {strip(true)}
          </div>
        ) : null}
      </div>
    </div>
  );
}
