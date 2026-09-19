"use client";

import { useEffect, useState, type ReactNode } from "react";
import type {
  CollectionSection,
  PublicCollection,
} from "@/lib/collections-api";
import { getCollectionBySlugClient } from "@/lib/collections-api";
import { FadeImage } from "@/components/fade-image";
import EditorialProductLink from "@/components/editorial-product-link";
import SectionReveal from "@/components/section-reveal";
import {
  CollectionMagazineSkeleton,
  MagazineShopSkeleton,
} from "@/components/skeletons";
import { CollectionHero } from "@/components/collection-hero";
import { CollectionOverviewBand } from "@/components/collection-overview-band";
import { CollectionStoriesBand } from "@/components/collection-stories-band";
import { CollectionReelsBand } from "@/components/collection-reels-band";
import { CollectionOtherEditions } from "@/components/collection-other-editions";
import { MagazineSectionHeader } from "@/components/magazine-section-header";
import { MagazinePhoneMarquee } from "@/components/magazine-phone-marquee";
import { framesFromSection } from "@/components/magazine-portrait-collage";
import Link from "next/link";
import { collectionCtaLabel, COLLECTION_SHOP_HINT } from "@/lib/collection-cta";
import { itemReveal } from "@/lib/magazine-shop-links";
import { isMarketsEnabled } from "@/lib/markets";
import { useMarketStore } from "@/store/market";

const LOOKS_MAX = 3;
const OVERVIEW_MAX = 5;
const FRAMES_MAX = 3;
const SHOP_MAX = 6;
const SHOP_BAND_LABEL = "Designer's Picks";

function shopBandHeading(title?: string | null) {
  const t = String(title || "").trim();
  if (!t || /^the pieces$/i.test(t) || /^this pieces$/i.test(t)) {
    return SHOP_BAND_LABEL;
  }
  return t;
}

const SKIPPED_BAND_TYPES = new Set([
  "lookbook",
  "lookbook_grid",
  "photoshoot",
  "cta_band",
]);

function shopHref(periodCode: string | null) {
  if (periodCode?.trim()) {
    return `/shop?collection=${encodeURIComponent(periodCode.trim())}`;
  }
  return "/shop";
}

function sectionVisible(section: CollectionSection): boolean {
  return section.visible !== false;
}

function sectionKey(section: CollectionSection): string {
  return String(section.key || section.type || "");
}

function isOtherEditionsBand(section: CollectionSection): boolean {
  const type = String(section.type || "");
  const key = String(section.key || "");
  return (
    type === "other_collections" ||
    key === "editions" ||
    type === "craft_notes"
  );
}

type MagProduct = PublicCollection["products"][number] & {
  currencyCode?: string;
};

function revealVariant(
  _section?: CollectionSection,
): "fade-up" {
  void _section;
  return "fade-up";
}

function mediaRevealClass(_section?: CollectionSection): string {
  void _section;
  return "magazine-reveal-media";
}

function textRevealClass(_section?: CollectionSection): string {
  void _section;
  return "magazine-reveal-text";
}

function featuredLooks(
  all: MagProduct[],
  featuredIds: string[],
): MagProduct[] {
  if (!featuredIds.length) return [];
  const byId = new Map(all.map((p) => [p.id, p]));
  return featuredIds.map((id) => byId.get(id)).filter(Boolean) as MagProduct[];
}

