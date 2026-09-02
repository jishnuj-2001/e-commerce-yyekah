"use client";

import { useEffect, useState } from "react";
import type { PublicCollection } from "@/lib/collections-api";
import { getCollectionBySlugClient } from "@/lib/collections-api";
import ProductSlideCarousel from "@/components/product-slide-carousel";
import { FadeImage } from "@/components/fade-image";
import EditorialProductLink from "@/components/editorial-product-link";
import SectionReveal from "@/components/section-reveal";
import { CollectionMagazineSkeleton } from "@/components/skeletons";
import Link from "next/link";
import { editionCtaLabel, EDITION_SHOP_HINT } from "@/lib/collection-cta";
import { isMarketsEnabled } from "@/lib/markets";
import { useMarketStore } from "@/store/market";

function shopHref(periodCode: string | null) {
  if (periodCode?.trim()) {
    return `/shop?collection=${encodeURIComponent(periodCode.trim())}`;
  }
  return "/shop";
}

/**
 * Collection / home blog — phone: vertical magazine.
 * Large screens: mixed horizontal + vertical bands.
 * Hero: full viewport width × height (fits screen under chrome).
 * Empty text fields stay empty — no placeholder copy.
 */
export default function CollectionMagazine({
  collection: initial,
}: {
  collection: PublicCollection;
}) {
  const [collection, setCollection] = useState(initial);
  const [contentReady, setContentReady] = useState(!isMarketsEnabled());
  const marketReady = useMarketStore((s) => !s.enabled || s.ready);
  const marketHandle = useMarketStore((s) => s.market?.handle ?? "");
  const marketCurrency = useMarketStore(
    (s) => s.market?.currencyCode?.toUpperCase() ?? "INR",
  );

  useEffect(() => {
    setCollection(initial);
    if (!isMarketsEnabled()) setContentReady(true);
  }, [initial]);

  useEffect(() => {
    if (!isMarketsEnabled()) {
      setContentReady(true);
      return;
    }
    if (!marketReady || !initial.slug) {
      setContentReady(false);
      return;
    }
    let cancelled = false;
    setContentReady(false);
    void getCollectionBySlugClient(initial.slug, marketHandle || undefined)
      .then((row) => {
        if (cancelled) return;
        if (row) setCollection(row);
        setContentReady(true);
      })
      .catch(() => {
        if (!cancelled) setContentReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [initial.slug, marketReady, marketHandle]);

  if (isMarketsEnabled() && !contentReady) {
    return <CollectionMagazineSkeleton />;
  }

  const priceCurrency = (code?: string | null) => code || marketCurrency;

  const look = collection.look || {};
  const ctaLabel = String(
    look.ctaLabel || "",
  ).trim();
  const href = shopHref(collection.periodCode);
  const period = collection.periodCode?.trim() || null;
  const allSections = Array.isArray(collection.sections)
    ? collection.sections
    : [];
  const heroSection = allSections.find((s) => s.type === "hero");
  const heroAspect = String(heroSection?.aspect || "21/9");
  const heroHeight = String(heroSection?.height || "tall");
  const heroTitleMode = String(heroSection?.titleMode || "text");
  const heroTitleInImage = heroSection?.titleInImage !== false;
  const heroBannerUrl =
    (heroSection?.imageUrl as string) ||
    collection.heroImageUrl ||
    "";
  const heroMobileUrl =
    collection.mobileHeroImageUrl ||
    (heroSection?.mobileImageUrl as string) ||
    heroBannerUrl;

  const fullScreenHeroCls =
    "relative h-[calc(100svh-var(--storefront-chrome-h,5.25rem))] min-h-[calc(100svh-var(--storefront-chrome-h,5.25rem))] w-full max-h-[calc(100svh-var(--storefront-chrome-h,5.25rem))]";

  const tallHero =
    heroAspect === "full" ||
    heroHeight === "full" ||
    heroAspect === "21/9" ||
    heroHeight === "tall" ||
    heroAspect === "4/5";

  const heroFrameCls = tallHero
    ? fullScreenHeroCls
    : heroAspect === "16/9"
      ? "relative aspect-video w-full max-h-[72vh]"
      : heroAspect === "3/4"
        ? "relative aspect-[3/4] mx-auto w-full max-w-5xl max-h-[80vh]"
        : heroAspect === "1/1"
          ? "relative aspect-square mx-auto w-full max-w-3xl max-h-[70vh]"
          : fullScreenHeroCls;

  const heroImageCls = "object-cover object-center";

  const storySection = allSections.find(
    (s) =>
      s.type === "editorial" &&
      (s.body || s.title) &&
      (!s.imageUrl || String(s.imageUrl) !== heroBannerUrl),
  );

  const craftSections = allSections.filter((s) => s.type === "craft_story");

  const storyBody = String(storySection?.body || "").trim();
  const storyTitle = String(storySection?.title || "").trim();

  const craftItems = craftSections.slice(0, 4).map((s) => ({
    title: String(s.title || "").trim(),
    body: String(s.body || "").trim(),
    image: String(s.imageUrl || "").trim(),
    orientation: String(s.orientation || "image-left"),
    aspect: String(s.aspect || "1/1"),
    preset: String(s.preset || ""),
  })).filter((c) => c.title || c.body || c.image);

  const midSection = allSections.find(
    (s) =>
      (s.type === "editorial" ||
        s.type === "lookbook" ||
        s.type === "lookbook_grid") &&
      s.imageUrl &&
      String(s.imageUrl) !== heroBannerUrl,
  );
  const midImage = midSection?.imageUrl || null;
  const midTitle = String(midSection?.title || "").trim();
  const midBody = String(midSection?.body || "").trim();
  const midAspect = String(midSection?.aspect || "21/9");
  const midFrameCls =
    midAspect === "3/4"
      ? "relative mx-auto aspect-[3/4] w-full max-w-3xl overflow-hidden"
      : midAspect === "1/1"
        ? "relative mx-auto aspect-square w-full max-w-2xl overflow-hidden"
        : midAspect === "16/9"
          ? "relative aspect-video w-full overflow-hidden"
          : "relative h-[42vh] min-h-[240px] w-full overflow-hidden sm:h-[50vh] lg:h-[60vh]";

  /** Extra photoshoot / lookbook bands beyond the first mid image */
  const photoshootBands = allSections
    .filter(
      (s) =>
        (s.type === "lookbook" || s.type === "lookbook_grid") &&
        s.imageUrl &&
        String(s.imageUrl) !== heroBannerUrl &&
        String(s.imageUrl) !== String(midImage || ""),
    )
    .map((s) => ({
      image: String(s.imageUrl || "").trim(),
      title: String(s.title || "").trim(),
      body: String(s.body || "").trim(),
      aspect: String(s.aspect || "21/9"),
    }))
    .filter((b) => b.image);

  const storyOrientation = String(storySection?.orientation || "image-right");
  const storyStack = storyOrientation === "stack";

  function craftAspectCls(aspect: string) {
    if (aspect === "4/5") return "aspect-[4/5]";
    if (aspect === "3/4") return "aspect-[3/4]";
    if (aspect === "16/9") return "aspect-video";
    return "aspect-square lg:aspect-[4/5]";
  }

  const products = collection.products || [];
  const withPriceCurrency = products.map((p) => ({
    ...p,
    currencyCode: priceCurrency(p.currencyCode),
  }));
  const slideA = withPriceCurrency.slice(0, 2);
  const slideB = withPriceCurrency.slice(2, 4);
  const feature = withPriceCurrency[0];
  const featureB = withPriceCurrency[1] || withPriceCurrency[0];

  const heroTitle = String(
    (heroSection?.title as string) || "",
  ).trim();
  const editionShopCta = editionCtaLabel(
    (heroSection?.ctaLabel as string) || ctaLabel || "",
  );
  /** One hero for all breakpoints — mobile field is optional override only when set */
  const heroSrc = heroBannerUrl || heroMobileUrl;

  return (
    <article className="w-full bg-paper">
      {heroSrc ? (
      <header className={`overflow-hidden bg-ink ${heroFrameCls}`}>
        <div className="absolute inset-0">
          <FadeImage
            src={heroSrc}
            alt=""
            fill
            priority
            showSkeleton
            skeletonClassName="bg-ink"
            className={heroImageCls}
            sizes="100vw"
          />
        </div>
        <div className="pointer-events-none absolute inset-0 bg-ink/15" />
        {heroTitleInImage && heroTitleMode !== "none" ? (
          <div className="magazine-hero-copy absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
            {heroTitleMode === "image" && heroSection?.titleImageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={String(heroSection.titleImageUrl)}
                alt={collection.title}
                className="max-h-24 w-auto object-contain sm:max-h-32"
              />
            ) : heroTitle ? (
              <p className="font-serif text-[clamp(2.25rem,7vw,5rem)] font-normal tracking-tight text-white">
                {heroTitle}
              </p>
            ) : null}
            {collection.subtitle ? (
              <p className="mt-4 max-w-md text-[12px] leading-relaxed tracking-wide text-white/75 sm:text-[13px]">
                {collection.subtitle}
              </p>
            ) : null}
            {period ? (
              <p className="mt-5 text-[10px] uppercase tracking-[0.4em] text-white/55">
                {period}
              </p>
            ) : null}
          </div>
        ) : null}
        {editionShopCta ? (
          <div className="magazine-hero-cta absolute inset-x-0 bottom-0 flex flex-col items-center gap-5 px-4 pb-10 sm:pb-12 md:pb-14">
            <Link
              href={(heroSection?.ctaHref as string) || href}
              className="cta-link-on-dark"
            >
              {editionShopCta}
            </Link>
          </div>
        ) : null}
      </header>
      ) : null}

      {storyBody || storyTitle || slideA.length > 0 ? (
      <SectionReveal
        as="section"
        className={`magazine-section mx-auto w-full max-w-[1400px] px-4 py-14 sm:px-6 sm:py-16 lg:px-10 lg:py-20 ${
          storyStack
            ? "flex flex-col gap-10"
            : "grid gap-10 lg:grid-cols-12 lg:items-center lg:gap-12 xl:gap-16"
        }`}
      >
        {storyBody || storyTitle ? (
        <div
          className={`magazine-reveal-text ${
            storyStack ? "" : "lg:col-span-5 xl:col-span-5"
          }`}
        >
          {storyTitle ? (
            <h2 className="mb-3 font-serif text-xl text-ink sm:mb-4 sm:text-2xl">{storyTitle}</h2>
          ) : null}
          {storyBody ? (
            <p className="font-serif text-base font-normal leading-[1.65] tracking-tight text-ink sm:text-lg sm:leading-[1.6] md:text-xl lg:text-[1.35rem]">
              {storyBody}
            </p>
          ) : null}
        </div>
        ) : null}
        {slideA.length > 0 ? (
          <div
            className={`magazine-reveal-media flex flex-col items-center ${
              storyStack ? "" : "lg:col-span-7 lg:items-start xl:col-span-7"
            }`}
          >
            <p className="mb-6 w-full text-center text-[11px] leading-relaxed text-ink/45 lg:text-left">
              {EDITION_SHOP_HINT}
            </p>
            <ProductSlideCarousel products={slideA} wide />
          </div>
        ) : null}
      </SectionReveal>
      ) : null}

      {/* Mid look — photoshoot + accompanying text */}
      {midImage ? (
        <SectionReveal as="section" className="magazine-section relative w-full">
          <div className={`magazine-reveal-media ${midFrameCls}`}>
            <FadeImage
              src={String(midImage)}
              alt=""
              fill
              className="object-cover"
              sizes="100vw"
            />
          </div>
          {(midTitle || midBody) ? (
            <div className="magazine-reveal-text mx-auto max-w-[720px] px-4 py-10 text-center sm:px-6 sm:py-12">
              {midTitle ? (
                <h2 className="font-serif text-2xl tracking-tight text-ink md:text-3xl">
                  {midTitle}
                </h2>
              ) : null}
              {midBody ? (
                <p className="mt-4 font-serif text-base leading-[1.7] text-ink/70 md:text-lg">
                  {midBody}
                </p>
              ) : null}
            </div>
          ) : null}
          {editionShopCta ? (
            <div className="magazine-reveal-text flex flex-col items-center gap-5 px-6 pb-12 pt-2 md:pb-16">
              <Link href={href} className="cta-link">
                {editionShopCta}
              </Link>
            </div>
          ) : null}
        </SectionReveal>
      ) : null}

      {photoshootBands.map((band, i) => (
        <SectionReveal
          as="section"
          key={`shoot-${i}-${band.image}`}
          className="magazine-section w-full"
          delay={i * 40}
        >
          <div
            className={
              band.aspect === "3/4"
                ? "magazine-reveal-media relative mx-auto aspect-[3/4] w-full max-w-3xl overflow-hidden"
                : band.aspect === "1/1"
                  ? "magazine-reveal-media relative mx-auto aspect-square w-full max-w-2xl overflow-hidden"
                  : "magazine-reveal-media relative h-[40vh] min-h-[220px] w-full overflow-hidden sm:h-[48vh]"
            }
          >
            <FadeImage
              src={band.image}
              alt=""
              fill
              className="object-cover"
              sizes="100vw"
            />
          </div>
          {(band.title || band.body) ? (
            <div className="magazine-reveal-text mx-auto max-w-[720px] px-4 py-10 text-center sm:px-6 sm:py-12">
              {band.title ? (
                <h2 className="font-serif text-2xl tracking-tight text-ink md:text-3xl">
                  {band.title}
                </h2>
              ) : null}
              {band.body ? (
                <p className="mt-4 font-serif text-base leading-[1.7] text-ink/70 md:text-lg">
                  {band.body}
                </p>
              ) : null}
            </div>
          ) : null}
        </SectionReveal>
      ))}

      {/* Featured pair — vertical phone / horizontal desktop */}
      {feature ? (
        <SectionReveal
          as="section"
          className="magazine-section magazine-product-stagger mx-auto grid w-full max-w-[1400px] gap-10 px-4 py-12 sm:px-6 sm:py-14 lg:grid-cols-2 lg:items-end lg:justify-items-center lg:gap-x-16 lg:gap-y-10 lg:px-10 lg:py-20 xl:gap-x-20"
        >
          <EditorialProductLink
            id={feature.id}
            name={feature.name}
            price={feature.price}
            currencyCode={feature.currencyCode}
            images={feature.images}
            className="magazine-product-slot lg:justify-self-end"
            frameClassName="magazine-product-frame"
            sizes="(max-width:1024px) 92vw, 448px"
          />

          {featureB && featureB.id !== feature.id ? (
            <EditorialProductLink
              id={featureB.id}
              name={featureB.name}
              price={featureB.price}
              currencyCode={featureB.currencyCode}
              images={featureB.images}
              className="magazine-product-slot lg:justify-self-start"
              frameClassName="magazine-product-frame"
              sizes="(max-width:1024px) 92vw, 448px"
            />
          ) : slideB.length > 0 ? (
            <div className="magazine-product-slot lg:justify-self-start">
              <ProductSlideCarousel products={slideB} intervalMs={4800} wide />
            </div>
          ) : null}
        </SectionReveal>
      ) : null}

      {slideB.length > 0 && featureB && featureB.id !== feature?.id ? (
        <SectionReveal
          as="section"
          className="magazine-section mx-auto pb-20 lg:pb-28"
        >
          <div className="magazine-reveal-media magazine-product-slot">
            <ProductSlideCarousel products={slideB} intervalMs={4800} wide />
          </div>
        </SectionReveal>
      ) : null}

      {/* Our Craft — only authored craft cards */}
      {craftItems.length > 0 ? (
      <SectionReveal
        as="section"
        className="magazine-section w-full px-4 py-14 sm:px-6 sm:py-16 md:px-10 lg:px-12 lg:py-20"
      >
        <h2 className="magazine-reveal-text mb-10 text-left font-serif text-2xl font-normal tracking-tight text-ink md:mb-14 md:text-3xl lg:mx-auto lg:mb-20 lg:max-w-[1400px] lg:text-4xl">
          Our Craft
        </h2>
        <ul className="mx-auto flex max-w-2xl flex-col gap-16 md:gap-24 lg:max-w-[1400px] lg:gap-0">
          {craftItems.map((item, i) => {
            const o = item.orientation;
            const stack = o === "stack";
            const overlay = o === "overlay";
            const alternate = item.preset === "craft-alternate" || o === "image-left";
            const imageRight =
              o === "image-right" || (alternate && !stack && !overlay && i % 2 === 1);
            const aspectCls = craftAspectCls(item.aspect);
            const titleDisplay = item.title ? item.title.toUpperCase() : "";

            if (overlay) {
              return (
                <SectionReveal
                  as="li"
                  key={`craft-${i}`}
                  delay={i * 60}
                  className={`magazine-section mx-auto w-full max-w-2xl ${
                    i > 0 ? "lg:border-t lg:border-ink/10 lg:pt-16" : ""
                  }`}
                >
                  {item.image ? (
                  <div className={`magazine-reveal-media relative overflow-hidden bg-[#f0f0f0] ${aspectCls}`}>
                    <FadeImage
                      src={item.image}
                      alt=""
                      fill
                      className="object-cover"
                      sizes="(max-width:1024px) 92vw, 40vw"
                    />
                    {titleDisplay ? (
                    <div className="absolute inset-0 flex items-center justify-center bg-ink/10">
                      <span className="text-[13px] font-medium uppercase tracking-[0.4em] text-white drop-shadow-sm md:text-sm">
                        {titleDisplay}
                      </span>
                    </div>
                    ) : null}
                  </div>
                  ) : titleDisplay ? (
                    <p className="magazine-reveal-text text-[13px] font-medium uppercase tracking-[0.4em] text-ink">
                      {titleDisplay}
                    </p>
                  ) : null}
                  {item.body ? (
                  <p className="magazine-reveal-text mt-8 font-serif text-base leading-[1.7] text-ink/75 md:text-lg">
                    {item.body}
                  </p>
                  ) : null}
                </SectionReveal>
              );
            }

            if (stack) {
              return (
                <SectionReveal
                  as="li"
                  key={`craft-${i}`}
                  delay={i * 60}
                  className="magazine-section space-y-8"
                >
                  {item.image ? (
                  <div className={`magazine-reveal-media relative overflow-hidden bg-[#f0f0f0] ${aspectCls}`}>
                    <FadeImage
                      src={item.image}
                      alt=""
                      fill
                      className="object-cover"
                      sizes="(max-width:1024px) 92vw, 50vw"
                    />
                    {titleDisplay ? (
                    <div className="absolute inset-0 flex items-center justify-center bg-ink/10">
                      <span className="text-[13px] font-medium uppercase tracking-[0.4em] text-white drop-shadow-sm md:text-sm">
                        {titleDisplay}
                      </span>
                    </div>
                    ) : null}
                  </div>
                  ) : null}
                  {item.body ? (
                  <p className="magazine-reveal-text max-w-md font-serif text-base leading-[1.7] text-ink/75 md:text-lg lg:text-xl">
                    {item.body}
                  </p>
                  ) : null}
                </SectionReveal>
              );
            }

            return (
              <SectionReveal
                as="li"
                key={`craft-${i}`}
                delay={i * 60}
                className={`magazine-section lg:grid lg:grid-cols-12 lg:items-center lg:gap-12 lg:py-16 xl:gap-20 ${
                  i > 0 ? "lg:border-t lg:border-ink/10" : ""
                }`}
              >
                {item.image ? (
                <div
                  className={`magazine-reveal-media relative overflow-hidden bg-[#f0f0f0] ${aspectCls} lg:col-span-6 ${
                    imageRight ? "lg:col-start-7 lg:row-start-1" : ""
                  }`}
                >
                  <FadeImage
                    src={item.image}
                    alt=""
                    fill
                    className="object-cover"
                    sizes="(max-width:1024px) 92vw, 50vw"
                  />
                  {titleDisplay ? (
                  <div className="absolute inset-0 flex items-center justify-center bg-ink/10">
                    <span className="text-[13px] font-medium uppercase tracking-[0.4em] text-white drop-shadow-sm md:text-sm">
                      {titleDisplay}
                    </span>
                  </div>
                  ) : null}
                </div>
                ) : null}
                <div
                  className={`magazine-reveal-text mt-8 lg:col-span-5 lg:mt-0 ${
                    imageRight
                      ? "lg:col-start-1 lg:row-start-1 lg:pr-4"
                      : "lg:col-start-8"
                  }`}
                >
                  {!item.image && titleDisplay ? (
                    <p className="mb-3 text-[13px] font-medium uppercase tracking-[0.4em] text-ink">
                      {titleDisplay}
                    </p>
                  ) : null}
                  {item.body ? (
                  <p className="font-serif text-base leading-[1.7] text-ink/75 md:text-lg lg:text-xl">
                    {item.body}
                  </p>
                  ) : null}
                </div>
              </SectionReveal>
            );
          })}
        </ul>
      </SectionReveal>
      ) : null}

      {/* Our Values — stack phone / image+copy side-by-side desktop */}
      <SectionReveal
        as="section"
        className="magazine-section mt-8 w-full border-t border-ink/10 md:mt-16 lg:mt-8"
      >
        <div className="mx-auto grid max-w-[1400px] lg:grid-cols-12 lg:items-center lg:gap-12 lg:px-10 lg:py-24 xl:gap-16">
          <div className="magazine-reveal-media relative aspect-[4/5] w-full overflow-hidden lg:col-span-7 lg:aspect-[5/4]">
            <FadeImage
              src="/editorial/values-cotton.png"
              alt=""
              fill
              className="object-cover"
              sizes="(max-width:1024px) 100vw, 58vw"
            />
          </div>
          <div className="magazine-reveal-text px-6 py-14 md:py-20 lg:col-span-5 lg:px-0 lg:py-0">
            <h2 className="font-serif text-3xl tracking-tight text-ink md:text-4xl">
              Our Values
            </h2>
            <p className="mt-6 font-serif text-base leading-[1.7] text-ink/70 md:text-lg">
              We produce once per season. When a size sells through, it stays
              gone. Cloth from loom and dye vat — never rushed into restock
              cycles. Fair paced work for the people who make each piece.
            </p>
            <Link
              href="/about"
              className="cta-link mt-10"
            >
              Read more
            </Link>
          </div>
        </div>
      </SectionReveal>
    </article>
  );
}
