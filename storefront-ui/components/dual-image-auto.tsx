"use client";

import { useEffect, useState } from "react";
import { FadeImage } from "@/components/fade-image";

/**
 * Auto-loops between the first two images (Android-style crossfade).
 * Shop tiles only — magazine slides use a single image.
 */
export default function DualImageAuto({
  images,
  alt,
  priority = false,
  intervalMs = 3400,
  className = "",
  sizes,
}: {
  images: string[];
  alt: string;
  priority?: boolean;
  intervalMs?: number;
  className?: string;
  sizes?: string;
}) {
  const list = (images || []).filter(Boolean);
  const a = list[0];
  const b = list[1];
  const [showSecond, setShowSecond] = useState(false);

  useEffect(() => {
    if (!b) return;
    const t = window.setInterval(() => {
      setShowSecond((v) => !v);
    }, intervalMs);
    return () => window.clearInterval(t);
  }, [b, intervalMs]);

  if (!a) {
    return <div className={`bg-[#f0f0f0] ${className}`} aria-hidden />;
  }

  const layer =
    "absolute inset-0 transition-opacity duration-[480ms] ease-[cubic-bezier(0.2,0,0,1)]";

  return (
    <div
      className={`relative h-full w-full overflow-hidden bg-[#f0f0f0] ${className}`}
    >
      <div
        className={`${layer} ${b && showSecond ? "opacity-0" : "opacity-100"}`}
        aria-hidden={Boolean(b && showSecond)}
      >
        <FadeImage
          src={a}
          alt={alt}
          fill
          priority={priority}
          loading={priority ? "eager" : "lazy"}
          className="object-cover"
          sizes={sizes}
        />
      </div>
      {b ? (
        <div
          className={`${layer} ${showSecond ? "opacity-100" : "opacity-0"}`}
          aria-hidden={!showSecond}
        >
          <FadeImage
            src={b}
            alt=""
            fill
            loading="lazy"
            className="object-cover"
            sizes={sizes}
          />
        </div>
      ) : null}
    </div>
  );
}
