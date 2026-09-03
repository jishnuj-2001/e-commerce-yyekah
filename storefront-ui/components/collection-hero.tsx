"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { FadeImage } from "@/components/fade-image";
import type { CollectionSection } from "@/lib/collections-api";
import {
  collectionDisplayName,
  collectionSeasonTag,
} from "@/lib/collection-identity";

/** Full viewport; pulled under sticky chrome so nav sits over the hero. */
const fullScreenHeroCls =
  "magazine-hero--under-nav relative h-[100svh] min-h-[100svh] w-full max-h-[100svh]";

type PanelPos =
  | "left"
  | "center"
  | "right"
  | "top-left"
  | "top-center"
  | "top-right"
  | "bottom-left"
  | "bottom-center"
  | "bottom-right";

function normalizePanelPos(raw: unknown): PanelPos {
  const v = String(raw || "left").toLowerCase().trim();
  const allowed: PanelPos[] = [
    "left",
    "center",
    "right",
    "top-left",
    "top-center",
    "top-right",
    "bottom-left",
    "bottom-center",
    "bottom-right",
  ];
  if ((allowed as string[]).includes(v)) return v as PanelPos;
  if (v.includes("top") && v.includes("left")) return "top-left";
  if (v.includes("top") && v.includes("right")) return "top-right";
  if (v.includes("top")) return "top-center";
  if (v.includes("bottom") && v.includes("left")) return "bottom-left";
  if (v.includes("bottom") && v.includes("right")) return "bottom-right";
  if (v.includes("bottom")) return "bottom-center";
  if (v.includes("left")) return "left";
  if (v.includes("right")) return "right";
  return "center";
}

/** Horizontal + vertical placement for the glass panel. */
function panelJustify(pos: PanelPos): string {
  const map: Record<PanelPos, string> = {
    "top-left": "items-start justify-start text-left",
    "top-center": "items-start justify-center text-center",
    "top-right": "items-start justify-end text-left",
    left: "items-center justify-start text-left",
    center: "items-center justify-center text-center",
    right: "items-center justify-end text-left",
    "bottom-left": "items-end justify-start text-left",
    "bottom-center": "items-end justify-center text-center",
    "bottom-right": "items-end justify-end text-left",
  };
  return map[pos] || map.left;
}

function panelTextCenter(pos: PanelPos): boolean {
  return pos === "center" || pos === "top-center" || pos === "bottom-center";
}

