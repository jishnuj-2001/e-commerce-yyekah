"use client";

import type { PublicCollection } from "@/lib/collections-api";
import ProductSlideCarousel from "@/components/product-slide-carousel";
import { FadeImage } from "@/components/fade-image";
import DualImageAuto from "@/components/dual-image-auto";
import SectionReveal from "@/components/section-reveal";
import { formatINR } from "@/lib/format";
import Link from "next/link";
import { editionCtaLabel, EDITION_SHOP_HINT } from "@/lib/collection-cta";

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
  collection,
}: {
  collection: PublicCollection;
}) {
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

  const fullScreenHeroCls =
    "h-[calc(100svh-5.5rem)] min-h-[70svh] w-full max-h-[calc(100svh-5.5rem)] sm:h-[calc(100dvh-5.5rem)] sm:max-h-[calc(100dvh-5.5rem)]";

  const tallHero =
    heroAspect === "full" ||
    heroHeight === "full" ||
    heroAspect === "21/9" ||
    heroHeight === "tall" ||
    heroHeight === "full";

  const heroFrameCls = tallHero
    ? fullScreenHeroCls
    : heroAspect === "16/9"
      ? "aspect-video w-full max-h-[72vh]"
      : heroAspect === "3/4"
        ? "aspect-[3/4] mx-auto w-full max-w-5xl max-h-[80vh]"
        : heroAspect === "1/1"
          ? "aspect-square mx-auto w-full max-w-3xl max-h-[70vh]"
          : heroAspect === "4/5"
            ? "aspect-[4/5] w-full max-h-[85svh]"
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
  const midAspect = String(midSection?.aspect || "21/9");
  const midFrameCls =
    midAspect === "3/4"
      ? "relative mx-auto aspect-[3/4] w-full max-w-3xl overflow-hidden"
      : midAspect === "1/1"
        ? "relative mx-auto aspect-square w-full max-w-xl overflow-hidden"
        : midAspect === "16/9"
          ? "relative aspect-video w-full overflow-hidden"
          : "relative h-[50vh] min-h-[280px] w-full overflow-hidden sm:h-[55vh] lg:h-[70vh]";

  const storyOrientation = String(storySection?.orientation || "image-right");
  const storyStack = storyOrientation === "stack";

  function craftAspectCls(aspect: string) {
    if (aspect === "4/5") return "aspect-[4/5]";
    if (aspect === "3/4") return "aspect-[3/4]";
    if (aspect === "16/9") return "aspect-video";
    return "aspect-square lg:aspect-[4/5]";
  }

  const products = collection.products || [];
  const slideA = products.slice(0, 4);
  const slideB = products.slice(4, 8);
  const feature = products[0];
  const featureB = products[1] || products[0];

  const heroTitle = String(
    (heroSection?.title as string) || "",
  ).trim();
  const editionShopCta = editionCtaLabel(
    (heroSection?.ctaLabel as string) || ctaLabel || "",
  );

  return (
    <article className="w-full bg-paper">
      {heroBannerUrl ? (
      <header className={`relative overflow-hidden bg-ink ${heroFrameCls}`}>
        <FadeImage
          src={heroBannerUrl}
          alt=""
          fill
          priority
          className={heroImageCls}
          sizes="100vw"
        />
        <div className="absolute inset-0 bg-ink/15" />
        {heroTitleInImage && heroTitleMode !== "none" ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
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
          <div className="absolute inset-x-0 bottom-0 flex flex-col items-center gap-5 px-4 pb-10 sm:pb-12 md:pb-14">
            <Link
              href={(heroSection?.ctaHref as string) || href}
              className="cta-link-on-dark"
            >
              {editionShopCta}
            </Link>
            <Link href="/collections" className="cta-link-on-dark opacity-75">
              All collections
            </Link>
          </div>
        ) : null}
      </header>
      ) : null}

      {storyBody || storyTitle || slideA.length > 0 ? (
      <SectionReveal
        as="section"
        className={`mx-auto w-full max-w-[1400px] ${
          storyStack
            ? "flex flex-col"
            : "grid lg:grid-cols-12 lg:items-center lg:gap-10 lg:px-10 lg:py-24 xl:gap-16"
        }`}
      >
        {storyBody || storyTitle ? (
        <div
          className={`px-6 py-16 lg:px-0 lg:py-0 ${
            storyStack ? "" : "lg:col-span-5 xl:col-span-5"
          }`}
        >
          {storyTitle ? (
            <h2 className="mb-4 font-serif text-2xl text-ink">{storyTitle}</h2>
          ) : null}
          {storyBody ? (
            <p className="font-serif text-lg font-normal leading-[1.65] tracking-tight text-ink md:text-xl md:leading-[1.6] lg:text-[1.35rem]">
              {storyBody}
            </p>
          ) : null}
        </div>
        ) : null}
        {slideA.length > 0 ? (
          <div
            className={`pb-16 lg:pb-0 ${
              storyStack ? "px-4 sm:px-6" : "lg:col-span-7 xl:col-span-7"
            }`}
          >
            <p className="mb-6 text-center text-[11px] leading-relaxed text-ink/45 lg:text-left">
              {EDITION_SHOP_HINT}
            </p>
            <ProductSlideCarousel products={slideA} wide />
          </div>
        ) : null}
      </SectionReveal>
      ) : null}

      {/* Mid look — preset aspect + CTA */}
      {midImage ? (
        <SectionReveal as="section" className="relative w-full">
          <div className={midFrameCls}>
            <FadeImage
              src={String(midImage)}
              alt=""
              fill
              className="object-cover"
              sizes="100vw"
            />
          </div>
          {editionShopCta ? (
            <div className="flex flex-col items-center gap-6 px-6 py-12 md:py-16 lg:py-20">
              <Link href={href} className="cta-link">
                {editionShopCta}
              </Link>
              <Link href="/collections" className="cta-link-muted">
                All collections
              </Link>
            </div>
          ) : null}
        </SectionReveal>
      ) : null}

      {/* Featured pair — vertical phone / horizontal desktop */}
      {feature ? (
        <SectionReveal
          as="section"
          className="mx-auto grid w-full max-w-[1400px] gap-12 px-4 pb-16 sm:px-6 lg:grid-cols-2 lg:items-end lg:gap-10 lg:px-10 lg:pb-28 xl:gap-16"
        >
          <Link href={`/product/${feature.id}`} className="group block">
            <div className="relative aspect-[3/4] overflow-hidden lg:aspect-[4/5]">
              <DualImageAuto
                images={feature.images}
                alt={feature.name}
                className="absolute inset-0"
                sizes="(max-width:1024px) 92vw, 50vw"
              />
            </div>
            <div className="mt-4 flex items-baseline justify-between gap-4">
              <h3 className="truncate font-serif text-[15px] text-ink md:text-base">
                {feature.name}
              </h3>
              <p className="text-[13px] tabular-nums text-ink/60">
                {formatINR(feature.price)}
              </p>
            </div>
          </Link>

          {featureB && featureB.id !== feature.id ? (
            <Link
              href={`/product/${featureB.id}`}
              className="group block lg:pb-16"
            >
              <div className="relative mx-auto aspect-[3/4] max-w-md overflow-hidden lg:ml-auto lg:mr-0 lg:max-w-lg">
                <DualImageAuto
                  images={featureB.images}
                  alt={featureB.name}
                  className="absolute inset-0"
                  sizes="(max-width:1024px) 92vw, 40vw"
                />
              </div>
              <div className="mt-4 flex items-baseline justify-between gap-4 lg:ml-auto lg:max-w-lg">
                <h3 className="truncate font-serif text-[15px] text-ink md:text-base">
                  {featureB.name}
                </h3>
                <p className="text-[13px] tabular-nums text-ink/60">
                  {formatINR(featureB.price)}
                </p>
              </div>
            </Link>
          ) : slideB.length > 0 ? (
            <div className="lg:pb-8">
              <ProductSlideCarousel products={slideB} intervalMs={4800} wide />
            </div>
          ) : null}
        </SectionReveal>
      ) : null}

      {slideB.length > 0 && featureB && featureB.id !== feature?.id ? (
        <SectionReveal
          as="section"
          className="mx-auto max-w-[720px] pb-20 lg:max-w-[900px] lg:pb-28"
        >
          <ProductSlideCarousel products={slideB} intervalMs={4800} wide />
        </SectionReveal>
      ) : null}

      {/* Our Craft — only authored craft cards */}
      {craftItems.length > 0 ? (
      <SectionReveal
        as="section"
        className="w-full px-4 pb-8 sm:px-6 md:px-10 lg:px-12 lg:pb-16"
      >
        <h2 className="mb-10 text-left font-serif text-2xl font-normal tracking-tight text-ink md:mb-14 md:text-3xl lg:mx-auto lg:mb-20 lg:max-w-[1400px] lg:text-4xl">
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
                  className={`mx-auto w-full max-w-xl ${
                    i > 0 ? "lg:border-t lg:border-ink/10 lg:pt-16" : ""
                  }`}
                >
                  {item.image ? (
                  <div className={`relative overflow-hidden bg-[#f0f0f0] ${aspectCls}`}>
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
                    <p className="text-[13px] font-medium uppercase tracking-[0.4em] text-ink">
                      {titleDisplay}
                    </p>
                  ) : null}
                  {item.body ? (
                  <p className="mt-8 font-serif text-base leading-[1.7] text-ink/75 md:text-lg">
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
                  className="space-y-8"
                >
                  {item.image ? (
                  <div className={`relative overflow-hidden bg-[#f0f0f0] ${aspectCls}`}>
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
                  <p className="max-w-md font-serif text-base leading-[1.7] text-ink/75 md:text-lg lg:text-xl">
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
                className={`lg:grid lg:grid-cols-12 lg:items-center lg:gap-12 lg:py-16 xl:gap-20 ${
                  i > 0 ? "lg:border-t lg:border-ink/10" : ""
                }`}
              >
                {item.image ? (
                <div
                  className={`relative overflow-hidden bg-[#f0f0f0] ${aspectCls} lg:col-span-6 ${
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
                  className={`mt-8 lg:col-span-5 lg:mt-0 ${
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
        className="mt-8 w-full border-t border-ink/10 md:mt-16 lg:mt-8"
      >
        <div className="mx-auto grid max-w-[1400px] lg:grid-cols-12 lg:items-center lg:gap-12 lg:px-10 lg:py-24 xl:gap-16">
          <div className="relative aspect-[4/5] w-full overflow-hidden lg:col-span-7 lg:aspect-[5/4]">
            <FadeImage
              src="/editorial/values-cotton.png"
              alt=""
              fill
              className="object-cover"
              sizes="(max-width:1024px) 100vw, 58vw"
            />
          </div>
          <div className="px-6 py-14 md:py-20 lg:col-span-5 lg:px-0 lg:py-0">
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
