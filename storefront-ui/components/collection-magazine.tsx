"use client";

import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import type {
  CollectionSection,
  PublicCollection,
} from "@/lib/collections-api";
import { getCollectionBySlugClient } from "@/lib/collections-api";
import ProductSlideCarousel from "@/components/product-slide-carousel";
import { FadeImage } from "@/components/fade-image";
import EditorialProductLink from "@/components/editorial-product-link";
import SectionReveal from "@/components/section-reveal";
import { CollectionMagazineSkeleton } from "@/components/skeletons";
import { CollectionHero } from "@/components/collection-hero";
import { CollectionOverviewBand } from "@/components/collection-overview-band";
import { CollectionStoriesBand } from "@/components/collection-stories-band";
import { CollectionReelsBand } from "@/components/collection-reels-band";
import { CollectionLookbookGrid } from "@/components/collection-lookbook-grid";
import { CollectionCraftNotes } from "@/components/collection-craft-notes";
import { CollectionCloseBand } from "@/components/collection-close-band";
import { MagazineSectionHeader } from "@/components/magazine-section-header";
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

function sectionVisible(section: CollectionSection): boolean {
  return section.visible !== false;
}

function objectPosClass(pos: string | undefined): string {
  const p = String(pos || "center");
  if (p === "top") return "object-top";
  if (p === "bottom") return "object-bottom";
  if (p === "left") return "object-left";
  if (p === "right") return "object-right";
  return "object-center";
}

function objectFitClass(fit: string | undefined): string {
  return String(fit || "cover") === "contain" ? "object-contain" : "object-cover";
}

function contentPosClass(pos: string | undefined): string {
  const p = String(pos || "center");
  const map: Record<string, string> = {
    "top-left": "items-start justify-start text-left",
    "top-center": "items-start justify-center text-center",
    "top-right": "items-start justify-end text-right",
    center: "items-center justify-center text-center",
    "bottom-left": "items-end justify-start text-left",
    "bottom-center": "items-end justify-center text-center",
    "bottom-right": "items-end justify-end text-right",
  };
  return map[p] || map.center;
}

function viewportFrameStyle(pct: number | undefined, fallbackFull: boolean) {
  const n = Number(pct);
  if (Number.isFinite(n) && n > 0 && n < 100) {
    return {
      height: `${n}svh`,
      minHeight: `${Math.max(12, n)}svh`,
      maxHeight: `${n}svh`,
    } as CSSProperties;
  }
  if (fallbackFull || n >= 100) {
    return undefined;
  }
  return undefined;
}

type MagProduct = PublicCollection["products"][number] & {
  currencyCode?: string;
};

function craftAspectCls(aspect: string) {
  if (aspect === "4/5") return "aspect-[4/5]";
  if (aspect === "3/4") return "aspect-[3/4]";
  if (aspect === "16/9") return "aspect-video";
  return "aspect-square lg:aspect-[4/5]";
}

function midFrameCls(aspect: string) {
  if (aspect === "3/4")
    return "relative mx-auto aspect-[3/4] w-full max-w-3xl overflow-hidden";
  if (aspect === "1/1")
    return "relative mx-auto aspect-square w-full max-w-2xl overflow-hidden";
  if (aspect === "16/9")
    return "relative aspect-video w-full overflow-hidden";
  return "relative h-[42vh] min-h-[240px] w-full overflow-hidden sm:h-[50vh] lg:h-[60vh]";
}

function revealVariant(
  section: CollectionSection,
): "rise" | "fade" | "fade-up" | "slide" | "fade-down" | "fade-left" | "fade-right" | undefined {
  const r = String(section.reveal || "fade-up");
  if (r === "none") return undefined;
  if (r === "fade") return "fade";
  if (r === "fade-up") return "fade-up";
  if (r === "fade-down") return "fade-down";
  if (r === "fade-left") return "fade-left";
  if (r === "fade-right") return "fade-right";
  if (r === "slide") return "slide";
  return "rise";
}

