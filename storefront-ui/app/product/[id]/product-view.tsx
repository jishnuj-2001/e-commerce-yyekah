"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useFormatPrice } from "@/lib/use-format-price";
import { useCartStore } from "@/store/cart";
import { useUiStore } from "@/store/ui";
import { useRecentlyViewedStore } from "@/store/recently-viewed";
import DocumentTitle from "@/components/document-title";
import ProductScrollRow from "@/components/product-scroll-row";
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
import { useMarketStore } from "@/store/market";
import { isMarketsEnabled } from "@/lib/markets";
import type { Product } from "@/types";
import { fetchBootstrap, fetchContentMap, fetchMyQuestions, type MyProductQuestion } from "@/lib/customer-api";
import { useAuthStore } from "@/store/auth";
import {
  genderNote,
  isFreeOrOneSize,
  pickFirstInStockSize,
  sortProductSizes,
} from "@/lib/product-display";
import { productAnyInStock, productSizeInStock } from "@/lib/product-stock";
import ShowInterestForm from "@/components/show-interest-form";
import { ProductGallery } from "@/components/product-gallery";
import PdpDeliveryPolicies from "@/components/pdp-delivery-policies";
import PdpQuestions from "@/components/pdp-questions";
import SectionReveal from "@/components/section-reveal";
import PdpSizeGuideDrawer, {
  hasSizeGuideMeasurements,
} from "@/components/pdp-size-guide-drawer";
import PdpModelProfiles from "@/components/pdp-model-profiles";
import { merchBadgesFromProduct, promoBadgeClass } from "@/lib/product-badges";
import { useMarketTaxCopy } from "@/lib/use-market-tax-copy";
import { useMinHold } from "@/lib/await-at-least";

function OpenFact({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="border-t border-ink/10 py-5">
      <p className="text-[10px] font-medium uppercase tracking-[0.2em] text-ink/40">
        {title}
      </p>
      <div className="mt-3 text-sm leading-relaxed text-ink/65">{children}</div>
    </div>
  );
}

type PdpActionMode =
  | "pick-size"
  | "pick-size-interest"
  | "add-to-bag"
  | "show-interest"
  | "unavailable";

function metaFieldLines(fields: Record<string, unknown> | undefined) {
  if (!fields) return [] as string[];
  const skip = new Set(["title", "handle", "type"]);
  const out: string[] = [];
  for (const [key, raw] of Object.entries(fields)) {
    if (skip.has(key)) continue;
    if (typeof raw === "string" || typeof raw === "number") {
      const value = String(raw).trim();
      if (value) out.push(`${key.replace(/_/g, " ")} · ${value}`);
    }
  }
  return out;
}

function buildStyleSpotlightItems(
  product: Product,
  genderLine: string | null,
  freeOrOne: boolean,
) {
  const meta = product.metaobjects || [];
  const items: React.ReactNode[] = [];

  meta
    .filter((m) => ["audience", "fit", "fabric_family"].includes(m.type))
    .forEach((m) => {
      const extra = metaFieldLines(m.fields);
      items.push(
        <li key={m.id}>
          <span className="text-ink">{m.typeLabel} · </span>
          {m.title}
          {extra.length ? (
            <span className="block text-[12px] text-ink/45">{extra[0]}</span>
          ) : null}
        </li>,
      );
    });

  if (genderLine && !meta.some((m) => m.type === "audience")) {
    items.push(
      <li key="gender">
        <span className="text-ink">Audience · </span>
        {genderLine}
      </li>,
    );
  }

  if (product.fabric && !meta.some((m) => m.type === "fabric_family")) {
    items.push(
      <li key="fabric">
        <span className="text-ink">Fabric · </span>
        {product.fabric}
      </li>,
    );
  }

  if (product.color) {
    items.push(
      <li key="color">
        <span className="text-ink">Colour · </span>
        {product.color}
      </li>,
    );
  }

  if (product.occasion) {
    items.push(
      <li key="occasion">
        <span className="text-ink">Occasion · </span>
        {product.occasion}
      </li>,
    );
  }

  meta
    .filter(
      (m) =>
        !["audience", "fit", "fabric_family", "craft", "model"].includes(
          m.type,
        ),
    )
    .forEach((m) => {
      items.push(
        <li key={m.id}>
          <span className="text-ink">{m.typeLabel} · </span>
          {m.title}
        </li>,
      );
    });

  if (freeOrOne) {
    items.push(<li key="one-size">One size / free size fit</li>);
  }

  return items;
}

