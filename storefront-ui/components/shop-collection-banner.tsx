"use client";

import { FadeImage } from "@/components/fade-image";
import {
  collectionDisplayName,
  collectionSeasonTag,
} from "@/lib/collection-identity";
import { COLLECTION_SHOP_HINT } from "@/lib/collection-cta";
import type { PublicCollection } from "@/lib/collections-api";

export function ShopCollectionBanner({
  collection,
}: {
  collection: PublicCollection;
}) {
  const season = collectionSeasonTag(collection.periodCode);
  const name = collectionDisplayName(collection.title, collection.periodCode);
  const hero =
    collection.sections?.find((s) => s.type === "hero") || null;
  const image =
    String(hero?.imageUrl || "").trim() ||
    String(collection.heroImageUrl || "").trim() ||
    String(collection.coverImageUrl || "").trim();
  const mobile =
    String(hero?.mobileImageUrl || "").trim() ||
    String(collection.mobileHeroImageUrl || "").trim() ||
    image;

  if (!image && !name && !season) return null;

  return (
    <header className="shop-collection-banner">
      {image ? (
        <>
          <div className={mobile !== image ? "absolute inset-0 hidden sm:block" : "absolute inset-0"}>
            <FadeImage
              src={image}
              alt=""
              fill
              priority
              className="object-cover object-center"
              sizes="100vw"
            />
          </div>
          {mobile !== image ? (
            <div className="absolute inset-0 sm:hidden">
              <FadeImage
                src={mobile}
                alt=""
                fill
                priority
                className="object-cover object-center"
                sizes="100vw"
              />
            </div>
          ) : null}
        </>
      ) : (
        <div className="absolute inset-0 bg-ink" />
      )}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-ink/55 via-ink/15 to-ink/25" />
      <div className="relative flex h-full items-end px-5 py-8 sm:items-center sm:px-10 lg:px-16">
        <div className="shop-collection-banner-copy liquid-glass-ink">
          {season ? (
            <p className="hero-glass-line text-[10px] uppercase tracking-[0.42em] text-white/70">
              {season}
            </p>
          ) : null}
          {name ? (
            <h1
              className={`hero-glass-line ${season ? "mt-2" : ""} font-serif text-[clamp(1.75rem,5vw,3rem)] font-normal tracking-tight text-white`}
            >
              {name}
            </h1>
          ) : null}
          <p className="hero-glass-line mt-3 text-[13px] leading-relaxed text-white/75">
            {COLLECTION_SHOP_HINT}
          </p>
        </div>
      </div>
    </header>
  );
}
