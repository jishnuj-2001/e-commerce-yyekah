"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";

/**
 * Fade + settle on load. Shows a paper skeleton while the next src decodes
 * (important for PDP thumb taps on slow mobile networks).
 */
export function FadeImage({
  src,
  alt,
  fill,
  width,
  height,
  className = "",
  sizes,
  priority,
  loading,
  showSkeleton = true,
  skeletonClassName = "skeleton-shimmer",
  settle = true,
}: {
  src: string;
  alt: string;
  fill?: boolean;
  width?: number;
  height?: number;
  className?: string;
  sizes?: string;
  priority?: boolean;
  loading?: "lazy" | "eager";
  showSkeleton?: boolean;
  /** Override skeleton surface (e.g. dark hero) */
  skeletonClassName?: string;
  /** Blur/opacity settle on decode. Off for stacked crossfades. */
  settle?: boolean;
}) {
  const [ready, setReady] = useState(false);
  const ref = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    setReady(false);
  }, [src]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (el.complete && el.naturalWidth > 0) {
      setReady(true);
    }
  }, [src]);

  function markReady() {
    setReady(true);
  }

  if (!src?.trim()) {
    if (fill) {
      return (
        <span
          className={`absolute inset-0 block overflow-hidden ${skeletonClassName}`}
          aria-hidden
        />
      );
    }
    return null;
  }

  const img = (
    <Image
      ref={ref}
      src={src}
      alt={alt}
      fill={fill}
      width={fill ? undefined : width}
      height={fill ? undefined : height}
      sizes={sizes}
      priority={priority}
      loading={loading ?? (priority ? "eager" : "lazy")}
      decoding="async"
      unoptimized
      onLoad={markReady}
      onError={markReady}
      className={`${className} ${
        settle
          ? `android-img-load ${
              ready ? "android-img-ready" : "android-img-pending"
            } ${ready ? "" : "opacity-0"}`
          : ""}
      }`}
    />
  );

  if (!showSkeleton) return img;

  if (fill) {
    return (
      <span className="relative block h-full w-full overflow-hidden">
        {!ready ? (
          <span
            className={`${skeletonClassName} absolute inset-0 z-[1]`}
            aria-hidden
          />
        ) : null}
        {img}
      </span>
    );
  }

  return (
    <span className="relative inline-block overflow-hidden">
      {!ready ? (
        <span
          className={`${skeletonClassName} absolute inset-0 z-[1]`}
          aria-hidden
        />
      ) : null}
      {img}
    </span>
  );
}
