"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import SectionHeader from "@/components/section-header";
import ProductGrid from "@/components/product-grid";
import { HeroCarousel } from "@/components/hero-carousel";
import { IMAGES } from "@/lib/mock-data";
import {
  fetchBanners,
  fetchContentMap,
  fetchMerch,
  type StorefrontBanner,
} from "@/lib/customer-api";
import type { Product } from "@/types";
import {
  IconBlockPrint,
  IconEmbroidery,
  IconNaturalDye,
  IconOriginals,
  IconSelects,
  IconWeaving,
} from "@/components/icons";
import {
  CraftBandSkeleton,
  HomeSplitPanelsSkeleton,
  ProductSectionSkeleton,
  TechniqueStripSkeleton,
} from "@/components/skeletons";

const TECHNIQUES = [
  { label: "Block print", icon: IconBlockPrint },
  { label: "Natural dye", icon: IconNaturalDye },
  { label: "Embroidery", icon: IconEmbroidery },
  { label: "Weaving", icon: IconWeaving },
] as const;

export default function HomePage() {
  const [banners, setBanners] = useState<StorefrontBanner[] | null>(null);
  const [bannersLoading, setBannersLoading] = useState(true);
  const [content, setContent] = useState<Record<string, string>>({});
  const [contentLoading, setContentLoading] = useState(true);
  const [homeFeatured, setHomeFeatured] = useState<Product[]>([]);
  const [handpicked, setHandpicked] = useState<Product[]>([]);
  const [originalsHighlight, setOriginalsHighlight] = useState<Product[]>([]);
  const [merchLoading, setMerchLoading] = useState(true);

  useEffect(() => {
    void fetchBanners()
      .then(setBanners)
      .finally(() => setBannersLoading(false));
  }, []);

  useEffect(() => {
    void fetchContentMap()
      .then(setContent)
      .finally(() => setContentLoading(false));
  }, []);

  useEffect(() => {
    let cancelled = false;
    setMerchLoading(true);
    void fetchMerch()
      .then((merch) => {
        if (cancelled || !merch) return;
        setHomeFeatured(merch.homeFeatured);
        setHandpicked(merch.handpicked);
        setOriginalsHighlight(merch.originalsHighlight);
      })
      .finally(() => {
        if (!cancelled) setMerchLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const featured = homeFeatured;
  const originalsStrip = originalsHighlight;
  const selectsStrip = handpicked.slice(0, 8);
  /** Static chrome + CMS + product strips reveal together. */
  const belowHeroReady = !contentLoading && !merchLoading;

  return (
    <main className="page-enter">
      <HeroCarousel banners={banners} loading={bannersLoading} />

      {!belowHeroReady ? (
        <>
          <HomeSplitPanelsSkeleton />
          <TechniqueStripSkeleton />
          <section className="container-site py-14 md:py-16">
            <ProductSectionSkeleton count={5} align="center" />
          </section>
          <section className="border-y border-line bg-cream-muted/30 py-14 md:py-16">
            <div className="container-site">
              <ProductSectionSkeleton count={5} />
            </div>
          </section>
          <section className="container-site py-14 md:py-16">
            <ProductSectionSkeleton count={5} />
          </section>
          <CraftBandSkeleton />
        </>
      ) : (
        <>
          <section className="container-site py-12 md:py-16">
            <div className="grid gap-4 md:grid-cols-2 md:gap-5">
              <Link
                href="/originals"
                className="group grid overflow-hidden border border-line bg-cream transition hover:border-ink/25 md:grid-cols-2"
              >
                <div className="flex flex-col justify-center p-6 md:p-8">
                  <IconOriginals className="text-terracotta" />
                  <h2 className="mt-3 font-serif text-2xl text-ink md:text-3xl">
                    Originals
                  </h2>
                  <p className="mt-2 text-sm leading-relaxed text-muted">
                    {content.originals_intro ||
                      "Our designs. Thoughtful silhouettes in natural fabrics and timeless craft."}
                  </p>
                  <span className="mt-5 text-[12px] font-medium text-terracotta transition group-hover:gap-2">
                    Shop Originals →
                  </span>
                </div>
                <div className="relative min-h-[200px] md:min-h-full">
                  <Image
                    src={IMAGES.embroidery}
                    alt=""
                    fill
                    className="object-cover transition duration-700 group-hover:scale-[1.03]"
                    sizes="(max-width: 768px) 100vw, 25vw"
                  />
                </div>
              </Link>

              <Link
                href="/handpicked"
                className="group grid overflow-hidden border border-line bg-cream transition hover:border-ink/25 md:grid-cols-2"
              >
                <div className="flex flex-col justify-center p-6 md:p-8">
                  <IconSelects className="text-terracotta" />
                  <h2 className="mt-3 font-serif text-2xl text-ink md:text-3xl">
                    Selects
                  </h2>
                  <p className="mt-2 text-sm leading-relaxed text-muted">
                    {content.handpicked_intro ||
                      "Pieces we pick with care. Artisan made. Consciously chosen."}
                  </p>
                  <span className="mt-5 text-[12px] font-medium text-terracotta">
                    Shop Selects →
                  </span>
                </div>
                <div className="relative min-h-[200px] md:min-h-full">
                  <Image
                    src={IMAGES.linenLine}
                    alt=""
                    fill
                    className="object-cover transition duration-700 group-hover:scale-[1.03]"
                    sizes="(max-width: 768px) 100vw, 25vw"
                  />
                </div>
              </Link>
            </div>
          </section>

          <section className="border-y border-line bg-cream-muted/40">
            <ul className="mx-auto grid max-w-[1400px] grid-cols-2 divide-x divide-y divide-line md:grid-cols-4 md:divide-y-0">
              {TECHNIQUES.map(({ label, icon: Icon }) => (
                <li
                  key={label}
                  className="flex items-center justify-center gap-2.5 px-4 py-4 text-[13px] text-ink"
                >
                  <Icon className="text-terracotta" />
                  {label}
                </li>
              ))}
            </ul>
          </section>

          <section className="container-site py-14 md:py-16">
            <SectionHeader
              eyebrow="From the atelier"
              title={content.home_featured_title || "Featured pieces"}
              subtitle="Small batches — never mass produced."
              align="center"
              action={
                <Link href="/shop" className="link-arrow">
                  View all
                  <span aria-hidden>→</span>
                </Link>
              }
            />
            <ProductGrid products={featured} />
          </section>

          {originalsStrip.length > 0 ? (
            <section className="border-y border-line bg-cream-muted/30 py-14 md:py-16">
              <div className="container-site">
                <SectionHeader
                  eyebrow="Originals"
                  title="Our designs"
                  subtitle="Contemporary cuts with a handmade touch."
                  action={
                    <Link href="/originals" className="link-arrow">
                      Explore Originals
                      <span aria-hidden>→</span>
                    </Link>
                  }
                />
                <ProductGrid products={originalsStrip} />
              </div>
            </section>
          ) : null}

          {selectsStrip.length > 0 ? (
            <section className="container-site py-14 md:py-16">
              <SectionHeader
                eyebrow="Selects"
                title={content.home_handpicked_title || "Picked by us"}
                subtitle="Pieces we curate for craft and character."
                action={
                  <Link href="/handpicked" className="link-arrow">
                    See Selects
                    <span aria-hidden>→</span>
                  </Link>
                }
              />
              <ProductGrid products={selectsStrip} />
            </section>
          ) : null}

          <section className="relative overflow-hidden border-t border-line">
            <div className="grid md:grid-cols-2">
              <div className="relative min-h-[300px] w-full md:min-h-[420px]">
                <Image
                  src={IMAGES.loom}
                  alt=""
                  fill
                  className="object-cover"
                  sizes="(max-width: 768px) 100vw, 50vw"
                />
              </div>
              <div className="flex flex-col justify-center bg-cream px-6 py-14 sm:px-10 lg:px-16">
                <p className="eyebrow">Craft</p>
                <h2 className="section-title mt-3">
                  {content.home_hero_title || "Clothing that feels like home"}
                </h2>
                <div className="mt-5 max-w-md text-sm leading-relaxed text-ink/70 md:text-[15px]">
                  <p>
                    {content.home_hero_body ||
                      "Hand printing, natural dyeing, and embroidery."}
                  </p>
                </div>
                <Link href="/about" className="btn-ink mt-8 w-fit">
                  Read our craft
                </Link>
              </div>
            </div>
          </section>
        </>
      )}
    </main>
  );
}
