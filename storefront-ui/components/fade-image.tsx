"use client";

import Image from "next/image";
import { useState } from "react";

/**
 * Soft fade-in instead of progressive JPEG top-to-bottom scan.
 * Keeps a muted plate until the image is ready, then opacity transition.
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
}) {
  const [ready, setReady] = useState(false);

  return (
    <Image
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
      onLoad={() => setReady(true)}
      className={`${className} transition-opacity duration-500 ease-out ${
        ready ? "" : "!opacity-0"
      }`}
    />
  );
}