function shopRemainder(
  section: CollectionSection,
  all: MagProduct[],
  featuredIds: string[],
): MagProduct[] {
  const featured = new Set(featuredIds);
  const railIds = Array.isArray(section.productIds)
    ? (section.productIds as string[]).filter(Boolean)
    : [];
  let list: MagProduct[];
  if (railIds.length) {
    const byId = new Map(all.map((p) => [p.id, p]));
    list = railIds.map((id) => byId.get(id)).filter(Boolean) as MagProduct[];
  } else {
    list = all;
  }
  return list.filter((p) => !featured.has(p.id));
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
  const usesDefaultBands = rawSections.some((s) => {
    const k = String(s.key || "");
    const t = String(s.type || "");
    return (
      t === "overview" ||
      t === "stories" ||
      t === "reels" ||
      t === "other_collections" ||
      k === "overview" ||
      k === "hero" ||
      k === "stories" ||
      k === "shop" ||
      k === "editions" ||
      k === "reels"
    );
  });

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
          body: "",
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
        body: "",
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

  const linkProducts = [
    ...featuredLooks(products, featuredIds),
    ...products.filter((p) => !featuredIds.includes(p.id)),
  ].map((p) => ({ id: p.id, name: p.name }));

  const editionShopCta = collectionCtaLabel(ctaLabel);

  function heroHasContent(section: CollectionSection) {
    const film = String(
      section.videoUrl || section.mobileVideoUrl || "",
    ).trim();
    const still = String(
      section.imageUrl ||
        section.mobileImageUrl ||
        collection.heroImageUrl ||
        collection.coverImageUrl ||
        "",
    ).trim();
    const title = String(section.title || collection.title || "").trim();
    return Boolean(film || still || title);
  }

  function renderHero(section: CollectionSection, key: string) {
    if (!heroHasContent(section)) return null;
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
    const slideProducts = featuredLooks(products, featuredIds).slice(0, 2);
    if (!storyBody && !storyTitle && slideProducts.length === 0) return null;
    const variant = revealVariant(section);
    const layoutCls = `magazine-section magazine-inset mx-auto w-full max-w-[1400px] py-14 sm:py-16 lg:py-20 ${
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
              {COLLECTION_SHOP_HINT}
            </p>
            <div className="magazine-product-stagger flex w-full flex-col gap-8">
              {slideProducts.map((p) => (
                <EditorialProductLink
                  key={p.id}
                  id={p.id}
                  name={p.name}
                  price={p.price}
                  currencyCode={p.currencyCode}
                  images={p.images}
                  className="w-full"
                  frameClassName="magazine-product-frame"
                  sizes="(max-width:1024px) 92vw, 448px"
                />
              ))}
            </div>
          </div>
        ) : null}
      </SectionReveal>
    );
  }

  let looksEmitted = false;

  function renderProductTiles(
    items: MagProduct[],
    sizes = "(max-width:1024px) 92vw, 50vw",
  ) {
    return items.map((p, i) => (
      <SectionReveal
        key={p.id}
        item
        variant={itemReveal(i)}
        delay={i * 70}
      >
        <EditorialProductLink
          id={p.id}
          name={p.name}
          price={p.price}
          currencyCode={p.currencyCode}
          images={p.images}
          className="w-full"
          frameClassName="magazine-product-frame"
          sizes={sizes}
        />
      </SectionReveal>
    ));
  }

  function renderLooksBand(key: string) {
    if (looksEmitted) return null;
    const looks = featuredLooks(products, featuredIds).slice(0, LOOKS_MAX);
    if (!looks.length) return null;
    looksEmitted = true;
    return (
      <SectionReveal
        key={key}
        as="section"
        variant="fade-up"
        className="magazine-section magazine-spread magazine-inset py-5 sm:py-6 lg:py-8"
      >
        <div className="mx-auto grid w-full max-w-[1400px] gap-4 sm:gap-5 lg:grid-cols-2 lg:items-end lg:gap-x-8 lg:gap-y-8">
          {renderProductTiles(looks)}
        </div>
      </SectionReveal>
    );
  }

  function renderShopRail(section: CollectionSection, key: string) {
    const remainder = shopRemainder(section, products, featuredIds);
    const title = shopBandHeading(section.title);
    const body = String(section.body || "").trim();
    const shown = remainder.slice(0, SHOP_MAX);
    const hasMore = remainder.length > SHOP_MAX;
    const variant = revealVariant(section);
    const shopCta = editionShopCta || "Shop the collection";

    if (!shown.length) return null;

    return (
      <SectionReveal
        key={key}
        as="section"
        variant={variant || "fade-up"}
        className="magazine-section magazine-spread magazine-inset py-5 sm:py-6 lg:py-8"
        skeleton={<MagazineShopSkeleton />}
      >
        {title || body ? (
          <MagazineSectionHeader
            eyebrow={title}
            body={body}
            className="magazine-reveal-text mx-auto mb-6 max-w-[1400px] sm:mb-10"
          />
        ) : null}
        <div className="mx-auto grid w-full max-w-[1400px] gap-4 sm:gap-5 lg:grid-cols-2 lg:items-end lg:gap-x-8 lg:gap-y-8">
          {renderProductTiles(shown)}
        </div>
        {hasMore ? (
          <div className="magazine-reveal-text mt-10 text-center">
            <Link href={href} className="cta-link inline-block">
              {shopCta}
            </Link>
          </div>
        ) : null}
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
        <p className="magazine-reveal-text font-serif text-2xl leading-[1.5] tracking-tight text-ink md:text-3xl">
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
            <Link href="/shop" className="cta-link mt-10">
              Shop the collection
            </Link>
          </div>
        </div>
      </SectionReveal>
    );
  }

  function renderSpotlight(section: CollectionSection, key: string) {
    if (looksEmitted) return null;
    const rail = featuredLooks(products, featuredIds).slice(0, LOOKS_MAX);
    if (!rail.length) return null;
    looksEmitted = true;
    const title = String(section.title || "").trim();
    const body = String(section.body || "").trim();
    const variant = revealVariant(section);
    const runway = templateId === "runway";

    return (
      <SectionReveal
        key={key}
        as="section"
        variant={variant || "rise"}
        className="magazine-section magazine-inset mx-auto w-full max-w-[1400px] py-14 sm:py-16 lg:py-20"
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
          className={
            runway
              ? "sm:flex sm:gap-6 sm:overflow-x-auto sm:pb-2"
              : "magazine-product-stagger grid gap-8 sm:grid-cols-2 lg:grid-cols-3"
          }
        >
          {runway ? (
            <MagazinePhoneMarquee className="pb-2">
              {rail.map((p) => (
                <div
                  key={p.id}
                  className="magazine-phone-marquee__item w-[70vw] max-w-sm shrink-0 sm:w-[360px] sm:max-w-none"
                >
                  <EditorialProductLink
                    id={p.id}
                    name={p.name}
                    price={p.price}
                    currencyCode={p.currencyCode}
                    images={p.images}
                    className="w-full"
                    frameClassName="magazine-product-frame"
                    sizes="(max-width:1024px) 70vw, 360px"
                  />
                </div>
              ))}
            </MagazinePhoneMarquee>
          ) : (
            rail.map((p) => (
              <div key={p.id}>
                <EditorialProductLink
                  id={p.id}
                  name={p.name}
                  price={p.price}
                  currencyCode={p.currencyCode}
                  images={p.images}
                  className="w-full"
                  frameClassName="magazine-product-frame"
                  sizes="(max-width:1024px) 70vw, 360px"
                />
              </div>
            ))
          )}
        </div>
      </SectionReveal>
    );
  }

  const siblingEditions = (collection.otherCollections || []).filter(
    (c) => c.slug && c.slug !== collection.slug,
  );
  const blocks: ReactNode[] = [];

  allSections.forEach((section, index) => {
    if (!sectionVisible(section)) return;
    const type = String(section.type || "");
    if (SKIPPED_BAND_TYPES.has(type) || type === "craft_story") return;
    const key = `sec-${index}-${sectionKey(section) || type}`;
    if (type === "hero") {
      const hero = renderHero(section, key);
      if (hero) blocks.push(hero);
    } else if (type === "editorial") {
      blocks.push(renderEditorial(section, key));
    } else if (type === "overview") {
      const fallbackImages = products
        .map((p) => String(p.images?.[0] || "").trim())
        .filter(Boolean)
        .slice(0, OVERVIEW_MAX);
      blocks.push(
        <CollectionOverviewBand
          key={key}
          section={section}
          fallbackImages={fallbackImages}
          products={linkProducts}
          heroTitle={collection.title}
          heroSubtitle={String(collection.subtitle || "")}
          shopHref={href}
        />,
      );
    } else if (type === "stories") {
      const frames = framesFromSection(section).slice(0, LOOKS_MAX);
      if (!frames.length) return;
      const storiesBody = String(section.body || "").trim();
      blocks.push(
        <CollectionStoriesBand
          key={key}
          section={section}
          heading={String(section.title || "").trim()}
          lede={storiesBody}
          maxFrames={LOOKS_MAX}
          products={linkProducts}
          shopHref={href}
        />,
      );
    } else if (type === "reels" || type === "video") {
      const frames = framesFromSection(section, [], FRAMES_MAX).filter(
        (f) => f.imageUrl || f.videoUrl,
      );
      if (!frames.length) return;
      blocks.push(
        <CollectionReelsBand
          key={key}
          section={section}
          products={linkProducts}
          shopHref={href}
        />,
      );
    } else if (isOtherEditionsBand(section)) {
      if (!siblingEditions.length) return;
      blocks.push(
        <CollectionOtherEditions key={key} editions={siblingEditions} />,
      );
    } else if (type === "product_rail") {
      const shop = renderShopRail(section, key);
      if (shop) blocks.push(shop);
    } else if (type === "spotlight") {
      blocks.push(renderSpotlight(section, key));
    } else if (type === "quote") {
      blocks.push(renderQuote(section, key));
    } else if (type === "divider") {
      blocks.push(renderDivider(key));
    } else if (type === "values") {
      blocks.push(renderValues(key));
    }
  });

  // Legacy fallback: if no product_rail and products exist, show a default rail
  // after first editorial when sections omit rails (older magazines).
  const hasRail = allSections.some(
    (s) =>
      sectionVisible(s) &&
      (s.type === "product_rail" || s.type === "spotlight"),
  );
  if (!hasRail && products.length > 0 && !usesDefaultBands) {
    const insertAt = Math.min(2, blocks.length);
    const looks = renderLooksBand("legacy-looks");
    if (looks) {
      blocks.splice(insertAt, 0, looks);
    }
    blocks.splice(looks ? insertAt + 1 : insertAt, 0, renderShopRail(
      { type: "product_rail", title: "", body: "" },
      "legacy-rail",
    ));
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
