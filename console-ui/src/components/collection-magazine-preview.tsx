"use client";

import type { CollectionSection } from "@/lib/api";

type PreviewMode = "desktop" | "mobile";

type ProductPreview = {
  name: string;
  priceLabel?: string;
  imageUrl?: string;
};

function aspectHero(aspect?: string, mode?: PreviewMode) {
  if (aspect === "full") {
    return mode === "mobile" ? "h-[320px]" : "h-[280px]";
  }
  if (aspect === "16/9") {
    return mode === "mobile" ? "aspect-[4/5]" : "aspect-video";
  }
  if (aspect === "3/4") return "aspect-[3/4] max-w-xl mx-auto";
  if (aspect === "1/1") return "aspect-square max-w-md mx-auto";
  // default 21/9 cinematic (phone still 4/5 like storefront)
  return mode === "mobile" ? "aspect-[4/5]" : "aspect-[21/9]";
}

/**
 * Preview mirrors storefront CollectionMagazine structure (home + /collections/[slug]).
 * Not a free-form page builder — same fixed blog bands as the live site.
 */
export function CollectionMagazinePreview({
  title,
  subtitle,
  periodCode,
  heroImageUrl,
  coverImageUrl,
  ctaLabel,
  sections,
  products = [],
  mode,
  onModeChange,
}: {
  title: string;
  subtitle: string;
  periodCode: string;
  heroImageUrl: string;
  coverImageUrl: string;
  ctaLabel: string;
  sections: CollectionSection[];
  products?: ProductPreview[];
  mode: PreviewMode;
  onModeChange: (m: PreviewMode) => void;
}) {
  const hero =
    sections.find((s) => s.type === "hero") ||
    ({
      type: "hero",
      title,
      imageUrl: heroImageUrl || coverImageUrl,
      aspect: "21/9",
      titleMode: "text",
      titleInImage: true,
      ctaLabel,
    } as CollectionSection);

  const heroSrc = String(
    hero.imageUrl || heroImageUrl || coverImageUrl || "",
  );
  const heroAspect = String(hero.aspect || "21/9");

  const story =
    sections.find(
      (s) =>
        s.type === "editorial" &&
        (s.body || s.title) &&
        (!s.imageUrl || String(s.imageUrl) !== heroSrc),
    ) || null;
  const storyBody =
    String(story?.body || "").trim() ||
    subtitle ||
    "Opening story appears beside the first product slides.";

  const midSrc =
    String(
      sections.find(
        (s) =>
          (s.type === "editorial" ||
            s.type === "lookbook" ||
            s.type === "lookbook_grid") &&
          s.imageUrl &&
          String(s.imageUrl) !== heroSrc,
      )?.imageUrl || "",
    ) || "";

  const crafts = sections.filter((s) => s.type === "craft_story").slice(0, 4);
  const craftItems =
    crafts.length > 0
      ? crafts.map((s, i) => ({
          title: String(s.title || `Craft ${i + 1}`).toUpperCase(),
          body: String(s.body || "Craft description…"),
          image: String(s.imageUrl || ""),
        }))
      : [
          { title: "DYEING", body: "Fallback craft copy on the live site.", image: "" },
          { title: "HANDLOOM", body: "Fallback craft copy on the live site.", image: "" },
          { title: "EMBROIDERY", body: "Fallback craft copy on the live site.", image: "" },
        ];

  const slideA = products.slice(0, 4);
  const feature = products[0];
  const featureB = products[1];
  const shopCta = (ctaLabel || "Shop the collection").toUpperCase();

  const frame =
    mode === "mobile"
      ? "mx-auto w-[300px] max-w-full overflow-hidden border-[5px] border-ink bg-white shadow-lg"
      : "w-full overflow-hidden border border-ink/15 bg-white shadow-sm";

  return (
    <div className="border border-ink/10 bg-[#f4f4f4] p-3">
      <div className="mb-3 flex items-start justify-between gap-2">
        <div>
          <p className="text-[10px] font-medium uppercase tracking-[0.16em] text-ink/45">
            Storefront preview
          </p>
          <p className="mt-0.5 text-[11px] text-ink/50">
            Same magazine layout as Home &amp; collection pages
          </p>
        </div>
        <div className="flex border border-ink/15 bg-white p-0.5">
          {(["desktop", "mobile"] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => onModeChange(m)}
              className={`px-2.5 py-1 text-[10px] font-medium uppercase tracking-wide transition ${
                mode === m
                  ? "bg-ink text-white"
                  : "text-ink/45 hover:text-ink"
              }`}
            >
              {m}
            </button>
          ))}
        </div>
      </div>

      <div className={frame}>
        <div
          className={`bg-paper ${
            mode === "mobile"
              ? "max-h-[640px] overflow-y-auto"
              : "max-h-[560px] overflow-y-auto"
          }`}
        >
          {/* 1 · Hero */}
          <div
            className={`relative w-full overflow-hidden bg-ink ${aspectHero(
              heroAspect,
              mode,
            )}`}
          >
            {heroSrc ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={heroSrc}
                alt=""
                className="absolute inset-0 h-full w-full object-cover"
              />
            ) : (
              <div className="absolute inset-0 bg-ink/80" />
            )}
            <div className="absolute inset-0 bg-ink/15" />
            {hero.titleInImage !== false &&
            (hero.titleMode ?? "text") !== "none" ? (
              <div className="absolute inset-0 flex flex-col items-center justify-center px-5 text-center text-white">
                {(hero.titleMode ?? "text") === "image" &&
                hero.titleImageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={String(hero.titleImageUrl)}
                    alt=""
                    className="max-h-12 object-contain"
                  />
                ) : (
                  <p
                    className={`font-serif leading-tight ${
                      mode === "mobile" ? "text-2xl" : "text-3xl"
                    }`}
                  >
                    {String(hero.title || title || "Collection")}
                  </p>
                )}
                {subtitle ? (
                  <p className="mt-2 max-w-[16rem] text-[10px] leading-relaxed text-white/75">
                    {subtitle}
                  </p>
                ) : null}
                {periodCode ? (
                  <p className="mt-3 text-[8px] uppercase tracking-[0.35em] text-white/55">
                    {periodCode}
                  </p>
                ) : null}
              </div>
            ) : null}
            <div className="absolute inset-x-0 bottom-4 flex justify-center">
              <span className="border border-white/40 bg-white/15 px-3 py-1.5 text-[8px] uppercase tracking-[0.22em] text-white backdrop-blur-sm">
                {String(hero.ctaLabel || shopCta)}
              </span>
            </div>
          </div>

          {/* 2 · Story + slides */}
          <div
            className={`border-t border-ink/10 ${
              mode === "desktop" ? "grid grid-cols-12 gap-3 p-4" : "p-4"
            }`}
          >
            <p
              className={`font-serif leading-relaxed text-ink ${
                mode === "desktop"
                  ? "col-span-5 text-[12px]"
                  : "text-[12px] mb-4"
              }`}
            >
              {storyBody}
            </p>
            <div
              className={`${
                mode === "desktop" ? "col-span-7" : ""
              } grid grid-cols-2 gap-1.5`}
            >
              {(slideA.length
                ? slideA
                : Array.from({ length: 4 }).map((_, i) => ({
                    name: `Product ${i + 1}`,
                    imageUrl: "",
                  }))
              ).map((p, i) => (
                <div
                  key={i}
                  className="aspect-[3/4] overflow-hidden bg-[#eee]"
                >
                  {p.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={p.imageUrl}
                      alt=""
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full items-end p-1.5">
                      <span className="text-[8px] text-ink/35">{p.name}</span>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* 3 · Mid look */}
          {midSrc ? (
            <div className="border-t border-ink/10">
              <div className="relative h-36 w-full overflow-hidden bg-[#eee] sm:h-44">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={midSrc}
                  alt=""
                  className="absolute inset-0 h-full w-full object-cover"
                />
              </div>
              <div className="flex justify-center py-4">
                <span className="text-[9px] uppercase tracking-[0.2em] text-ink underline underline-offset-4">
                  Shop {periodCode || "the edition"}
                </span>
              </div>
            </div>
          ) : (
            <div className="border-t border-dashed border-ink/20 px-4 py-6 text-center text-[10px] text-ink/40">
              Mid look image — empty until you set category 3
            </div>
          )}

          {/* 4 · Featured pair */}
          {(feature || featureB) && (
            <div
              className={`border-t border-ink/10 p-4 ${
                mode === "desktop" ? "grid grid-cols-2 gap-3" : "space-y-4"
              }`}
            >
              {[feature, featureB].filter(Boolean).map((p, i) => (
                <div key={i}>
                  <div className="aspect-[3/4] overflow-hidden bg-[#eee]">
                    {p?.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={p.imageUrl}
                        alt=""
                        className="h-full w-full object-cover"
                      />
                    ) : null}
                  </div>
                  <div className="mt-1.5 flex justify-between gap-2 text-[10px]">
                    <span className="truncate font-serif text-ink">
                      {p?.name}
                    </span>
                    {p?.priceLabel ? (
                      <span className="tabular-nums text-ink/50">
                        {p.priceLabel}
                      </span>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* 5 · Our Craft */}
          <div className="border-t border-ink/10 px-4 py-5">
            <p className="mb-4 font-serif text-lg text-ink">Our Craft</p>
            <ul className="space-y-6">
              {craftItems.map((item, i) => (
                <li
                  key={item.title}
                  className={
                    mode === "desktop"
                      ? `grid grid-cols-12 items-center gap-3 ${
                          i > 0 ? "border-t border-ink/10 pt-5" : ""
                        }`
                      : "space-y-2"
                  }
                >
                  <div
                    className={`relative aspect-square overflow-hidden bg-[#eee] ${
                      mode === "desktop"
                        ? `col-span-6 ${i % 2 === 1 ? "col-start-7" : ""}`
                        : ""
                    }`}
                  >
                    {item.image ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={item.image}
                        alt=""
                        className="absolute inset-0 h-full w-full object-cover"
                      />
                    ) : null}
                    <div className="absolute inset-0 flex items-center justify-center bg-ink/10">
                      <span className="text-[9px] uppercase tracking-[0.3em] text-white">
                        {item.title}
                      </span>
                    </div>
                  </div>
                  <p
                    className={`font-serif text-[11px] leading-relaxed text-ink/65 ${
                      mode === "desktop"
                        ? `col-span-5 ${
                            i % 2 === 1 ? "col-start-1 row-start-1" : "col-start-8"
                          }`
                        : ""
                    }`}
                  >
                    {item.body}
                  </p>
                </li>
              ))}
            </ul>
          </div>

          {/* Values — fixed on live site */}
          <div className="border-t border-ink/10 px-4 py-5">
            <p className="font-serif text-lg text-ink">Our Values</p>
            <p className="mt-2 text-[10px] leading-relaxed text-ink/50">
              Fixed copy on the live site (not edited here).
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
