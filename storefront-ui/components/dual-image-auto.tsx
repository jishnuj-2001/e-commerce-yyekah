"use client";

import { useEffect, useState } from "react";
import { FadeImage } from "@/components/fade-image";

/**
 * Dissolves between the first two images. The first photo stays fully
 * opaque underneath so the swap never drops through to a white flash.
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
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = window.setInterval(() => {
      setShowSecond((v) => !v);
    }, intervalMs);
    return () => window.clearInterval(t);
  }, [b, intervalMs]);

  if (!a) {
    return <div className={`bg-ink/5 ${className}`} aria-hidden />;
  }

  return (
    <div className={`relative h-full w-full overflow-hidden ${className}`}>
      <FadeImage
        src={a}
        alt={alt}
        fill
        priority={priority}
        loading={priority ? "eager" : "lazy"}
        className="object-cover"
        sizes={sizes}
        showSkeleton={false}
        settle={false}
      />
      {b ? (
        <div
          className="absolute inset-0 transition-opacity duration-[1100ms] ease-in-out"
          style={{ opacity: showSecond ? 1 : 0 }}
          aria-hidden={!showSecond}
        >
          <FadeImage
            src={b}
            alt=""
            fill
            loading="lazy"
            className="object-cover"
            sizes={sizes}
            showSkeleton={false}
            settle={false}
          />
        </div>
      ) : null}
    </div>
  );
}