function mediaRevealClass(section: CollectionSection): string {
  const r = String(section.revealMedia || section.reveal || "fade-up");
  if (r === "none") return "magazine-reveal-media reveal-none";
  if (r === "fade") return "magazine-reveal-media reveal-fade";
  if (r === "fade-down") return "magazine-reveal-media reveal-fade-down";
  if (r === "fade-left") return "magazine-reveal-media reveal-fade-left";
  if (r === "fade-right") return "magazine-reveal-media reveal-fade-right";
  return "magazine-reveal-media";
}

function textRevealClass(section: CollectionSection): string {
  const r = String(section.revealText || section.reveal || "fade-up");
  if (r === "none") return "magazine-reveal-text reveal-none";
  if (r === "fade") return "magazine-reveal-text reveal-fade";
  if (r === "fade-down") return "magazine-reveal-text reveal-fade-down";
  if (r === "fade-left") return "magazine-reveal-text reveal-fade-left";
  if (r === "fade-right") return "magazine-reveal-text reveal-fade-right";
  return "magazine-reveal-text";
}

function productsForRail(
  section: CollectionSection,
  all: MagProduct[],
  featuredIds: string[],
): MagProduct[] {
  const railIds = Array.isArray(section.productIds)
    ? (section.productIds as string[]).filter(Boolean)
    : [];
  if (railIds.length) {
    const byId = new Map(all.map((p) => [p.id, p]));
    return railIds.map((id) => byId.get(id)).filter(Boolean) as MagProduct[];
  }
  if (featuredIds.length) {
    const byId = new Map(all.map((p) => [p.id, p]));
    const ordered = featuredIds
      .map((id) => byId.get(id))
      .filter(Boolean) as MagProduct[];
    return ordered.length ? ordered : all;
  }
  return all;
}

/**
 * Collection / home blog — renders sectionsJson in saved order.
 * Empty text fields stay empty — no placeholder copy.
 */