function HeroVideo({
  src,
  poster,
  className,
}: {
  src: string;
  poster?: string;
  className?: string;
}) {
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [reduce, setReduce] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduce(mq.matches);
  }, []);

  if (!src || failed || reduce) return null;

  return (
    <video
      className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-700 ${
        ready ? "opacity-100" : "opacity-0"
      } ${className || ""}`}
      src={src}
      poster={poster}
      muted
      loop
      playsInline
      autoPlay
      onCanPlay={() => setReady(true)}
      onError={() => setFailed(true)}
    />
  );
}

export function CollectionHero({
  section,
  collectionTitle,
  subtitle,
  period,
  heroImageUrl,
  mobileHeroImageUrl,
  shopHref,
}: {
  section: CollectionSection;
  collectionTitle: string;
  subtitle?: string | null;
  period: string | null;
  heroImageUrl?: string | null;
  mobileHeroImageUrl?: string | null;
  shopHref: string;
}) {
  const desktopStill =
    String(section.imageUrl || "").trim() || String(heroImageUrl || "").trim();
  const mobileStill =
    String(section.mobileImageUrl || "").trim() ||
    String(mobileHeroImageUrl || "").trim() ||
    desktopStill;
  const desktopVideo = String(section.videoUrl || "").trim();
  const mobileVideo =
    String(section.mobileVideoUrl || "").trim() || desktopVideo;
  const season = collectionSeasonTag(period);
  const title = collectionDisplayName(
    collectionTitle,
    period,
    String(section.title || ""),
  );
  const body = String(section.body || "").trim() || String(subtitle || "").trim();
  const cta =
    String(section.ctaLabel || "").trim() || "Explore Collection";
  const href = String(section.ctaHref || "").trim() || shopHref;
  const align = normalizePanelPos(section.contentPosition);
  const sides = section.gradientSides || {
    top: true,
    bottom: true,
    left: true,
    right: true,
    intensity: 55,
  };
  const intensity = Math.min(80, Math.max(20, Number(sides.intensity) || 55));
  const a = (intensity / 100).toFixed(2);

  if (!desktopStill && !mobileStill && !desktopVideo && !mobileVideo) {
    return null;
  }

  const gradients: string[] = [];
  if (sides.top !== false) {
    gradients.push(
      `linear-gradient(to bottom, rgba(10,10,10,${a}), transparent 42%)`,
    );
  }
  if (sides.bottom !== false) {
    gradients.push(
      `linear-gradient(to top, rgba(10,10,10,${a}), transparent 42%)`,
    );
  }
  if (sides.left !== false) {
    gradients.push(
      `linear-gradient(to right, rgba(10,10,10,${a}), transparent 38%)`,
    );
  }
  if (sides.right !== false) {
    gradients.push(
      `linear-gradient(to left, rgba(10,10,10,${a}), transparent 38%)`,
    );
  }

  return (
    <header className={`magazine-hero overflow-hidden bg-ink ${fullScreenHeroCls}`}>
      <div className="absolute inset-0">
        {desktopStill ? (
          <div
            className={
              mobileStill && mobileStill !== desktopStill
                ? "hidden sm:block absolute inset-0"
                : "absolute inset-0"
            }
          >
            <FadeImage
              src={desktopStill}
              alt=""
              fill
              priority
              showSkeleton
              skeletonClassName="bg-ink"
              className="object-cover object-center"
              sizes="100vw"
            />
          </div>
        ) : null}
        {mobileStill && mobileStill !== desktopStill ? (
          <div className="absolute inset-0 sm:hidden">
            <FadeImage
              src={mobileStill}
              alt=""
              fill
              priority
              showSkeleton
              skeletonClassName="bg-ink"
              className="object-cover object-center"
              sizes="100vw"
            />
          </div>
        ) : null}
        {desktopVideo ? (
          <HeroVideo
            src={desktopVideo}
            poster={desktopStill}
            className={mobileVideo !== desktopVideo ? "hidden sm:block" : ""}
          />
        ) : null}
        {mobileVideo && mobileVideo !== desktopVideo ? (
          <HeroVideo
            src={mobileVideo}
            poster={mobileStill}
            className="sm:hidden"
          />
        ) : null}
      </div>
      <div
        className="magazine-hero-wash pointer-events-none absolute inset-0"
        style={{ backgroundImage: gradients.join(", ") }}
      />
      <div
        className={`magazine-hero-copy absolute inset-0 flex px-5 py-10 sm:px-10 sm:py-14 lg:px-16 ${panelJustify(align)}`}
      >
        <div
          className={`hero-glass-panel pointer-events-auto max-w-md px-6 py-7 sm:px-8 sm:py-8 ${
            panelTextCenter(align) ? "text-center" : ""
          }`}
        >
          {season ? (
            <p className="hero-glass-line text-[10px] uppercase tracking-[0.42em] text-white/70">
              {season}
            </p>
          ) : null}
          {title ? (
            <p
              className={`hero-glass-line ${season ? "mt-3" : ""} font-serif text-[clamp(1.75rem,4.5vw,3.25rem)] font-normal tracking-tight text-white`}
            >
              {title}
            </p>
          ) : null}
          {body ? (
            <p className="hero-glass-line mt-3 text-[13px] leading-relaxed text-white/75">
              {body}
            </p>
          ) : null}
          {cta ? (
            <Link
              href={href}
              className="hero-glass-line cta-link-on-dark mt-7 inline-block"
            >
              {cta}
            </Link>
          ) : null}
        </div>
      </div>
    </header>
  );
}
