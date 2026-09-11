"use client";

import Link from "next/link";
import { MagazineMedia } from "@/components/magazine-media";
import {
  framesFromSection,
  type CollageFrame,
} from "@/components/magazine-portrait-collage";
import type { CollectionSection } from "@/lib/collections-api";
import { mediaHref } from "@/lib/magazine-shop-links";
import { magazineStillCaption } from "@/lib/magazine-band-copy";

export const FRAMES_MAX = 4;

type FrameProduct = { id: string; name: string };
type FrameAspect = "16/9" | "9/16";

function resolveFrame(
  frame: CollageFrame,
  index: number,
  products: FrameProduct[],
  shopHref?: string,
): CollageFrame {
  const explicit = String(frame.productId || "").trim();
  const fallback = products[index];
  const product =
    (explicit && products.find((p) => p.id === explicit)) || fallback || null;
  const href =
    (product ? `/product/${product.id}` : "") ||
    mediaHref(products, index, explicit, shopHref);
  const caption = magazineStillCaption(
    String(frame.caption || "").trim() || String(product?.name || "").trim(),
  );
  return { ...frame, href, caption, productId: product?.id || explicit };
}

function aspectForIndex(index: number, total: number): FrameAspect {
  if (total <= 1) return "16/9";
  if (total === 2) return "9/16";
  if (index === 0) return "16/9";
  if (index === total - 1 && total === 4) return "16/9";
  return "9/16";
}

function spanForIndex(index: number, total: number) {
  if (total <= 1) return true;
  if (total === 2) return false;
  if (index === 0) return true;
  if (index === total - 1 && total === 4) return true;
  return false;
}

function FrameTile({
  frame,
  aspect,
  span,
  sizes,
  preload,
}: {
  frame: CollageFrame;
  aspect: FrameAspect;
  span: boolean;
  sizes: string;
  preload?: "none" | "metadata" | "auto";
}) {
  const media = (
    <MagazineMedia
      imageUrl={frame.imageUrl}
      videoUrl={frame.videoUrl}
      className="h-full w-full"
      sizes={sizes}
      kenBurns={false}
      preload={preload}
    />
  );
  const label = frame.caption || "View piece";
  const inner = (
    <>
      {media}
      {frame.caption ? (
        <span className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-ink/65 to-transparent px-2.5 pb-2.5 pt-8 text-[11px] leading-snug text-white sm:px-3 sm:pb-3">
          {frame.caption}
        </span>
      ) : null}
    </>
  );
  const box = `group relative block h-full min-w-0 overflow-hidden bg-ink/5 tile-route-hit ${
    span ? "magazine-frames-span" : ""
  } ${aspect === "16/9" ? "aspect-video" : "aspect-[9/16]"}`;

  if (frame.href) {
    return (
      <Link href={frame.href} className={box} aria-label={label}>
        {inner}
      </Link>
    );
  }

  return <div className={box}>{inner}</div>;
}

export function CollectionReelsBand({
  section,
  products = [],
  shopHref,
}: {
  section: CollectionSection;
  products?: FrameProduct[];
  shopHref?: string;
}) {
  const frames = framesFromSection(section, [], FRAMES_MAX)
    .filter((f) => f.imageUrl || f.videoUrl)
    .map((f, i) => resolveFrame(f, i, products, shopHref));

  if (!frames.length) return null;

  const n = frames.length;

  return (
    <section className="magazine-section magazine-frames">
      <div className="magazine-frames-collage">
        {frames.map((frame, index) => {
          const aspect = aspectForIndex(index, n);
          const span = spanForIndex(index, n);
          return (
            <FrameTile
              key={`${frame.videoUrl || ""}|${frame.imageUrl}|${index}`}
              frame={frame}
              aspect={aspect}
              span={span}
              sizes={span ? "100vw" : "50vw"}
              preload={index < 2 ? "auto" : "metadata"}
            />
          );
        })}
      </div>
    </section>
  );
}
