"use client";

import Image from "next/image";
import { useState } from "react";
import { CollectionHeroSkeleton } from "@/components/skeletons";

type CollectionHeroProps = {
  eyebrow: string;
  title: string;
  subtitle?: string | null;
  /** Full hero skeleton until CMS + assets are ready (static + dynamic together). */
  loading?: boolean;
  /** @deprecated Prefer `loading` — kept for callers that only wait on subtitle. */
  subtitleLoading?: boolean;
  image: string;
  variant: "originals" | "selects";
  /** While true, keep dark field — avoids gray Next placeholder flash */
  imageReady?: boolean;
};

export default function CollectionHero({
  eyebrow,
  title,
  subtitle,
  loading = false,
  subtitleLoading = false,
  image,
  variant,
  imageReady = true,
}: CollectionHeroProps) {
  const isOriginals = variant === "originals";
  const [loaded, setLoaded] = useState(false);
  const showImage = Boolean(image) && imageReady;
  const showSkeleton = loading || subtitleLoading;

  if (showSkeleton) {
    return <CollectionHeroSkeleton />;
  }

  return (
    <section className="relative min-h-[280px] w-full overflow-hidden bg-ink sm:min-h-[320px] md:min-h-[380px]">
      {showImage ? (
        <Image
          src={image}
          alt=""
          fill
          className={`object-cover transition-opacity duration-700 ease-out ${
            loaded ? "animate-slow-zoom opacity-100" : "opacity-0"
          }`}
          priority
          sizes="100vw"
          onLoad={() => setLoaded(true)}
        />
      ) : null}
      <div
        className={`absolute inset-0 ${
          isOriginals
            ? "bg-gradient-to-t from-ink/85 via-ink/45 to-ink/25"
            : "bg-gradient-to-r from-ink/80 via-ink/50 to-ink/20"
        }`}
      />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_20%_80%,rgba(196,92,62,0.18),transparent_55%)]" />

      <div className="container-site relative flex h-full min-h-[inherit] flex-col justify-end pb-10 pt-24 md:pb-12 md:pt-28">
        <p className="animate-panel-in text-[11px] uppercase tracking-[0.24em] text-cream/70">
          {eyebrow}
        </p>
        <h1 className="animate-panel-in mt-2 max-w-3xl font-serif text-4xl text-cream md:text-5xl lg:text-6xl">
          {title}
        </h1>
        {subtitle ? (
          <p
            className="animate-panel-in mt-4 max-w-xl text-sm leading-relaxed text-cream/85 md:text-base"
            style={{ animationDelay: "80ms" }}
          >
            {subtitle}
          </p>
        ) : null}
      </div>
    </section>
  );
}