function groupedPdpAttributes(attrs: NonNullable<Product["attributes"]>) {
  const groups = new Map<string, NonNullable<Product["attributes"]>>();
  for (const a of attrs) {
    const key = a.group?.trim() || "";
    const list = groups.get(key) || [];
    list.push(a);
    groups.set(key, list);
  }
  return [...groups.entries()];
}

function questionMatchesProduct(q: MyProductQuestion, productId: string) {
  return q.productId === productId || q.product.id === productId;
}

function mineQuestionsBlurb(rows: MyProductQuestion[]) {
  if (rows.length === 0) return null;
  if (rows.length > 1) {
    return `You have ${rows.length} questions on this piece — open to read them.`;
  }
  const q = rows[0];
  if (q.status === "ANSWERED") return "YYEKAH replied — open to read it.";
  if (q.status === "REJECTED") return "We couldn’t publish your last question.";
  return "You asked — we’ll email when YYEKAH replies.";
}

export default function ProductView() {
  const formatPrice = useFormatPrice();
  const pathname = usePathname();
  const id = pathname.split("/").filter(Boolean).pop() || "";
  const router = useRouter();
  const { product, loading } = useCatalogProduct(id);
  const holding = useMinHold(!loading);
  const marketReady = useMarketStore((s) => s.ready);
  const marketHandle = useMarketStore((s) => s.market?.handle ?? "");
  const addItem = useCartStore((s) => s.addItem);
  const openBag = useUiStore((s) => s.openBag);
  const user = useAuthStore((s) => s.user);
  const track = useRecentlyViewedStore((s) => s.track);
  const [image, setImage] = useState(0);
  const [size, setSize] = useState("");
  const [related, setRelated] = useState<Product[]>([]);
  const [relatedLoading, setRelatedLoading] = useState(false);
  const [lookProducts, setLookProducts] = useState<Product[]>([]);
  const [lookLoading, setLookLoading] = useState(false);
  const { pdpTrustFallback } = useMarketTaxCopy();
  const [trustLine, setTrustLine] = useState(pdpTrustFallback);
  const [showInterestEnabled, setShowInterestEnabled] = useState(true);
  const [reviewsEnabled, setReviewsEnabled] = useState(true);
  const [sizeGuideOpen, setSizeGuideOpen] = useState(false);
  const [reviewsOpen, setReviewsOpen] = useState(false);
  const [questionsOpen, setQuestionsOpen] = useState(false);
  const [myQuestions, setMyQuestions] = useState<MyProductQuestion[]>([]);
  const [mineTick, setMineTick] = useState(0);
  const addAction = useAction(600);
  const lookAction = useAction(800);
  const requireAuth = useRequireAuth();
  const interestRef = useRef<HTMLDivElement>(null);

  function focusShowInterest() {
    interestRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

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
          const looksLikeIndiaTaxOnly =
            /taxes included where shown|inclusive of (all )?taxes/i.test(
              summary,
            );
          if (looksLikeLegacyBlob || looksLikeIndiaTaxOnly) {
            setTrustLine(pdpTrustFallback);
          } else {
            setTrustLine(summary);
          }
        } else {
          setTrustLine(pdpTrustFallback);
        }
        setShowInterestEnabled(boot?.showInterestEnabled !== false);
        setReviewsEnabled(boot?.reviewsEnabled !== false);
      })
      .catch(() => {
        setTrustLine(pdpTrustFallback);
      });
  }, [pdpTrustFallback]);

  useEffect(() => {
    setImage(0);
    setSize("");
    setSizeGuideOpen(false);
    setReviewsOpen(false);
    setQuestionsOpen(false);
  }, [id]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const syncQuestionsHash = () => {
      const hash = window.location.hash;
      if (hash === "#questions" || hash.startsWith("#questions?")) {
        setQuestionsOpen(true);
      }
    };
    syncQuestionsHash();
    window.addEventListener("hashchange", syncQuestionsHash);
    return () => window.removeEventListener("hashchange", syncQuestionsHash);
  }, [id]);

  useEffect(() => {
    if (!product?.id || !user) {
      setMyQuestions([]);
      return;
    }
    let cancelled = false;
    void fetchMyQuestions(product.id)
      .then((rows) => {
        if (cancelled) return;
        setMyQuestions(
          rows.filter((q) => questionMatchesProduct(q, product.id)),
        );
      })
      .catch(() => {
        if (!cancelled) setMyQuestions([]);
      });
    return () => {
      cancelled = true;
    };
  }, [product?.id, user?.id, mineTick]);

  useEffect(() => {
    if (!product?.sizes?.length) return;
    const only = product.sizes[0];
    if (isFreeOrOneSize({ ...product, sizes: product.sizes })) {
      setSize(only.value);
    }
  }, [product]);

  useEffect(() => {
    if (!id) return;
    if (isMarketsEnabled() && !marketReady) return;
    let cancelled = false;
    setRelated([]);
    setLookProducts([]);
    setRelatedLoading(true);
    setLookLoading(true);
    Promise.all([
      getRelatedProducts(id, 4, marketHandle || undefined),
      getCompleteTheLookProducts(id, 6, marketHandle || undefined),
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
  }, [id, marketReady, marketHandle]);

  if (loading || holding) {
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
      if (!productSizeInStock(product, size)) {
        toast("This size is out of stock", "error");
        return;
      }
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

  const sizeInStock = size ? productSizeInStock(product, size) : false;
  const anyInStock = productAnyInStock(product);
  const selectedSize = sizes.find((s) => s.value === size);
  const selectedSizeLabel = selectedSize?.label ?? size;
  const selectedSku = selectedSize?.sku?.trim() || "";
  const merchBadges = merchBadgesFromProduct(product.badges, product.badge);
  const showInterestForSize =
    showInterestEnabled && Boolean(size) && !sizeInStock;
  const actionMode: PdpActionMode = !size
    ? anyInStock
      ? "pick-size"
      : "pick-size-interest"
    : sizeInStock
      ? "add-to-bag"
      : showInterestForSize
        ? "show-interest"
        : "unavailable";
  const actionPanelKey = `${actionMode}-${size || "none"}`;
  const styleSpotlightItems = buildStyleSpotlightItems(
    product,
    genderLine,
    freeOrOne,
  );
  const pdpAttrs = (product.attributes || []).filter((a) => a.showOnPdp !== false);
  const specGroups = groupedPdpAttributes(pdpAttrs);
  const specHasCraft = specGroups.some(
    ([group]) => group.trim().toLowerCase() === "craft",
  );
  const craftBadges = product.craftBadges ?? [];
  const showCraftBadges = craftBadges.length > 0 && !specHasCraft;
  const hasSizeGuide = !freeOrOne && hasSizeGuideMeasurements(product.measurements);
  const hasDetailSections =
    styleSpotlightItems.length > 0 ||
    pdpAttrs.length > 0 ||
    Boolean(product.care?.trim()) ||
    showCraftBadges;

  return (
    <main className="bg-paper pb-28 md:pb-16">
      <DocumentTitle title={`${product.name} · YYEKAH`} />

      <div className="mx-auto grid max-w-[1400px] lg:grid-cols-12 lg:items-start">
        <div className="inward-enter-left min-w-0 px-0 pt-0 sm:px-6 sm:pt-6 lg:col-span-7 lg:px-10 lg:pt-10 xl:col-span-8">
          <ProductGallery
            images={product.images}
            name={product.name}
            activeIndex={image}
            onSelect={setImage}
          />
        </div>

        <div className="inward-enter-right min-w-0 px-4 py-6 sm:px-6 sm:py-10 lg:col-span-5 lg:sticky lg:top-[calc(5.5rem+0.5rem)] lg:self-start lg:px-10 lg:py-12 xl:col-span-4 xl:px-12">
          <p className="eyebrow-label">
            {product.collection || product.category || "YYEKAH"}
            {product.isOriginal === true
              ? " · Originals"
              : product.isOriginal === false
                ? " · Selects"
                : ""}
          </p>
          {merchBadges.length > 0 ? (
            <div className="mt-3 flex flex-wrap gap-2">
              {merchBadges.map((b) => (
                <span key={b} className={promoBadgeClass(b, 0, "pdp")}>
                  {b}
                </span>
              ))}
            </div>
          ) : null}
          <h1 className="mt-4 font-serif text-[clamp(1.65rem,5.5vw,2.75rem)] font-normal leading-[1.08] tracking-tight text-ink">
            {product.name}
          </h1>
          <p className="mt-5 text-[15px] tabular-nums tracking-wide text-ink/65 sm:mt-6 sm:text-base">
            {formatPrice(product.price, product.currencyCode)}
            {product.compareAtPrice ? (
              <span className="ml-3 text-sm text-ink/30 line-through">
                {formatPrice(product.compareAtPrice, product.currencyCode)}
              </span>
            ) : null}
          </p>
          <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2">
            {reviewsEnabled ? (
              <button
                type="button"
                onClick={() => setReviewsOpen(true)}
                className="text-[13px] font-medium text-ink underline decoration-ink/35 underline-offset-[5px] transition hover:decoration-ink"
              >
                {(product.rating ?? 0) > 0
                  ? `${(product.rating ?? 0).toFixed(1)} ★  Reviews`
                  : "Reviews"}
                {product.reviewCount
                  ? ` (${product.reviewCount.toLocaleString()})`
                  : ""}
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => setQuestionsOpen(true)}
              className="text-[13px] font-medium text-ink underline decoration-ink/35 underline-offset-[5px] transition hover:decoration-ink"
            >
              {myQuestions.length > 1
                ? "Your questions"
                : myQuestions.length === 1
                  ? "Your question"
                  : "Ask a question"}
            </button>
            {mineQuestionsBlurb(myQuestions) ? (
              <p className="basis-full text-[12px] leading-relaxed text-ink/45">
                {mineQuestionsBlurb(myQuestions)}
              </p>
            ) : null}
          </div>
          {product.description?.trim() ? (
            <p className="mt-5 max-w-[36ch] text-sm leading-relaxed text-ink/65">
              {product.description.trim()}
            </p>
          ) : null}

          {product.models && product.models.length > 0 ? (
            <PdpModelProfiles models={product.models} />
          ) : null}

          <div className="mt-8">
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
                <button
                  type="button"
                  onClick={() => setSizeGuideOpen(true)}
                  className="text-[11px] tracking-wide text-ink/45 underline decoration-ink/20 underline-offset-4 transition hover:text-ink"
                >
                  Size guide
                </button>
              ) : null}
            </div>
            {freeOrOne ? (
              <div className="mt-3 space-y-2 text-sm text-ink">
                <p>One size</p>
                {!anyInStock ? (
                  <p className="text-ink/40">Unavailable</p>
                ) : null}
              </div>
            ) : (
              <div className="pdp-size-row mt-4">
                {sizes.map((s) => {
                  const inStock = productSizeInStock(product, s.value);
                  const selected = size === s.value;
                  return (
                    <button
                      key={s.value}
                      type="button"
                      onClick={() => setSize(s.value)}
                      className={`pdp-size-pill ${selected ? "is-selected" : ""} ${
                        !inStock ? "is-oos" : ""
                      }`}
                    >
                      {s.label}
                    </button>
                  );
                })}
              </div>
            )}
            {selectedSku ? (
              <p className="sr-only">SKU {selectedSku}</p>
            ) : null}
          </div>

          <div
            ref={interestRef}
            id="pdp-show-interest"
            className="pdp-action-stage"
          >
            <div key={actionPanelKey} className="pdp-action-panel">
              {actionMode === "pick-size" ? (
                <>
                  <p className="text-[10px] font-medium uppercase tracking-[0.22em] text-ink/40">
                    Add to bag
                  </p>
                  <button
                    type="button"
                    disabled
                    className="cta-link cta-link-block mt-4 cursor-not-allowed opacity-35"
                  >
                    Select a size
                  </button>
                </>
              ) : null}

              {actionMode === "pick-size-interest" ? (
                <>
                  <p className="text-[10px] font-medium uppercase tracking-[0.22em] text-ink/40">
                    Show interest
                  </p>
                  <button
                    type="button"
                    disabled
                    className="cta-link cta-link-block mt-4 cursor-not-allowed opacity-35"
                  >
                    Select a size to show interest
                  </button>
                </>
              ) : null}

              {actionMode === "add-to-bag" ? (
                <>
                  <p className="text-[10px] font-medium uppercase tracking-[0.22em] text-ink/40">
                    Add to bag
                  </p>
                  <button
                    type="button"
                    disabled={addAction.pending}
                    onClick={() => addToBag()}
                    className="cta-link cta-link-block mt-4 disabled:cursor-not-allowed disabled:opacity-35"
                  >
                    <BusyContent busy={addAction.pending} tone="dark">
                      Add to bag
                    </BusyContent>
                  </button>
                </>
              ) : null}

              {actionMode === "show-interest" ? (
                <ShowInterestForm
                  embedded
                  productId={product.id}
                  size={size || undefined}
                  sizeLabel={selectedSizeLabel || undefined}
                />
              ) : null}

              {actionMode === "unavailable" ? (
                <>
                  <p className="text-[10px] font-medium uppercase tracking-[0.22em] text-ink/40">
                    Unavailable
                  </p>
                  <p className="mt-3 text-sm text-ink/50">
                    Size {selectedSizeLabel} is unavailable.
                  </p>
                </>
              ) : null}
            </div>
          </div>

          <p className="mt-6 text-[12px] leading-relaxed text-ink/40">
            {trustLine}
          </p>

          <PdpDeliveryPolicies />

          {hasDetailSections ? (
            <div className="mt-10">
              {styleSpotlightItems.length > 0 ? (
                <OpenFact title="Style spotlight">
                  <ul className="space-y-2">{styleSpotlightItems}</ul>
                </OpenFact>
              ) : null}

              {pdpAttrs.length > 0 ? (
                <OpenFact title="Specifications">
                  <div className="space-y-4">
                    {specGroups.map(([group, rows]) => (
                      <div key={group || "specs"}>
                        {group ? (
                          <p className="mb-2 text-[10px] uppercase tracking-[0.18em] text-ink/40">
                            {group}
                          </p>
                        ) : null}
                        <ul className="space-y-2">
                          {rows.map((a) => (
                            <li key={a.key}>
                              <span className="text-ink">{a.label} · </span>
                              {a.values.join(", ")}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                </OpenFact>
              ) : null}

              {product.care?.trim() ? (
                <OpenFact title="Care">
                  <p className="whitespace-pre-line">{product.care}</p>
                </OpenFact>
              ) : null}

              {showCraftBadges ? (
                <OpenFact title="Craft">
                  <ul className="flex flex-wrap gap-2">
                    {craftBadges.map((b) => (
                      <li
                        key={b.slug}
                        className="flex items-center gap-2 text-[12px] uppercase tracking-[0.12em] text-ink/70"
                      >
                        {b.iconUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={b.iconUrl}
                            alt=""
                            className="h-4 w-4 object-contain"
                          />
                        ) : null}
                        {b.label}
                      </li>
                    ))}
                  </ul>
                </OpenFact>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>

      <div className="mx-auto max-w-[1400px] px-4 sm:px-6 md:px-10">
        {/* Complete the style */}
        {(lookLoading || lookProducts.length > 0) && (
          <SectionReveal
            as="section"
            variant="fade-up"
            className="mt-20 border-t border-ink/10 pt-16 md:mt-28 md:pt-20"
          >
            {lookLoading ? (
              <RelatedSectionSkeleton count={4} layout="scroll" />
            ) : lookProducts.length > 0 ? (
              <div className="skeleton-swap-in">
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
                <ProductScrollRow products={lookProducts} priorityCount={2} />
              </div>
            ) : null}
          </SectionReveal>
        )}

        {(relatedLoading || related.length > 0) && (
          <SectionReveal
            as="section"
            variant="fade-up"
            className="mt-20 border-t border-ink/10 pt-16 md:mt-28 md:pt-20"
          >
            {relatedLoading ? (
              <RelatedSectionSkeleton
                count={4}
                withAction={false}
                withSubtitle={false}
              />
            ) : related.length > 0 ? (
              <div className="skeleton-swap-in">
                <h2 className="mb-12 font-serif text-3xl tracking-tight text-ink md:text-4xl">
                  You may also like
                </h2>
                <ProductGrid
                  products={related}
                  emptyTitle="No related pieces yet"
                  columns="grid-cols-2 gap-x-4 gap-y-12 sm:gap-x-8 md:grid-cols-4"
                  count={4}
                />
              </div>
            ) : null}
          </SectionReveal>
        )}

      </div>

      {reviewsEnabled ? (
        <ProductReviews
          productId={product.id}
          fallbackRating={product.rating ?? 0}
          fallbackCount={product.reviewCount ?? 0}
          open={reviewsOpen}
          onClose={() => setReviewsOpen(false)}
        />
      ) : null}

      <PdpQuestions
        productId={product.id}
        mineQuestions={myQuestions}
        open={questionsOpen}
        onAsked={() => setMineTick((n) => n + 1)}
        onClose={() => {
          setQuestionsOpen(false);
          if (typeof window === "undefined") return;
          const hash = window.location.hash;
          if (hash === "#questions" || hash.startsWith("#questions?")) {
            window.history.replaceState(
              null,
              "",
              `${window.location.pathname}${window.location.search}`,
            );
          }
        }}
      />

      {hasSizeGuide && product.measurements ? (
        <PdpSizeGuideDrawer
          open={sizeGuideOpen}
          onClose={() => setSizeGuideOpen(false)}
          measurements={product.measurements}
          selectedSize={size || undefined}
        />
      ) : null}

      {/* Mobile sticky CTA */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-ink/10 bg-white px-4 py-3 md:hidden">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="truncate font-serif text-sm text-ink">{product.name}</p>
            <p className="text-[12px] tabular-nums text-ink/55">
              {formatPrice(product.price, product.currencyCode)}
            </p>
          </div>
          {sizeInStock ? (
            <button
              type="button"
              disabled={!size || addAction.pending}
              onClick={() => addToBag()}
              className="cta-link shrink-0 disabled:opacity-35"
            >
              <BusyContent busy={addAction.pending} tone="dark">
                {!size ? "Select size" : "Add to bag"}
              </BusyContent>
            </button>
          ) : showInterestEnabled && size && !sizeInStock ? (
            <button
              type="button"
              onClick={() => {
                requireAuth(() => focusShowInterest());
              }}
              className="cta-link shrink-0"
            >
              Show interest
            </button>
          ) : !size ? (
            <span className="text-[12px] text-ink/45">
              {!anyInStock ? "Pick a size" : "Select size"}
            </span>
          ) : (
            <span className="text-[12px] text-ink/45">Unavailable</span>
          )}
        </div>
      </div>
    </main>
  );
}
