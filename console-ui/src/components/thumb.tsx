"use client";

import { useState } from "react";

/** Small list thumbnail — fade-in instead of progressive scan paint. */
export function Thumb({
  src,
  alt = "",
  className = "",
}: {
  src?: string | null;
  alt?: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);
  const show = Boolean(src) && !failed;

  return (
    <div
      className={`relative h-11 w-9 shrink-0 overflow-hidden rounded-md bg-[rgba(148,163,184,0.16)] ${className}`}
    >
      {show ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src!}
          alt={alt}
          width={36}
          height={44}
          loading="lazy"
          decoding="async"
          fetchPriority="low"
          className={`h-full w-full object-contain transition-opacity duration-500 ease-out ${
            ready ? "opacity-100" : "opacity-0"
          }`}
          onLoad={() => setReady(true)}
          onError={() => setFailed(true)}
        />
      ) : (
        <span className="absolute inset-0 flex items-center justify-center text-[9px] font-medium text-muted">
          —
        </span>
      )}
    </div>
  );
}
