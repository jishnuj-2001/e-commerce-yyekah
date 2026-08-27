"use client";

import { Thumb } from "@/components/thumb";

type LineLike = {
  id?: string;
  productId?: string | null;
  productName?: string | null;
  imageUrl?: string | null;
};

/** Overlapping product thumbs for order / pick-pack list rows. */
export function OrderLineThumbs({
  items,
  max = 3,
  className = "",
}: {
  items: LineLike[];
  max?: number;
  className?: string;
}) {
  const seen = new Set<string>();
  const images: string[] = [];
  for (const item of items) {
    const key = item.productId || item.productName || item.id || "";
    if (key) {
      if (seen.has(key)) continue;
      seen.add(key);
    }
    if (item.imageUrl) images.push(item.imageUrl);
  }

  // Always reserve room for 3 thumbs + optional +N so list columns align
  const columnPx = 36 + max * 28;

  return (
    <div
      className={`flex shrink-0 items-center -space-x-2 ${className}`}
      style={{ width: columnPx, minWidth: columnPx }}
    >
      {images.length === 0 ? (
        <Thumb src={null} alt="" />
      ) : (
        images.slice(0, max).map((src, i) => (
          <Thumb
            key={`${src}-${i}`}
            src={src}
            alt=""
            className="ring-2 ring-[var(--glass-strong)]"
          />
        ))
      )}
      {images.length > max ? (
        <span className="relative z-[1] flex h-11 w-9 shrink-0 items-center justify-center rounded-md bg-[rgba(148,163,184,0.16)] text-[10px] font-medium text-muted ring-2 ring-[var(--glass-strong)]">
          +{images.length - max}
        </span>
      ) : null}
    </div>
  );
}