export default function CollectionMagazine({
  collection: initial,
  previewMode = false,
}: {
  collection: PublicCollection;
  /** Staff / editor preview — keep draft payload; skip markets re-fetch. */
  previewMode?: boolean;
}) {
  const [collection, setCollection] = useState(initial);
  const marketsOn = !previewMode && isMarketsEnabled();
  const [contentReady, setContentReady] = useState(!marketsOn);
  const marketReady = useMarketStore((s) => s.ready);
  const marketHandle = useMarketStore((s) => s.market?.handle ?? "");
  const marketCurrency = useMarketStore(
    (s) => s.market?.currencyCode?.toUpperCase() ?? "INR",
  );

  useEffect(() => {
    setCollection(initial);
    if (!marketsOn) setContentReady(true);
  }, [initial, marketsOn]);

  useEffect(() => {
    if (!marketsOn) {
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
  }, [initial.slug, marketReady, marketHandle, marketsOn]);

  if (marketsOn && !contentReady) {
    return <CollectionMagazineSkeleton />;
  }

  const priceCurrency = (code?: string | null) => code || marketCurrency;
  const look = collection.look || {};
  const ctaLabel = String(look.ctaLabel || "").trim();
  const templateId =
    String((look as { templateId?: string }).templateId || "default") ||
    "default";
  const href = shopHref(collection.periodCode);
  const period = collection.periodCode?.trim() || null;
  const rawSections = Array.isArray(collection.sections)
    ? collection.sections
    : [];
  const usesDefaultBands = rawSections.some(
    (s) =>
      s.type === "craft_notes" ||
      s.type === "overview" ||
      s.type === "stories" ||
      s.type === "reels" ||
      s.key === "photoshoot" ||
      s.key === "overview" ||
      s.key === "craft" ||
      s.key === "hero" ||
      s.key === "stories" ||
      s.key === "lookbook" ||
      s.key === "shop" ||
      s.key === "close",
  );

  /** Insert overview between hero and photoshoot when missing (older saves). */
  const allSections: CollectionSection[] = (() => {
    if (!usesDefaultBands) return rawSections;
    const hasOverview = rawSections.some(
      (s) => s.type === "overview" || s.key === "overview",
    );
    if (hasOverview) return rawSections;
    const out: CollectionSection[] = [];
    let inserted = false;
    for (const s of rawSections) {
      out.push(s);
      if (!inserted && (s.type === "hero" || s.key === "hero")) {
        out.push({
          key: "overview",
          type: "overview",
          visible: true,
          title: "The season",
          body:
            String(collection.subtitle || "").trim() ||
            "Campaign stills — paced looks across the drop.",
          galleryUrls: [],
          reveal: "fade-up",
        });
        inserted = true;
      }
    }
    if (!inserted) {
      out.splice(1, 0, {
        key: "overview",
        type: "overview",
        visible: true,
        title: "The season",
        body: String(collection.subtitle || "").trim(),
        galleryUrls: [],
        reveal: "fade-up",
      });
    }
    return out;
  })();

  const featuredIds = Array.isArray(
    (look as { featuredProductIds?: string[] }).featuredProductIds,
  )
    ? ((look as { featuredProductIds?: string[] }).featuredProductIds as string[])
    : [];

  const products: MagProduct[] = (collection.products || []).map((p) => ({
    ...p,
    currencyCode: priceCurrency(p.currencyCode),
  }));

  const editionShopCta = editionCtaLabel(ctaLabel);

  function renderHero(section: CollectionSection, key: string) {
    return (
      <CollectionHero
        key={key}
        section={section}
        collectionTitle={collection.title}
        subtitle={collection.subtitle}
        period={period}
        heroImageUrl={collection.heroImageUrl}
        mobileHeroImageUrl={collection.mobileHeroImageUrl}
        shopHref={href}
      />
    );
  }

  function renderEditorial(section: CollectionSection, key: string) {
    const storyBody = String(section.body || "").trim();
    const storyTitle = String(section.title || "").trim();
    const storyOrientation = String(section.orientation || "image-right");
    const storyStack = storyOrientation === "stack";
    const slideProducts = productsForRail(section, products, featuredIds).slice(
      0,
      2,
    );
    if (!storyBody && !storyTitle && slideProducts.length === 0) return null;
    const variant = revealVariant(section);
    const layoutCls = `magazine-section mx-auto w-full max-w-[1400px] px-4 py-14 sm:px-6 sm:py-16 lg:px-10 lg:py-20 ${
      storyStack
        ? "flex flex-col gap-10"
        : "grid gap-10 lg:grid-cols-12 lg:items-center lg:gap-12 xl:gap-16"
    }`;

    return (
      <SectionReveal
        key={key}
        as="section"
        variant={variant || "rise"}
        className={layoutCls}
      >
        {storyBody || storyTitle ? (
          <div
            className={`${textRevealClass(section)} ${
              storyStack ? "" : "lg:col-span-5 xl:col-span-5"
            }`}
          >
            {storyTitle ? (
              <h2 className="mb-3 font-serif text-xl text-ink sm:mb-4 sm:text-2xl">
                {storyTitle}
              </h2>
            ) : null}
            {storyBody ? (
              <p className="font-serif text-base font-normal leading-[1.65] tracking-tight text-ink sm:text-lg sm:leading-[1.6] md:text-xl lg:text-[1.35rem]">
                {storyBody}
              </p>
            ) : null}
          </div>
        ) : null}
        {slideProducts.length > 0 ? (
          <div
            className={`${mediaRevealClass(section)} flex flex-col items-center ${
              storyStack ? "" : "lg:col-span-7 lg:items-start xl:col-span-7"
            }`}
          >
            <p className="mb-6 w-full text-center text-[11px] leading-relaxed text-ink/45 lg:text-left">
              {EDITION_SHOP_HINT}
            </p>
            <ProductSlideCarousel products={slideProducts} wide />
          </div>
        ) : null}
      </SectionReveal>
    );
  }

  function renderLookbook(section: CollectionSection, key: string) {
    const desktop =
      String(section.imageUrl || "").trim() ||
      String(section.mobileImageUrl || "").trim();
    const mobile =
      String(section.mobileImageUrl || "").trim() || desktop;
    if (!desktop) return null;
    const midTitle = String(section.title || "").trim();
    const midBody = String(section.body || "").trim();
    const midAspect = String(section.aspect || "21/9");
    const frame = midFrameCls(midAspect);
    const variant = revealVariant(section);

    return (
      <SectionReveal
        key={key}
        as="section"
        variant={variant || "rise"}
        className="magazine-section relative w-full"
      >
        <div className={`${mediaRevealClass(section)} ${frame}`}>
          {desktop !== mobile ? (
            <>
              <FadeImage
                src={desktop}
                alt=""
                fill
                className="hidden object-cover sm:block"
                sizes="100vw"
              />
              <FadeImage
                src={mobile}
                alt=""
                fill
                className="object-cover sm:hidden"
                sizes="100vw"
              />
            </>
          ) : (
            <FadeImage
              src={desktop}
              alt=""
              fill
              className="object-cover"
              sizes="100vw"
            />
          )}
        </div>
        {midTitle || midBody ? (
          <div className={`${textRevealClass(section)} mx-auto max-w-[720px] px-4 py-10 text-center sm:px-6 sm:py-12`}>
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
          <div className={`${textRevealClass(section)} flex flex-col items-center gap-5 px-6 pb-12 pt-2 md:pb-16`}>
            <Link href={href} className="cta-link">
              {editionShopCta}
            </Link>
          </div>
        ) : null}
      </SectionReveal>
    );
  }

  function renderProductRail(section: CollectionSection, key: string) {
    const rail = productsForRail(section, products, featuredIds);
    if (!rail.length) return null;
    const title = String(section.title || "").trim();
    const body = String(section.body || "").trim();
    const pair = rail.slice(0, 2);
    const rest = rail.slice(2, 4);
    const variant = revealVariant(section);

    return (
      <div key={key}>
        {title || body ? (
          <SectionReveal
            as="section"
            variant={variant || "rise"}
            className="magazine-section mx-auto max-w-[1400px] px-4 pb-2 pt-10 sm:px-6 lg:px-10"
          >
            <MagazineSectionHeader eyebrow={title} body={body} />
          </SectionReveal>
        ) : null}
        {pair[0] ? (
          <SectionReveal
            as="section"
            variant={variant || "rise"}
            className="magazine-section magazine-product-stagger mx-auto grid w-full max-w-[1400px] gap-10 px-4 py-12 sm:px-6 sm:py-14 lg:grid-cols-2 lg:items-end lg:justify-items-center lg:gap-x-16 lg:gap-y-10 lg:px-10 lg:py-20 xl:gap-x-20"
          >
            <EditorialProductLink
              id={pair[0].id}
              name={pair[0].name}
              price={pair[0].price}
              currencyCode={pair[0].currencyCode}
              images={pair[0].images}
              className="magazine-product-slot lg:justify-self-end"
              frameClassName="magazine-product-frame"
              sizes="(max-width:1024px) 92vw, 448px"
            />
            {pair[1] ? (
              <EditorialProductLink
                id={pair[1].id}
                name={pair[1].name}
                price={pair[1].price}
                currencyCode={pair[1].currencyCode}
                images={pair[1].images}
                className="magazine-product-slot lg:justify-self-start"
                frameClassName="magazine-product-frame"
                sizes="(max-width:1024px) 92vw, 448px"
              />
            ) : rest.length > 0 ? (
              <div className="magazine-product-slot lg:justify-self-start">
                <ProductSlideCarousel products={rest} intervalMs={4800} wide />
              </div>
            ) : null}
          </SectionReveal>
        ) : null}
        {rest.length > 0 && pair[1] ? (
          <SectionReveal
            as="section"
            className="magazine-section mx-auto pb-20 lg:pb-28"
          >
            <div className={`${mediaRevealClass(section)} magazine-product-slot`}>
              <ProductSlideCarousel products={rest} intervalMs={4800} wide />
            </div>
          </SectionReveal>
        ) : null}
      </div>
    );
  }

  function renderCraft(section: CollectionSection, key: string, i: number) {
    const title = String(section.title || "").trim();
    const body = String(section.body || "").trim();
    const image = String(section.imageUrl || "").trim();
    if (!title && !body && !image) return null;
    const o = String(section.orientation || "image-left");
    const stack = o === "stack";
    const overlay = o === "overlay";
    const alternate =
      String(section.preset || "") === "craft-alternate" || o === "image-left";
    const imageRight =
      o === "image-right" || (alternate && !stack && !overlay && i % 2 === 1);
    const aspectCls = craftAspectCls(String(section.aspect || "1/1"));
    const titleDisplay = title ? title.toUpperCase() : "";
    const variant = revealVariant(section);

    if (overlay) {
      return (
        <SectionReveal
          as="li"
          key={key}
          delay={i * 60}
          variant={variant || "rise"}
          className="magazine-section mx-auto w-full max-w-2xl"
        >
          {image ? (
            <div
              className={`${mediaRevealClass(section)} relative overflow-hidden bg-[#f0f0f0] ${aspectCls}`}
            >
              <FadeImage
                src={image}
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
            <p className={`${textRevealClass(section)} text-[13px] font-medium uppercase tracking-[0.4em] text-ink`}>
              {titleDisplay}
            </p>
          ) : null}
          {body ? (
            <p className={`${textRevealClass(section)} mt-8 font-serif text-base leading-[1.7] text-ink/75 md:text-lg`}>
              {body}
            </p>
          ) : null}
        </SectionReveal>
      );
    }

    if (stack) {
      return (
        <SectionReveal
          as="li"
          key={key}
          delay={i * 60}
          variant={variant || "rise"}
          className="magazine-section space-y-8"
        >
          {image ? (
            <div
              className={`${mediaRevealClass(section)} relative overflow-hidden bg-[#f0f0f0] ${aspectCls}`}
            >
              <FadeImage
                src={image}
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
          {body ? (
            <p className={`${textRevealClass(section)} max-w-md font-serif text-base leading-[1.7] text-ink/75 md:text-lg lg:text-xl`}>
              {body}
            </p>
          ) : null}
        </SectionReveal>
      );
    }

    return (
      <SectionReveal
        as="li"
        key={key}
        delay={i * 60}
        variant={variant || "rise"}
        className="magazine-section lg:grid lg:grid-cols-12 lg:items-center lg:gap-12 lg:py-16 xl:gap-20"
      >
        {image ? (
          <div
            className={`${mediaRevealClass(section)} relative overflow-hidden bg-[#f0f0f0] ${aspectCls} lg:col-span-6 ${
              imageRight ? "lg:col-start-7 lg:row-start-1" : ""
            }`}
          >
            <FadeImage
              src={image}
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
          className={`${textRevealClass(section)} mt-8 lg:col-span-5 lg:mt-0 ${
            imageRight
              ? "lg:col-start-1 lg:row-start-1 lg:pr-4"
              : "lg:col-start-8"
          }`}
        >
          {!image && titleDisplay ? (
            <p className="mb-3 text-[13px] font-medium uppercase tracking-[0.4em] text-ink">
              {titleDisplay}
            </p>
          ) : null}
          {body ? (
            <p className="font-serif text-base leading-[1.7] text-ink/75 md:text-lg lg:text-xl">
              {body}
            </p>
          ) : null}
        </div>
      </SectionReveal>
    );
  }

  function renderQuote(section: CollectionSection, key: string) {
    const body = String(section.body || "").trim();
    if (!body) return null;
    return (
      <SectionReveal
        key={key}
        as="section"
        variant={revealVariant(section) || "rise"}
        className="magazine-section mx-auto max-w-3xl px-6 py-16 text-center"
      >
        <p className="font-serif text-2xl leading-[1.5] tracking-tight text-ink md:text-3xl">
          {body}
        </p>
      </SectionReveal>
    );
  }

  function renderDivider(key: string) {
    return (
      <div
        key={key}
        className="mx-auto my-4 h-px w-full max-w-[1400px] bg-ink/10"
        aria-hidden
      />
    );
  }

  function renderValues(key: string) {
    return (
      <SectionReveal
        key={key}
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
            <Link href="/about" className="cta-link mt-10">
              Read more
            </Link>
          </div>
        </div>
      </SectionReveal>
    );
  }

  function renderPhotoshoot(section: CollectionSection, key: string) {
    const desktop =
      String(section.imageUrl || "").trim() ||
      String(section.mobileImageUrl || "").trim();
    const mobile = String(section.mobileImageUrl || "").trim() || desktop;
    const rail = productsForRail(section, products, featuredIds);
    if (!desktop && !rail.length) return null;
    const midTitle = String(section.title || "").trim();
    const midBody = String(section.body || "").trim();
    const pct = Number(section.viewportHeightPct);
    const stack = String(section.orientation || "") === "stack";
    const frameStyle = viewportFrameStyle(
      Number.isFinite(pct) ? pct : 55,
      false,
    );
    const imgFit = objectFitClass(section.imageFit as string | undefined);
    const imgPos = objectPosClass(section.imagePosition as string | undefined);
    const variant = revealVariant(section);

    return (
      <SectionReveal
        key={key}
        as="section"
        variant={variant || "rise"}
        className={`magazine-section relative w-full ${
          stack ? "flex flex-col gap-8" : ""
        }`}
      >
        {desktop ? (
          <div
            className={`${mediaRevealClass(section)} relative w-full overflow-hidden bg-ink/5 ${
              stack
                ? "mx-auto max-w-3xl aspect-[3/4]"
                : frameStyle
                  ? ""
                  : midFrameCls(String(section.aspect || "21/9"))
            }`}
            style={stack ? undefined : frameStyle}
          >
            {desktop !== mobile ? (
              <>
                <FadeImage
                  src={desktop}
                  alt=""
                  fill
                  className={`hidden sm:block ${imgFit} ${imgPos}`}
                  sizes="100vw"
                />
                <FadeImage
                  src={mobile}
                  alt=""
                  fill
                  className={`sm:hidden ${imgFit} ${imgPos}`}
                  sizes="100vw"
                />
              </>
            ) : (
              <FadeImage
                src={desktop}
                alt=""
                fill
                className={`${imgFit} ${imgPos}`}
                sizes="100vw"
              />
            )}
          </div>
        ) : null}
        {(midTitle || midBody) && (
          <div
            className={`${textRevealClass(section)} mx-auto max-w-[720px] px-4 py-6 text-center sm:px-6`}
          >
            {midTitle ? (
              <h2 className="font-serif text-2xl tracking-tight text-ink md:text-3xl">
                {midTitle}
              </h2>
            ) : null}
            {midBody ? (
              <p className="mt-3 font-serif text-base leading-[1.7] text-ink/70 md:text-lg">
                {midBody}
              </p>
            ) : null}
          </div>
        )}
        {rail.length > 0 ? (
          <div
            className={`${mediaRevealClass(section)} mx-auto w-full max-w-[1400px] px-4 pb-12 sm:px-6 lg:px-10`}
          >
            <ProductSlideCarousel products={rail.slice(0, 8)} wide />
          </div>
        ) : null}
      </SectionReveal>
    );
  }

  function renderSpotlight(section: CollectionSection, key: string) {
    const rail = productsForRail(section, products, featuredIds);
    if (!rail.length) return null;
    const title = String(section.title || "").trim();
    const body = String(section.body || "").trim();
    const variant = revealVariant(section);
    const runway = templateId === "runway";

    return (
      <SectionReveal
        key={key}
        as="section"
        variant={variant || "rise"}
        className="magazine-section mx-auto w-full max-w-[1400px] px-4 py-14 sm:px-6 sm:py-16 lg:px-10 lg:py-20"
      >
        {title || body ? (
          <div
            className={`${textRevealClass(section)} mb-10 ${
              runway ? "text-center" : "text-left"
            }`}
          >
            {title ? (
              <h2
                className={`font-serif tracking-tight text-ink ${
                  runway
                    ? "text-3xl uppercase tracking-[0.12em] md:text-4xl"
                    : "text-2xl md:text-3xl"
                }`}
              >
                {title}
              </h2>
            ) : null}
            {body ? (
              <p className="mt-3 max-w-2xl font-serif text-base leading-[1.7] text-ink/70 md:mx-auto">
                {body}
              </p>
            ) : null}
          </div>
        ) : null}
        <div
          className={`${mediaRevealClass(section)} ${
            runway
              ? "flex gap-6 overflow-x-auto pb-2 snap-x"
              : "grid gap-8 sm:grid-cols-2 lg:grid-cols-3"
          }`}
        >
          {rail.slice(0, runway ? 6 : 3).map((p) => (
            <div
              key={p.id}
              className={runway ? "w-[70vw] max-w-sm shrink-0 snap-start" : ""}
            >
              <EditorialProductLink
                id={p.id}
                name={p.name}
                price={p.price}
                currencyCode={p.currencyCode}
                images={p.images}
                className="magazine-product-slot"
                frameClassName="magazine-product-frame"
                sizes="(max-width:1024px) 70vw, 360px"
              />
            </div>
          ))}
        </div>
      </SectionReveal>
    );
  }

  function renderCtaBand(section: CollectionSection, key: string) {
    const title = String(section.title || "").trim();
    const body = String(section.body || "").trim();
    const buttons = Array.isArray(section.buttons)
      ? section.buttons.filter((b) => String(b?.label || "").trim())
      : [];
    const fallbackCta = editionCtaLabel(
      String(section.ctaLabel || ctaLabel || ""),
    );
    if (!title && !body && !buttons.length && !fallbackCta) return null;
    const pct = Number(section.viewportHeightPct);
    const frameStyle = viewportFrameStyle(
      Number.isFinite(pct) ? pct : 30,
      false,
    );
    const variant = revealVariant(section);

    return (
      <SectionReveal
        key={key}
        as="section"
        variant={variant || "rise"}
        className="magazine-section relative flex w-full flex-col items-center justify-center bg-ink px-6 py-16 text-center text-white"
        style={frameStyle}
      >
        {title ? (
          <h2
            className={`${textRevealClass(section)} font-serif text-2xl tracking-tight md:text-3xl`}
          >
            {title}
          </h2>
        ) : null}
        {body ? (
          <p className={`${textRevealClass(section)} mt-3 max-w-md text-sm text-white/70`}>
            {body}
          </p>
        ) : null}
        <div className="mt-8 flex flex-wrap items-center justify-center gap-5">
          {buttons.length
            ? buttons.map((b, i) => (
                <Link
                  key={`${b.href}-${i}`}
                  href={String(b.href || href)}
                  className="cta-link-on-dark"
                >
                  {b.label}
                </Link>
              ))
            : fallbackCta ? (
                <Link
                  href={(section.ctaHref as string) || href}
                  className="cta-link-on-dark"
                >
                  {fallbackCta}
                </Link>
              ) : null}
        </div>
      </SectionReveal>
    );
  }

  // Group consecutive craft_story into an "Our Craft" band for nicer headings
  const blocks: ReactNode[] = [];
  let craftBucket: { section: CollectionSection; index: number }[] = [];
  let craftGroup = 0;

  function flushCrafts() {
    if (!craftBucket.length) return;
    const items = craftBucket;
    craftBucket = [];
    const g = craftGroup++;
    blocks.push(
      <SectionReveal
        key={`craft-group-${g}`}
        as="section"
        className="magazine-section w-full px-4 py-14 sm:px-6 sm:py-16 md:px-10 lg:px-12 lg:py-20"
      >
        <h2 className={`${textRevealClass(items[0]?.section || { type: "craft_story" })} mb-10 text-left font-serif text-2xl font-normal tracking-tight text-ink md:mb-14 md:text-3xl lg:mx-auto lg:mb-20 lg:max-w-[1400px] lg:text-4xl`}>
          Our Craft
        </h2>
        <ul className="mx-auto flex max-w-2xl flex-col gap-16 md:gap-24 lg:max-w-[1400px] lg:gap-0">
          {items.map(({ section, index }, i) =>
            renderCraft(section, `craft-${g}-${i}`, index),
          )}
        </ul>
      </SectionReveal>,
    );
  }

  allSections.forEach((section, index) => {
    if (!sectionVisible(section)) return;
    const type = String(section.type || "");
    if (type === "craft_story") {
      craftBucket.push({ section, index });
      return;
    }
    flushCrafts();
    const key = `sec-${index}-${type}`;
    if (type === "hero") {
      blocks.push(renderHero(section, key));
    } else if (type === "editorial") {
      blocks.push(renderEditorial(section, key));
    } else if (type === "overview") {
      const hasLooks = allSections.some(
        (s) =>
          sectionVisible(s) &&
          (s.type === "stories" || s.key === "stories"),
      );
      if (hasLooks) return;
      const fallbackImages = products
        .map((p) => String(p.images?.[0] || "").trim())
        .filter(Boolean)
        .slice(0, 8);
      blocks.push(
        <CollectionOverviewBand
          key={key}
          section={section}
          fallbackImages={fallbackImages}
        />,
      );
    } else if (type === "stories") {
      const overview = allSections.find(
        (s) => s.type === "overview" || s.key === "overview",
      );
      blocks.push(
        <CollectionStoriesBand
          key={key}
          section={section}
          heading={collection.title}
          lede={
            String(section.body || "").trim() ||
            String(overview?.body || "").trim() ||
            String(collection.subtitle || "").trim()
          }
        />,
      );
    } else if (type === "reels" || type === "video") {
      blocks.push(<CollectionReelsBand key={key} section={section} />);
    } else if (type === "photoshoot") {
      blocks.push(<CollectionLookbookGrid key={key} section={section} />);
    } else if (type === "lookbook" || type === "lookbook_grid") {
      blocks.push(<CollectionLookbookGrid key={key} section={section} />);
    } else if (type === "craft_notes") {
      blocks.push(<CollectionCraftNotes key={key} section={section} />);
    } else if (type === "product_rail") {
      blocks.push(renderProductRail(section, key));
    } else if (type === "spotlight") {
      blocks.push(renderSpotlight(section, key));
    } else if (type === "cta_band") {
      blocks.push(
        <CollectionCloseBand key={key} section={section} href={href} />,
      );
    } else if (type === "quote") {
      blocks.push(renderQuote(section, key));
    } else if (type === "divider") {
      blocks.push(renderDivider(key));
    } else if (type === "values") {
      blocks.push(renderValues(key));
    }
  });
  flushCrafts();

  // Legacy fallback: if no product_rail and products exist, show a default rail
  // after first editorial when sections omit rails (older magazines).
  const hasRail = allSections.some(
    (s) =>
      sectionVisible(s) &&
      (s.type === "product_rail" || s.type === "spotlight"),
  );
  if (!hasRail && products.length > 0 && !usesDefaultBands) {
    const insertAt = Math.min(2, blocks.length);
    blocks.splice(
      insertAt,
      0,
      renderProductRail(
        { type: "product_rail", title: "", body: "" },
        "legacy-rail",
      ),
    );
  }

  // Always append values if not authored (skip for seasonal templates)
  if (!usesDefaultBands && !allSections.some((s) => s.type === "values")) {
    blocks.push(renderValues("values-default"));
  }

  return (
    <article
      className="w-full bg-paper magazine-template-default"
      data-template={templateId || "default"}
    >
      {usesDefaultBands ? (
        (() => {
          const heroBlocks: ReactNode[] = [];
          const railBlocks: ReactNode[] = [];
          for (const b of blocks) {
            const k = String((b as { key?: string | null })?.key || "");
            if (/(^|-)hero$/.test(k) || k.includes("-hero")) {
              heroBlocks.push(b);
            } else {
              railBlocks.push(b);
            }
          }
          if (!heroBlocks.length && blocks.length) {
            return (
              <>
                {blocks[0]}
                <div className="magazine-rail">{blocks.slice(1)}</div>
              </>
            );
          }
          return (
            <>
              {heroBlocks}
              <div className="magazine-rail">{railBlocks}</div>
            </>
          );
        })()
      ) : (
        blocks
      )}
    </article>
  );
}
