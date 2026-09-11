"use client";

import type { ReactNode } from "react";
import type { CollectionSection } from "@/lib/api";
import { magazineBandHeading } from "@/lib/collection-templates";

type PreviewMode = "desktop" | "tablet" | "mobile";

export type PreviewProduct = {
  id: string;
  name: string;
  priceLabel?: string;
  imageUrl?: string;
  status?: string;
};

function revealClass(token?: string | null): string {
  const r = String(token || "fade-up");
  if (r === "none") return "mag-prev-reveal mag-prev-reveal--none";
  if (r === "fade") return "mag-prev-reveal mag-prev-reveal--fade";
  if (r === "fade-down") return "mag-prev-reveal mag-prev-reveal--fade-down";
  if (r === "fade-left") return "mag-prev-reveal mag-prev-reveal--fade-left";
  if (r === "fade-right") return "mag-prev-reveal mag-prev-reveal--fade-right";
  return "mag-prev-reveal mag-prev-reveal--fade-up";
}

function inheritReveal(
  section: CollectionSection,
  which: "text" | "media",
): string {
  const base = String(section.reveal || "fade-up");
  if (which === "text") {
    return String(section.revealText || base);
  }
  return String(section.revealMedia || base);
}

function DeadLink({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      role="link"
      aria-disabled="true"
      className={`cursor-default ${className || ""}`}
      onClick={(e) => e.preventDefault()}
    >
      {children}
    </span>
  );
}

function Placeholder({ label }: { label: string }) {
  return (
    <div className="flex h-full min-h-[120px] w-full items-center justify-center border border-dashed border-line bg-[var(--paper-deep)]/60 px-4 text-center text-[11px] text-muted">
      {label}
    </div>
  );
}

function heroFrame(aspect?: string, mode?: PreviewMode) {
  if (aspect === "full" || aspect === "21/9") {
    return mode === "mobile" ? "h-[340px]" : "h-[420px]";
  }
  if (aspect === "16/9") return "aspect-video";
  if (aspect === "3/4") return "aspect-[3/4] mx-auto max-w-xl";
  if (aspect === "1/1") return "aspect-square mx-auto max-w-md";
  if (aspect === "4/5") return "aspect-[4/5] mx-auto max-w-lg";
  return mode === "mobile" ? "h-[340px]" : "h-[380px]";
}

/**
 * Live magazine canvas for the collection editor.
 * Walks sections in order (same as storefront). Blog mode — links do not navigate.
 */
