"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { formatINR } from "@/lib/format";
import { useCartStore } from "@/store/cart";
import { useUiStore } from "@/store/ui";
import { useRecentlyViewedStore } from "@/store/recently-viewed";
import DocumentTitle from "@/components/document-title";
import ProductGrid from "@/components/product-grid";
import ProductReviews from "@/components/product-reviews";
import { BusyContent } from "@/components/loader";
import {
  ProductDetailSkeleton,
  RelatedSectionSkeleton,
} from "@/components/skeletons";
import { useAction } from "@/lib/use-action";
import { useRequireAuth } from "@/lib/use-require-auth";
import { toast } from "@/components/toast-host";
import { useCatalogProduct } from "@/lib/use-catalog";
import { getRelatedProducts, getCompleteTheLookProducts } from "@/lib/catalog";
import type { Product } from "@/types";
import { fetchBootstrap, fetchContentMap } from "@/lib/customer-api";
import {
  genderNote,
  isFreeOrOneSize,
  modelNote,
  modelProfileLines,
  pickFirstInStockSize,
  sortProductSizes,
} from "@/lib/product-display";
import ShowInterestForm from "@/components/show-interest-form";
import { FadeImage } from "@/components/fade-image";
import PdpDeliveryPolicies from "@/components/pdp-delivery-policies";
import SectionReveal from "@/components/section-reveal";

const FALLBACK_PDP_TRUST = "Secure checkout · Taxes included where shown";

function DetailBlock({
  title,
  children,
  defaultOpen = false,
}: {
  title: string;
  children: React.ReactNode;
  defaultOpen?: boolean;
}) {
  return (
    <details
      open={defaultOpen}
      className="group border-t border-ink/10 py-4"
    >
      <summary className="flex cursor-pointer list-none items-center justify-between text-[11px] font-medium uppercase tracking-[0.2em] text-ink [&::-webkit-details-marker]:hidden">
        {title}
        <span className="text-ink/30 transition group-open:rotate-45">+</span>
      </summary>
      <div className="mt-4 text-sm leading-relaxed text-ink/65">{children}</div>
    </details>
  );
}

/** H&M-style mixed mosaic — large / pair / full / pair */
function MixedGallery({
  images,
  name,
}: {
  images: string[];
  name: string;
}) {
  const imgs = images.length ? images : [];
  if (!imgs.length) {
    return <div className="aspect-[3/4] bg-[#f0f0f0]" />;
  }

  const a = imgs[0];
  const b = imgs[1];
  const c = imgs[2];
  const rest = imgs.slice(3);

  return (
    <div className="hidden gap-1 lg:grid lg:grid-cols-2">
      <div className="relative col-span-2 aspect-[4/5] overflow-hidden bg-[#f0f0f0]">
        <FadeImage
          src={a}
          alt={name}
          fill
          priority
          className="object-cover"
          sizes="66vw"
        />
      </div>
      {b ? (
        <div className="relative aspect-[3/4] overflow-hidden bg-[#f0f0f0]">
          <FadeImage src={b} alt="" fill className="object-cover" sizes="33vw" />
        </div>
      ) : null}
      {c ? (
        <div className="relative aspect-[3/4] overflow-hidden bg-[#f0f0f0]">
          <FadeImage src={c} alt="" fill className="object-cover" sizes="33vw" />
        </div>
      ) : null}
      {rest.map((src, i) => (
        <div
          key={`${src}-${i}`}
          className={`relative overflow-hidden bg-[#f0f0f0] ${
            i === 0 && rest.length === 1
              ? "col-span-2 aspect-[16/10]"
              : "aspect-[3/4]"
          }`}
        >
          <FadeImage
            src={src}
            alt=""
            fill
            className="object-cover"
            sizes={i === 0 && rest.length === 1 ? "66vw" : "33vw"}
          />
        </div>
      ))}
    </div>
  );
}