export function CollectionMagazinePreview({
  title,
  subtitle,
  periodCode,
  heroImageUrl,
  mobileHeroImageUrl,
  coverImageUrl,
  ctaLabel,
  sections,
  products = [],
  featuredProductIds = [],
  mode,
  onModeChange,
}: {
  title: string;
  subtitle: string;
  periodCode: string;
  heroImageUrl: string;
  mobileHeroImageUrl?: string;
  coverImageUrl: string;
  ctaLabel: string;
  sections: CollectionSection[];
  products?: PreviewProduct[];
  featuredProductIds?: string[];
  mode: PreviewMode;
  onModeChange: (m: PreviewMode) => void;
}) {
  const byId = new Map(products.map((p) => [p.id, p]));

  function productsForRail(section: CollectionSection): PreviewProduct[] {
    const railIds = Array.isArray(section.productIds)
      ? (section.productIds as string[]).filter(Boolean)
      : [];
    if (railIds.length) {
      return railIds.map((id) => byId.get(id)).filter(Boolean) as PreviewProduct[];
    }
    if (featuredProductIds.length) {
      const ordered = featuredProductIds
        .map((id) => byId.get(id))
        .filter(Boolean) as PreviewProduct[];
      return ordered.length ? ordered : products;
    }
    return products;
  }

  function renderHero(section: CollectionSection, key: string) {
    const desktop =
      String(section.imageUrl || heroImageUrl || coverImageUrl || "").trim();
    const mobile =
      String(
        section.mobileImageUrl || mobileHeroImageUrl || desktop || "",
      ).trim();
    const src = mode === "mobile" && mobile ? mobile : desktop;
    const heroTitle = String(section.title || title || "").trim();
    const heroSub = String(section.body || subtitle || "").trim();
    const sectionCta = String(section.ctaLabel || ctaLabel || "Shop the edit").trim();
    const extraButtons = (Array.isArray(section.buttons) ? section.buttons : [])
      .map((b) => String(b?.label || "").trim())
      .filter((label) => label && label.toLowerCase() !== sectionCta.toLowerCase());
    const titleMode = String(section.titleMode || "text");
    const aspect = String(section.aspect || "21/9");

    return (
      <header
        key={key}
        className={`relative overflow-hidden bg-ink ${heroFrame(aspect, mode)}`}
      >
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={src}
            alt=""
            className="absolute inset-0 h-full w-full object-cover"
          />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center bg-ink/90">
            <Placeholder label="Add hero image — required on the live site" />
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-black/15 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 p-5 sm:p-8">
          {periodCode ? (
            <p className="magazine-hero-copy text-[10px] uppercase tracking-[0.2em] text-white/70">
              {periodCode}
            </p>
          ) : null}
          {titleMode === "image" && section.titleImageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={String(section.titleImageUrl)}
              alt={heroTitle || title}
              className="magazine-hero-copy mt-2 max-h-16 w-auto max-w-[70%]"
            />
          ) : titleMode !== "none" ? (
            <h1 className="magazine-hero-copy mt-1 font-serif text-2xl tracking-tight text-white sm:text-3xl">
              {heroTitle || "Untitled collection"}
            </h1>
          ) : null}
          {heroSub ? (
            <p className="magazine-hero-copy mt-2 max-w-md text-[13px] leading-relaxed text-white/80">
              {heroSub}
            </p>
          ) : null}
          <div className="mt-4 flex flex-wrap items-center gap-4">
            <DeadLink className="magazine-hero-cta inline-block border border-white/80 px-4 py-2 text-[11px] font-medium uppercase tracking-wide text-white">
              {sectionCta}
            </DeadLink>
            {extraButtons.map((label, i) => (
              <DeadLink
                key={`${label}-${i}`}
                className="text-[11px] font-medium uppercase tracking-wide text-white/80"
              >
                {label}
              </DeadLink>
            ))}
          </div>
        </div>
      </header>
    );
  }

  function renderEditorial(section: CollectionSection, key: string) {
    const img = String(section.imageUrl || "").trim();
    const t = String(section.title || "").trim();
    const body = String(section.body || "").trim();
    const orient = String(section.orientation || "image-left");
    const flip = orient === "image-right";
    const rail = productsForRail(section).slice(0, 4);

    return (
      <section
        key={key}
        className={`magazine-section border-b border-line px-4 py-10 sm:px-6 ${revealClass(section.reveal)}`}
      >
        <div
          className={`mx-auto grid max-w-5xl gap-6 ${
            flip ? "md:grid-cols-[1.1fr_0.9fr]" : "md:grid-cols-[0.9fr_1.1fr]"
          }`}
        >
          <div
            className={`${flip ? "md:order-2" : ""} ${revealClass(inheritReveal(section, "media"))}`}
          >
            {img ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={img} alt="" className="aspect-[4/5] w-full object-cover" />
            ) : (
              <Placeholder label="Add story image (optional)" />
            )}
          </div>
          <div
            className={`flex flex-col justify-center ${flip ? "md:order-1" : ""} ${revealClass(inheritReveal(section, "text"))}`}
          >
            {t ? (
              <h2 className="font-serif text-2xl tracking-tight text-ink">{t}</h2>
            ) : (
              <p className="text-[11px] text-muted">Add a story title</p>
            )}
            {body ? (
              <p className="mt-3 text-[13px] leading-relaxed text-ink/70 whitespace-pre-wrap">
                {body}
              </p>
            ) : (
              <p className="mt-2 text-[11px] text-muted">Add story body</p>
            )}
            {rail.length > 0 ? (
              <div className="mt-6 flex gap-2 overflow-x-auto">
                {rail.map((p) => (
                  <DeadLink
                    key={p.id}
                    className="w-20 shrink-0"
                  >
                    {p.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={p.imageUrl}
                        alt=""
                        className="aspect-[3/4] w-full object-cover"
                      />
                    ) : (
                      <div className="aspect-[3/4] bg-[var(--paper-deep)]" />
                    )}
                    <p className="mt-1 truncate text-[10px]">{p.name}</p>
                  </DeadLink>
                ))}
              </div>
            ) : null}
          </div>
        </div>
      </section>
    );
  }

  function collageSrcs(section: CollectionSection): string[] {
    const cards = Array.isArray(section.cards) ? section.cards : [];
    const fromCards = cards
      .map((c) => String(c.imageUrl || "").trim())
      .filter(Boolean);
    const gallery = (Array.isArray(section.galleryUrls) ? section.galleryUrls : [])
      .map((u) => String(u || "").trim())
      .filter(Boolean);
    const hero = String(section.imageUrl || "").trim();
    const list = [...fromCards, ...(hero ? [hero] : []), ...gallery];
    return [...new Set(list)].slice(0, 6);
  }

  function renderReels(section: CollectionSection, key: string) {
    const srcs = collageSrcs(section);
    const slots = (srcs.length ? srcs : ["", "", "", ""]).slice(0, 4);
    const n = slots.length;
    const span = (i: number) =>
      n <= 1 || (n !== 2 && (i === 0 || (n === 4 && i === n - 1)));
    const aspect = (i: number) =>
      span(i) ? "aspect-video" : "aspect-[9/16]";
    return (
      <section
        key={key}
        className={`magazine-section p-0 ${revealClass(section.reveal)}`}
      >
        <div className="grid w-full grid-cols-2 gap-0">
          {slots.map((src, i) => {
            const cls = `min-w-0 overflow-hidden ${aspect(i)} ${
              span(i) ? "col-span-2" : ""
            }`;
            return src ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={`${src}-${i}`}
                src={src}
                alt=""
                className={`w-full object-cover ${cls}`}
              />
            ) : (
              <div key={`ph-${i}`} className={cls}>
                <Placeholder label={aspect(i).includes("9/16") ? "9:16" : "16:9"} />
              </div>
            );
          })}
        </div>
      </section>
    );
  }

  function renderLookbook(section: CollectionSection, key: string) {
    const srcs = collageSrcs(section).slice(0, 6);
    const t = String(section.title || "").trim() || "Lookbook";
    const tilts = [-5, 4, -3, 5, -4, 3];
    return (
      <section
        key={key}
        className={`magazine-section border-b border-line px-4 py-8 ${revealClass(section.reveal)}`}
      >
        <p className="mb-5 text-[10px] uppercase tracking-[0.32em] text-ink/40">
          {t}
        </p>
        <div className="grid grid-cols-3 gap-3">
          {(srcs.length ? srcs : ["", "", ""]).map((src, i) => (
            <div
              key={`${src}-${i}`}
              className="bg-white p-1 pb-4 shadow-sm"
              style={{ transform: `rotate(${tilts[i % tilts.length]}deg)` }}
            >
              {src ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={src} alt="" className="aspect-[4/5] w-full object-cover" />
              ) : (
                <Placeholder label="Instant still" />
              )}
            </div>
          ))}
        </div>
      </section>
    );
  }

  function renderOverview(section: CollectionSection, key: string) {
    const rawTitle = magazineBandHeading(section.title);
    const shownTitle =
      rawTitle && rawTitle.toLowerCase() !== title.trim().toLowerCase()
        ? rawTitle
        : "";
    const rawBody = String(section.body || "").trim();
    const shownBody =
      rawBody && rawBody.toLowerCase() !== subtitle.trim().toLowerCase()
        ? rawBody
        : "";
    const srcs = collageSrcs(section).slice(0, 3);
    const hasCopy = Boolean(shownTitle || shownBody);
    return (
      <section
        key={key}
        className={`magazine-section border-b border-line px-4 py-8 ${revealClass(section.reveal)}`}
      >
        <div className="grid items-center gap-6 md:grid-cols-12">
          {hasCopy ? (
            <div className="md:col-span-5">
              {shownTitle ? (
                <h2 className="font-serif text-2xl tracking-tight text-ink">
                  {shownTitle}
                </h2>
              ) : null}
              {shownBody ? (
                <p
                  className={`${shownTitle ? "mt-3" : ""} text-[13px] leading-relaxed text-ink/60`}
                >
                  {shownBody}
                </p>
              ) : null}
            </div>
          ) : null}
          <div className={hasCopy ? "md:col-span-7" : "md:col-span-12"}>
            <div className="aspect-[16/10] overflow-hidden bg-[var(--paper-deep)]">
              {srcs[0] ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={srcs[0]} alt="" className="h-full w-full object-cover" />
              ) : (
                <Placeholder label="Overview stills" />
              )}
            </div>
          </div>
        </div>
      </section>
    );
  }

  function renderStories(section: CollectionSection, key: string) {
    const srcs = collageSrcs(section).slice(0, 4);
    const heading = magazineBandHeading(section.title);
    const body = String(section.body || "").trim();
    const slots = srcs.length ? srcs : ["", "", ""];
    return (
      <section
        key={key}
        className={`magazine-section border-b border-line px-4 py-8 ${revealClass(section.reveal)}`}
      >
        {heading || body ? (
          <div className="mb-5 max-w-xl">
            {heading ? (
              <h2 className="font-serif text-2xl tracking-tight text-ink">
                {heading}
              </h2>
            ) : null}
            {body ? (
              <p
                className={`${heading ? "mt-3" : ""} text-[13px] leading-relaxed text-ink/60`}
              >
                {body}
              </p>
            ) : null}
          </div>
        ) : null}
        <div className="flex gap-2 overflow-hidden">
          {slots.map((src, i) => (
            <div
              key={`${src}-${i}`}
              className="aspect-[4/5] w-[32%] min-w-[5.5rem] overflow-hidden bg-[var(--paper-deep)]"
            >
              {src ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={src} alt="" className="h-full w-full object-cover" />
              ) : (
                <Placeholder label="4:5 look" />
              )}
            </div>
          ))}
        </div>
      </section>
    );
  }

  function renderCraft(
    items: CollectionSection[],
    key: string,
  ) {
    return (
      <section
        key={key}
        className={`magazine-section border-b border-line px-4 py-10 sm:px-6 ${revealClass(items[0]?.reveal)}`}
      >
        <p className={`mb-8 text-[10px] uppercase tracking-[0.32em] text-ink/40 ${revealClass(inheritReveal(items[0] || {}, "text"))}`}>
          Craft
        </p>
        <ul className="mx-auto flex max-w-3xl flex-col gap-10">
          {items.map((section, i) => {
            const img = String(section.imageUrl || "").trim();
            const t = String(section.title || "").trim();
            const body = String(section.body || "").trim();
            const flip = i % 2 === 1;
            return (
              <li
                key={`craft-${i}`}
                className={`grid gap-4 md:grid-cols-2 md:items-center ${flip ? "md:[&>*:first-child]:order-2" : ""}`}
              >
                <div className={revealClass(inheritReveal(section, "media"))}>
                  {img ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={img}
                      alt=""
                      className="aspect-[4/5] w-full object-cover"
                    />
                  ) : (
                    <Placeholder label="Add craft image" />
                  )}
                </div>
                <div className={revealClass(inheritReveal(section, "text"))}>
                  {t ? (
                    <h3 className="font-serif text-xl text-ink">{t}</h3>
                  ) : (
                    <p className="text-[11px] text-muted">Craft title</p>
                  )}
                  {body ? (
                    <p className="mt-2 text-[13px] leading-relaxed text-ink/70 whitespace-pre-wrap">
                      {body}
                    </p>
                  ) : (
                    <p className="mt-1 text-[11px] text-muted">Craft body</p>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    );
  }

  function renderRail(section: CollectionSection, key: string) {
    const rail = productsForRail(section);
    const t = String(section.title || "").trim();
    const body = String(section.body || "").trim();

    return (
      <section
        key={key}
        className={`magazine-section border-b border-line px-4 py-10 sm:px-6 ${revealClass(section.reveal)}`}
      >
        <div className={revealClass(inheritReveal(section, "text"))}>
          {t ? (
            <h2 className="font-serif text-2xl text-ink">{t}</h2>
          ) : (
            <p className="text-[11px] text-muted">Product rail title</p>
          )}
          {body ? (
            <p className="mt-2 max-w-xl text-[13px] text-ink/70">{body}</p>
          ) : null}
        </div>
        {rail.length === 0 ? (
          <div className="mt-6">
            <Placeholder label="Add collection products (Products tab)" />
          </div>
        ) : (
          <div className={`mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 ${revealClass(inheritReveal(section, "media"))}`}>
            {rail.slice(0, 6).map((p) => (
              <DeadLink key={p.id} className="block">
                {p.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={p.imageUrl}
                    alt=""
                    className="aspect-[3/4] w-full object-cover"
                  />
                ) : (
                  <div className="aspect-[3/4] bg-[var(--paper-deep)]" />
                )}
                <p className="mt-1.5 truncate text-[12px] font-medium">{p.name}</p>
                {p.priceLabel ? (
                  <p className="text-[11px] text-muted">{p.priceLabel}</p>
                ) : null}
              </DeadLink>
            ))}
          </div>
        )}
      </section>
    );
  }

  function renderQuote(section: CollectionSection, key: string) {
    const body = String(section.body || "").trim();
    return (
      <section
        key={key}
        className={`magazine-section border-b border-line px-6 py-14 text-center ${revealClass(section.reveal)}`}
      >
        <blockquote
          className={`mx-auto max-w-2xl font-serif text-xl leading-relaxed text-ink ${revealClass(inheritReveal(section, "text"))}`}
        >
          {body || (
            <span className="text-muted text-[13px] not-italic font-sans">
              Add a quote
            </span>
          )}
        </blockquote>
      </section>
    );
  }

  function renderDivider(key: string) {
    return (
      <div key={key} className="px-8 py-6">
        <hr className="border-line" />
      </div>
    );
  }

  function renderValues(key: string) {
    return (
      <section
        key={key}
        className={`magazine-section px-4 py-12 sm:px-6 ${revealClass("fade-up")}`}
      >
        <div className="mx-auto grid max-w-5xl gap-6 md:grid-cols-2 md:items-center">
          <Placeholder label="Our Values (auto)" />
          <div>
            <h2 className="font-serif text-2xl text-ink">Our Values</h2>
            <p className="mt-3 text-[13px] leading-relaxed text-ink/70">
              We produce once per season. When a size sells through, it stays
              gone.
            </p>
            <DeadLink className="mt-4 inline-block text-[11px] uppercase tracking-wide underline">
              Read more
            </DeadLink>
          </div>
        </div>
      </section>
    );
  }

  const blocks: ReactNode[] = [];
  let craftBucket: CollectionSection[] = [];
  let craftI = 0;

  function flushCraft() {
    if (!craftBucket.length) return;
    const items = craftBucket;
    craftBucket = [];
    blocks.push(renderCraft(items, `craft-g-${craftI++}`));
  }

  const list = sections.length
    ? sections
    : [
        {
          type: "hero",
          title,
          body: subtitle,
          imageUrl: heroImageUrl || coverImageUrl,
          reveal: "fade-up",
        } as CollectionSection,
      ];

  list.forEach((section, index) => {
    const type = String(section.type || "");
    if (type === "craft_story") {
      craftBucket.push(section);
      return;
    }
    flushCraft();
    const key = `sec-${index}-${type}`;
    if (type === "hero") blocks.push(renderHero(section, key));
    else if (type === "overview") blocks.push(renderOverview(section, key));
    else if (type === "editorial" || type === "craft_notes")
      blocks.push(renderEditorial(section, key));
    else if (type === "reels" || type === "video")
      blocks.push(renderReels(section, key));
    else if (type === "stories")
      blocks.push(renderStories(section, key));
    else if (
      type === "lookbook" ||
      type === "lookbook_grid" ||
      type === "photoshoot"
    )
      blocks.push(renderLookbook(section, key));
    else if (type === "product_rail") blocks.push(renderRail(section, key));
    else if (type === "quote" || type === "cta_band")
      blocks.push(renderQuote(section, key));
    else if (type === "divider") blocks.push(renderDivider(key));
    else if (type === "values") blocks.push(renderValues(key));
  });
  flushCraft();

  if (!list.some((s) => s.type === "values")) {
    blocks.push(renderValues("values-default"));
  }

  if (blocks.length === 0) {
    blocks.push(
      <div key="empty" className="p-10">
        <Placeholder label="Add a Hero section to start the magazine" />
      </div>,
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-white">
      <div className="flex shrink-0 items-center justify-center gap-1 border-b border-line px-2 py-1.5">
        {(
          [
            ["desktop", "Desktop"],
            ["tablet", "Tablet"],
            ["mobile", "Mobile"],
          ] as const
        ).map(([w, label]) => (
          <button
            key={w}
            type="button"
            onClick={() => onModeChange(w)}
            className={`rounded-[6px] px-2.5 py-1 text-[11px] font-medium ${
              mode === w ? "bg-ink text-white" : "text-muted hover:text-ink"
            }`}
          >
            {label}
          </button>
        ))}
        <span className="ml-2 text-[10px] text-muted">Blog preview · links off</span>
      </div>
      <div className="mag-prev-root min-h-0 flex-1 overflow-y-auto">
        <article className="bg-white text-ink">{blocks}</article>
      </div>
    </div>
  );
}