export default function ProductView() {
  const pathname = usePathname();
  const id = pathname.split("/").filter(Boolean).pop() || "";
  const router = useRouter();
  const { product, loading } = useCatalogProduct(id);
  const addItem = useCartStore((s) => s.addItem);
  const openBag = useUiStore((s) => s.openBag);
  const track = useRecentlyViewedStore((s) => s.track);
  const [image, setImage] = useState(0);
  const [size, setSize] = useState("");
  const [shade, setShade] = useState(0);
  const [related, setRelated] = useState<Product[]>([]);
  const [relatedLoading, setRelatedLoading] = useState(false);
  const [lookProducts, setLookProducts] = useState<Product[]>([]);
  const [lookLoading, setLookLoading] = useState(false);
  const [trustLine, setTrustLine] = useState(FALLBACK_PDP_TRUST);
  const [showInterestEnabled, setShowInterestEnabled] = useState(true);
  const addAction = useAction(600);
  const lookAction = useAction(800);
  const requireAuth = useRequireAuth();

  useEffect(() => {
    if (product) track(product);
  }, [product, track]);

  useEffect(() => {
    void Promise.all([fetchContentMap(), fetchBootstrap()])
      .then(([content, boot]) => {
        const summary = content.policy_pdp_summary?.trim();
        if (summary) {
          const looksLikeLegacyBlob =
            /ships in|return request|customer-paid return/i.test(summary);
          setTrustLine(looksLikeLegacyBlob ? FALLBACK_PDP_TRUST : summary);
        }
        setShowInterestEnabled(boot?.showInterestEnabled !== false);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    setImage(0);
    setSize("");
    setShade(0);
  }, [id]);

  useEffect(() => {
    if (!product?.sizes?.length) return;
    const only = product.sizes[0];
    const freeLike =
      product.sizes.length === 1 &&
      /^(free\s*size|one\s*size|onesize|free|os)$/i.test(only.value.trim());
    if (freeLike && (product.stock[only.value] || 0) > 0) {
      setSize(only.value);
    }
  }, [product]);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    setRelatedLoading(true);
    setLookLoading(true);
    Promise.all([
      getRelatedProducts(id, 4),
      getCompleteTheLookProducts(id, 6),
    ])
      .then(([relatedList, lookList]) => {
        if (cancelled) return;
        setRelated(relatedList);
        setLookProducts(lookList);
      })
      .finally(() => {
        if (cancelled) return;
        setRelatedLoading(false);
        setLookLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  if (loading) {
    return <ProductDetailSkeleton />;
  }

  if (!product) {
    return (
      <main className="container-site py-16 text-center">
        <h1 className="font-serif text-2xl">This piece has left the atelier</h1>
        <button
          className="cta-link-muted mt-5"
          onClick={() => router.push("/shop")}
        >
          Continue shopping
        </button>
      </main>
    );
  }

  const sizes = sortProductSizes(product.sizes);
  const freeOrOne = isFreeOrOneSize({ ...product, sizes });
  const genderLine = genderNote(product);

  function addToBag() {
    requireAuth(() => {
      if (!product || !size) return;
      const selected = product;
      const selectedSize = size;
      addAction.run(async () => {
        const result = addItem(selected, selectedSize, 1);
        if (!result.ok) {
          toast(
            result.reason === "out_of_stock"
              ? "This size is out of stock"
              : "Bag already has the maximum for this size",
            "error",
          );
          return;
        }
        toast("Added to bag", "success");
        openBag();
      });
    });
  }

  function addLookToBag() {
    requireAuth(() => {
      if (!product) return;
      if (!freeOrOne && !size) {
        toast("Pick a size first", "error");
        return;
      }
      const mainSize = size || pickFirstInStockSize(product);
      if (!mainSize) {
        toast("This piece is unavailable", "error");
        return;
      }
      lookAction.run(async () => {
        const main = addItem(product, mainSize, 1);
        if (!main.ok) {
          toast(
            main.reason === "out_of_stock"
              ? "This size is out of stock"
              : "Bag already has the maximum for this size",
            "error",
          );
          return;
        }
        let added = 1;
        for (const look of lookProducts) {
          const lookSize = pickFirstInStockSize(look);
          if (!lookSize) continue;
          const r = addItem(look, lookSize, 1);
          if (r.ok) added += 1;
        }
        toast(
          added > 1 ? `Added ${added} pieces to bag` : "Added to bag",
          "success",
        );
        openBag();
      });
    });
  }

  const sizeInStock = size ? (product.stock[size] || 0) > 0 : false;
  const anyInStock = sizes.some((s) => (product.stock[s.value] || 0) > 0);
  const modelLine = modelNote(product);
  const modelLines = modelProfileLines(product);
  const pdpAttrs = (product.attributes || []).filter((a) => a.showOnPdp !== false);
  const measureKeys = product.measurements?.bySize
    ? Object.keys(product.measurements.bySize)
    : [];
  const measureSize =
    size && product.measurements?.bySize?.[size]
      ? size
      : measureKeys[0] || "";
  const measureRows = measureSize
    ? Object.entries(product.measurements?.bySize?.[measureSize] || {})
    : [];
  const hasSizeGuide = measureRows.length > 0;

  return (
    <main className="bg-paper pb-28 md:pb-16">
      <DocumentTitle title={`${product.name} · YYEKAH`} />

      <div className="mx-auto grid max-w-[1600px] lg:grid-cols-12 lg:items-start">
        {/* Gallery — mobile thumbs + desktop H&M mosaic */}
        <div className="lg:col-span-7 xl:col-span-8">
          <div className="relative aspect-[3/4] w-full overflow-hidden bg-[#f0f0f0] lg:hidden">
            <FadeImage
              src={product.images[image] || product.images[0]}
              alt={product.name}
              fill
              priority
              className="object-cover"
              sizes="100vw"
            />
          </div>
          {product.images.length > 1 ? (
            <div className="flex gap-px overflow-x-auto bg-paper lg:hidden">
              {product.images.map((src, i) => (
                <button
                  key={`${src}-${i}`}
                  type="button"
                  aria-label={`Image ${i + 1}`}
                  onClick={() => setImage(i)}
                  className={`relative h-20 w-16 shrink-0 overflow-hidden sm:h-24 sm:w-20 ${
                    image === i ? "opacity-100" : "opacity-40"
                  }`}
                >
                  <FadeImage src={src} alt="" fill className="object-cover" sizes="80px" />
                </button>
              ))}
            </div>
          ) : null}

          <MixedGallery images={product.images} name={product.name} />
        </div>

        {/* Buy — sticky calm column */}
        <div className="animate-panel-in px-5 py-10 sm:px-8 lg:col-span-5 lg:sticky lg:top-[calc(6rem+0.5rem)] lg:self-start lg:px-12 lg:py-16 xl:col-span-4 xl:px-16 xl:py-20">
          <p className="text-[10px] uppercase tracking-[0.28em] text-ink/40">
            {product.collection || product.category || "YYEKAH"}
            {product.isOriginal === true
              ? " · Originals"
              : product.isOriginal === false
                ? " · Selects"
                : ""}
          </p>
          <h1 className="mt-5 font-serif text-3xl font-normal leading-[1.08] tracking-tight text-ink md:text-[2.75rem]">
            {product.name}
          </h1>
          <p className="mt-6 text-base tabular-nums tracking-wide text-ink/65">
            {formatINR(product.price)}
            {product.compareAtPrice ? (
              <span className="ml-3 text-sm text-ink/30 line-through">
                {formatINR(product.compareAtPrice)}
              </span>
            ) : null}
          </p>

          {product.shades.length > 0 && (
            <div className="mt-10">
              <p className="text-[10px] uppercase tracking-[0.22em] text-ink/40">
                Shade
                {product.shades[shade] ? (
                  <span className="ml-2 normal-case tracking-normal text-ink">
                    {product.shades[shade].name}
                  </span>
                ) : null}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {product.shades.map((s, i) => (
                  <button
                    key={s.name}
                    type="button"
                    title={s.name}
                    onClick={() => setShade(i)}
                    className={`h-8 w-8 rounded-full border ${
                      shade === i
                        ? "border-ink ring-1 ring-ink ring-offset-2"
                        : "border-ink/20"
                    }`}
                    style={{ background: s.hex }}
                  />
                ))}
              </div>
            </div>
          )}

          <div className="mt-10">
            <div className="flex items-baseline justify-between gap-4">
              <p className="text-[10px] uppercase tracking-[0.22em] text-ink/40">
                {freeOrOne ? "Fit" : "Size"}
                {genderLine ? (
                  <span className="ml-2 normal-case tracking-normal text-ink/50">
                    · {genderLine}
                  </span>
                ) : null}
              </p>
              {hasSizeGuide ? (
                <a
                  href="#size-guide"
                  className="text-[11px] tracking-wide text-ink/45 underline decoration-ink/20 underline-offset-4 transition hover:text-ink"
                >
                  Size guide
                </a>
              ) : null}
            </div>
            {freeOrOne ? (
              <p className="mt-3 text-sm text-ink">
                One size
                {!anyInStock ? (
                  <span className="ml-2 text-ink/40">· Unavailable</span>
                ) : null}
              </p>
            ) : (
              <div className="mt-4 flex flex-wrap gap-x-4 gap-y-2">
                {sizes.map((s) => {
                  const qty = product.stock[s.value] || 0;
                  const inStock = qty > 0;
                  const selected = size === s.value;
                  return (
                    <button
                      key={s.value}
                      type="button"
                      disabled={!inStock}
                      onClick={() => setSize(s.value)}
                      className={`cta-link-chip disabled:pointer-events-none disabled:opacity-30 ${
                        selected ? "cta-link" : "cta-link-muted"
                      } ${!inStock ? "line-through" : ""}`}
                    >
                      {s.label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {anyInStock ? (
            <button
              type="button"
              disabled={!size || !sizeInStock || addAction.pending}
              onClick={() => addToBag()}
              className="cta-link cta-link-block mt-12 disabled:cursor-not-allowed disabled:opacity-35"
            >
              <BusyContent busy={addAction.pending} tone="dark">
                {!size
                  ? "Select a size"
                  : !sizeInStock
                    ? "Unavailable"
                    : "Add to bag"}
              </BusyContent>
            </button>
          ) : (
            <p className="mt-12 text-sm text-ink/50">
              Fully sold through for this edition.
            </p>
          )}

          {showInterestEnabled &&
          ((size && !sizeInStock) || !anyInStock) ? (
            <ShowInterestForm productId={product.id} size={size || undefined} />
          ) : null}

          <p className="mt-6 text-[12px] leading-relaxed text-ink/40">
            {trustLine}
          </p>

          <PdpDeliveryPolicies />

          {/* Detail stack */}
          <div className="mt-10">
            <DetailBlock title="Style spotlight" defaultOpen>
              <ul className="space-y-2">
                {product.fabric ? (
                  <li>
                    <span className="text-ink">Fabric · </span>
                    {product.fabric}
                  </li>
                ) : null}
                {product.color ? (
                  <li>
                    <span className="text-ink">Colour · </span>
                    {product.color}
                  </li>
                ) : null}
                {genderLine ? (
                  <li>
                    <span className="text-ink">Audience · </span>
                    {genderLine}
                  </li>
                ) : null}
                {modelLine ? <li>{modelLine}</li> : null}
                {modelLines.slice(1).map((line) => (
                  <li key={line}>{line}</li>
                ))}
                {(product.metaobjects || []).map((m) => (
                  <li key={m.id}>
                    <span className="text-ink">{m.typeLabel} · </span>
                    {m.title}
                  </li>
                ))}
                {product.measurements?.fitNote ? (
                  <li>{String(product.measurements.fitNote)}</li>
                ) : null}
                {freeOrOne ? <li>One size / free size fit</li> : null}
              </ul>
            </DetailBlock>

            {product.description ? (
              <DetailBlock title="Product details" defaultOpen>
                <p className="whitespace-pre-line">{product.description}</p>
              </DetailBlock>
            ) : null}

            {pdpAttrs.length > 0 ? (
              <DetailBlock title="Specifications">
                <ul className="space-y-2">
                  {pdpAttrs.map((a) => (
                    <li key={a.key}>
                      <span className="text-ink">{a.label} · </span>
                      {a.values.join(", ")}
                    </li>
                  ))}
                </ul>
              </DetailBlock>
            ) : null}

            {product.care ? (
              <DetailBlock title="Care">
                <p className="whitespace-pre-line">{product.care}</p>
              </DetailBlock>
            ) : null}

            {hasSizeGuide ? (
              <div id="size-guide">
                <DetailBlock title="Size guide" defaultOpen>
                  {product.measurements?.presetName ? (
                    <p className="mb-3 text-ink/50">
                      {String(product.measurements.presetName)}
                      {product.measurements.unit
                        ? ` · ${product.measurements.unit}`
                        : ""}
                      {measureSize ? ` · size ${measureSize}` : ""}
                    </p>
                  ) : measureSize ? (
                    <p className="mb-3 text-ink/50">Size {measureSize}</p>
                  ) : null}
                  <dl className="grid grid-cols-2 gap-x-4 gap-y-2">
                    {measureRows.map(([k, v]) => (
                      <div key={k} className="contents">
                        <dt className="text-ink/45">{k}</dt>
                        <dd className="text-ink">{String(v)}</dd>
                      </div>
                    ))}
                  </dl>
                </DetailBlock>
              </div>
            ) : null}

            {product.craftBadges && product.craftBadges.length > 0 ? (
              <DetailBlock title="Craft">
                <ul className="flex flex-wrap gap-2">
                  {product.craftBadges.map((b) => (
                    <li
                      key={b.slug}
                      className="border border-ink/15 px-3 py-1.5 text-[11px] uppercase tracking-[0.14em]"
                    >
                      {b.label}
                    </li>
                  ))}
                </ul>
              </DetailBlock>
            ) : null}
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-[1400px] px-4 sm:px-6 md:px-10">
        {/* Complete the style */}
        {(lookLoading || lookProducts.length > 0) && (
          <SectionReveal
            as="section"
            className="mt-20 border-t border-ink/10 pt-16 md:mt-28 md:pt-20"
          >
            {lookLoading && lookProducts.length === 0 ? (
              <RelatedSectionSkeleton count={4} />
            ) : (
              <>
                <div className="mb-12 flex flex-col items-start justify-between gap-6 sm:flex-row sm:items-end">
                  <div>
                    <h2 className="font-serif text-3xl tracking-tight text-ink md:text-4xl">
                      Complete the style
                    </h2>
                    <p className="mt-3 max-w-md text-sm text-ink/45">
                      Pair with complementary layers and accessories.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={lookAction.pending || lookProducts.length === 0}
                    onClick={() => addLookToBag()}
                    className="cta-link disabled:opacity-40"
                  >
                    <BusyContent busy={lookAction.pending} tone="dark">
                      Add style to bag
                    </BusyContent>
                  </button>
                </div>
                <ProductGrid
                  products={lookProducts}
                  emptyTitle="No linked pieces yet"
                  columns="grid-cols-2 gap-x-4 gap-y-12 sm:gap-x-8 md:grid-cols-4"
                  count={Math.min(6, lookProducts.length || 4)}
                />
              </>
            )}
          </SectionReveal>
        )}

        {(relatedLoading || related.length > 0) && (
          <SectionReveal
            as="section"
            className="mt-20 border-t border-ink/10 pt-16 md:mt-28 md:pt-20"
          >
            {relatedLoading && related.length === 0 ? (
              <RelatedSectionSkeleton count={4} />
            ) : (
              <>
                <h2 className="mb-12 font-serif text-3xl tracking-tight text-ink md:text-4xl">
                  You may also like
                </h2>
                <ProductGrid
                  products={related}
                  emptyTitle="No related pieces yet"
                  columns="grid-cols-2 gap-x-4 gap-y-12 sm:gap-x-8 md:grid-cols-4"
                  count={4}
                />
              </>
            )}
          </SectionReveal>
        )}

        <SectionReveal className="mt-20 border-t border-ink/10 pt-16 md:mt-28">
          <ProductReviews
            productId={product.id}
            fallbackRating={product.rating ?? 0}
            fallbackCount={product.reviewCount ?? 0}
          />
        </SectionReveal>
      </div>

      {/* Mobile sticky CTA */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-ink/10 bg-paper/95 px-4 py-3 backdrop-blur-md md:hidden">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="truncate font-serif text-sm text-ink">{product.name}</p>
            <p className="text-[12px] tabular-nums text-ink/55">
              {formatINR(product.price)}
            </p>
          </div>
          <button
            type="button"
            disabled={!size || !sizeInStock || addAction.pending}
            onClick={() => addToBag()}
            className="cta-link shrink-0 disabled:opacity-35"
          >
            <BusyContent busy={addAction.pending} tone="dark">
              {!size ? "Select size" : "Add to bag"}
            </BusyContent>
          </button>
        </div>
      </div>
    </main>
  );
}
