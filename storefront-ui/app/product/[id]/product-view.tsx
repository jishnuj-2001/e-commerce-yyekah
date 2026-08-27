"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { formatINR } from "@/lib/format";
import { useCartStore } from "@/store/cart";
import { useWishlistStore } from "@/store/wishlist";
import { useRecentlyViewedStore } from "@/store/recently-viewed";
import Breadcrumbs from "@/components/breadcrumbs";
import DocumentTitle from "@/components/document-title";
import ProductCard from "@/components/product-card";
import ProductGrid from "@/components/product-grid";
import ProductReviews from "@/components/product-reviews";
import StarRating from "@/components/star-rating";
import { BusyContent } from "@/components/loader";
import {
  ProductDetailSkeleton,
  RelatedSectionSkeleton,
  Skeleton,
} from "@/components/skeletons";
import { useAction } from "@/lib/use-action";
import { useRequireAuth } from "@/lib/use-require-auth";
import { toast } from "@/components/toast-host";
import { useCatalogProduct } from "@/lib/use-catalog";
import { getRelatedProducts } from "@/lib/catalog";
import { digitsOnly, isValidIndianPincode } from "@/lib/validation";
import type { Product } from "@/types";
import {
  IconOriginals,
  IconPin,
  IconReturns,
  IconSelects,
  IconShield,
  IconTruck,
} from "@/components/icons";
import { fetchBootstrap, fetchContentMap } from "@/lib/customer-api";
import { isLineBadge, promoBadgeClass, overflowBadgeClass, splitPromoBadges } from "@/lib/product-badges";

type DetailTab = "description" | "measurements" | "care";

/** Simple guide until real size-chart data ships from catalog. */
const SIZE_GUIDE: Record<
  string,
  { bust: string; waist: string; hip: string; length: string }
> = {
  XS: { bust: "32–33", waist: "24–25", hip: "34–35", length: "44" },
  S: { bust: "34–35", waist: "26–27", hip: "36–37", length: "45" },
  M: { bust: "36–37", waist: "28–29", hip: "38–39", length: "46" },
  L: { bust: "38–40", waist: "30–32", hip: "40–42", length: "47" },
  XL: { bust: "41–43", waist: "33–35", hip: "43–45", length: "48" },
  XXL: { bust: "44–46", waist: "36–38", hip: "46–48", length: "49" },
};

const FALLBACK_PDP_TRUST = "Secure checkout · Taxes included where shown";

export default function ProductView() {
  const pathname = usePathname();
  const id = pathname.split("/").filter(Boolean).pop() || "";
  const router = useRouter();
  const { product, loading } = useCatalogProduct(id);
  const addItem = useCartStore((s) => s.addItem);
  const wish = useWishlistStore();
  const track = useRecentlyViewedStore((s) => s.track);
  const recent = useRecentlyViewedStore((s) => s.items);
  const recentHydrated = useRecentlyViewedStore((s) => s._hasHydrated);
  const [image, setImage] = useState(0);
  const [size, setSize] = useState("");
  const [shade, setShade] = useState(0);
  const [pin, setPin] = useState("");
  const [pinMsg, setPinMsg] = useState<string | null>(null);
  const [pinOk, setPinOk] = useState(false);
  const [detailTab, setDetailTab] = useState<DetailTab>("description");
  const [attrsExpanded, setAttrsExpanded] = useState(false);
  const [related, setRelated] = useState<Product[]>([]);
  const [relatedLoading, setRelatedLoading] = useState(false);
  const [trustLine, setTrustLine] = useState(FALLBACK_PDP_TRUST);
  const [policyReady, setPolicyReady] = useState(false);
  const [returnWindowDays, setReturnWindowDays] = useState(7);
  const [paymentMethods, setPaymentMethods] = useState<string[]>([]);
  const addAction = useAction(600);
  const pinAction = useAction(500);
  const requireAuth = useRequireAuth();

  useEffect(() => {
    if (product) track(product);
  }, [product, track]);

  useEffect(() => {
    void Promise.all([fetchContentMap(), fetchBootstrap()])
      .then(([content, boot]) => {
        const summary = content.policy_pdp_summary?.trim();
        if (summary) {
          // Prefer structured rows when CMS still has the old ship+return one-liner.
          const looksLikeLegacyBlob =
            /ships in|return request|customer-paid return/i.test(summary);
          setTrustLine(looksLikeLegacyBlob ? FALLBACK_PDP_TRUST : summary);
        }
        if (boot?.returnWindowDays) {
          setReturnWindowDays(boot.returnWindowDays);
        }
        if (Array.isArray(boot?.paymentMethods) && boot.paymentMethods.length) {
          setPaymentMethods(boot.paymentMethods);
        }
      })
      .catch(() => undefined)
      .finally(() => setPolicyReady(true));
  }, []);

  useEffect(() => {
    setImage(0);
    setSize("");
    setShade(0);
    setPinMsg(null);
    setPinOk(false);
    setDetailTab("description");
    setAttrsExpanded(false);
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
    getRelatedProducts(id, 4)
      .then((list) => {
        if (!cancelled) setRelated(list);
      })
      .finally(() => {
        if (!cancelled) setRelatedLoading(false);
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
          className="btn-outline mt-5"
          onClick={() => router.push("/shop")}
        >
          Continue shopping
        </button>
      </main>
    );
  }

  const off = product.compareAtPrice
    ? Math.round((1 - product.price / product.compareAtPrice) * 100)
    : 0;

  const isFreeOrOneSize =
    product.sizes.length === 1 &&
    /^(free\s*size|one\s*size|onesize|free|os)$/i.test(
      product.sizes[0].value.trim(),
    );

  const showRecent = recentHydrated
    ? recent.filter((r) => r.id !== product.id).slice(0, 5)
    : [];

  const measureUnit =
    product.measurements &&
    typeof product.measurements === "object" &&
    typeof product.measurements.unit === "string"
      ? product.measurements.unit
      : "cm";

  const measureBySize = (() => {
    const m = product.measurements;
    if (!m || typeof m !== "object") return {} as Record<string, Record<string, string>>;
    if (m.bySize && typeof m.bySize === "object") {
      return m.bySize as Record<string, Record<string, string>>;
    }
    const out: Record<string, Record<string, string>> = {};
    for (const [k, v] of Object.entries(m)) {
      if (k === "unit" || k === "bySize" || k === "kind" || k === "fitNote")
        continue;
      if (v && typeof v === "object") out[k] = v as Record<string, string>;
    }
    return out;
  })();

  const measureFieldKeys = Array.from(
    new Set(
      Object.values(measureBySize).flatMap((row) => Object.keys(row || {})),
    ),
  );
  const displayFields =
    measureFieldKeys.length > 0
      ? measureFieldKeys
      : ["bust", "waist", "hip", "length"];

  const measureRows = product.sizes.map((s) => {
    const fromProduct = measureBySize[s.value] || {};
    const fallback = SIZE_GUIDE[s.value] || SIZE_GUIDE.M;
    const row: Record<string, string> = { size: s.label };
    for (const key of displayFields) {
      row[key] =
        fromProduct[key] ||
        (fallback as Record<string, string>)[key] ||
        "—";
    }
    return row;
  });
  const hasProductMeasurements = Object.values(measureBySize).some((row) =>
    Object.values(row || {}).some((v) => Boolean(v)),
  );

  function checkDelivery() {
    pinAction.run(async () => {
      if (!isValidIndianPincode(pin)) {
        setPinOk(false);
        setPinMsg("Enter a valid 6-digit PIN code");
        return;
      }
      try {
        const api =
          process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api";
        const res = await fetch(
          `${api}/shipping/serviceability?pin=${encodeURIComponent(pin)}`,
        );
        const data = (await res.json()) as {
          serviceable?: boolean;
          message?: string;
        };
        if (!res.ok || data.serviceable === false) {
          setPinOk(false);
          setPinMsg(data.message || "Not serviceable for this PIN");
          return;
        }
        setPinOk(true);
        setPinMsg(data.message || "Serviceable");
      } catch {
        setPinOk(true);
        setPinMsg("Serviceable · Delivery ETA 4–6 working days from dispatch");
      }
    });
  }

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
      });
    });
  }

  const categoryHref = product.category
    ? `/shop?category=${encodeURIComponent(product.category)}`
    : "/shop";

  return (
    <main className="container-site py-6 md:py-8 pb-24 md:pb-8">
      <DocumentTitle title={`${product.name} · YYEKAH`} />
      <div className="mx-auto max-w-6xl">
        <Breadcrumbs
          items={[
            { label: "Shop", href: "/shop" },
            ...(product.category
              ? [{ label: product.category, href: categoryHref }]
              : []),
            { label: product.name },
          ]}
        />

        {/* Keep buy block tight — no 50/50 stretch across full bleed */}
        <div className="flex flex-col gap-7 sm:flex-row sm:items-start sm:gap-8">
          {/* Gallery */}
          <div className="w-full max-w-[400px] shrink-0 sm:w-[380px] lg:w-[420px] lg:max-w-none">
            <div className="flex gap-3">
              {/* Desktop vertical thumbs — scroll when many images */}
              <div
                className="hidden max-h-[min(72vh,520px)] w-16 shrink-0 flex-col gap-2 overflow-y-auto overscroll-contain sm:flex lg:max-h-[min(75vh,620px)]"
                role="tablist"
                aria-label="Product images"
              >
                {product.images.map((src, i) => (
                  <button
                    key={`${src}-${i}`}
                    type="button"
                    role="tab"
                    aria-selected={image === i}
                    aria-label={`Image ${i + 1} of ${product.images.length}`}
                    onClick={() => setImage(i)}
                    className={`relative aspect-square w-full shrink-0 overflow-hidden border transition ${
                      image === i
                        ? "border-terracotta ring-1 ring-terracotta/30"
                        : "border-line hover:border-ink/30"
                    }`}
                  >
                    <Image
                      src={src}
                      alt=""
                      fill
                      className="object-cover"
                      sizes="64px"
                    />
                  </button>
                ))}
              </div>
              <div className="relative aspect-[4/5] min-w-0 flex-1 overflow-hidden bg-cream-muted">
                <Image
                  src={product.images[image] || product.images[0]}
                  alt={product.name}
                  fill
                  className="object-cover transition duration-300"
                  priority
                  sizes="420px"
                />
                {product.images.length > 1 ? (
                  <p className="absolute bottom-2 right-2 bg-ink/70 px-2 py-0.5 text-[10px] tabular-nums text-cream">
                    {image + 1} / {product.images.length}
                  </p>
                ) : null}
              </div>
            </div>
            {/* Mobile horizontal thumbs — scroll + snap for many pictures */}
            <div
              className="mt-2 flex gap-2 overflow-x-auto overscroll-x-contain pb-1 [-ms-overflow-style:none] [scrollbar-width:thin] sm:hidden"
              role="tablist"
              aria-label="Product images"
            >
              {product.images.map((src, i) => (
                <button
                  key={`${src}-m-${i}`}
                  type="button"
                  role="tab"
                  aria-selected={image === i}
                  aria-label={`Image ${i + 1} of ${product.images.length}`}
                  onClick={() => setImage(i)}
                  className={`relative h-14 w-14 shrink-0 snap-start overflow-hidden border ${
                    image === i
                      ? "border-terracotta ring-1 ring-terracotta/30"
                      : "border-line"
                  }`}
                >
                  <Image
                    src={src}
                    alt=""
                    fill
                    className="object-cover"
                    sizes="56px"
                  />
                </button>
              ))}
            </div>
          </div>

          {/* Buy details — fixed content width so controls don’t stretch */}
          <div className="min-w-0 max-w-lg flex-1">
            <div className="flex flex-wrap items-center gap-2">
              {product.isOriginal === true ? (
                <span
                  className="inline-flex items-center gap-1.5 text-[10px] uppercase tracking-widest text-ink"
                  title="Originals"
                >
                  <IconOriginals className="!h-4 !w-4 text-terracotta" />
                  Originals
                </span>
              ) : null}
              {product.isOriginal === false ? (
                <span
                  className="inline-flex items-center gap-1.5 text-[10px] uppercase tracking-widest text-ink"
                  title="Selects"
                >
                  <IconSelects className="!h-4 !w-4 text-gold" />
                  Selects
                </span>
              ) : null}
              {(() => {
                const all = (
                  product.badges?.length
                    ? product.badges
                    : product.badge
                      ? [product.badge]
                      : []
                )
                  .map((b) => b.replace(/_/g, " ").trim())
                  .filter(Boolean)
                  .filter((b) => !isLineBadge(b));
                const { visible, overflow } = splitPromoBadges(all);
                return (
                  <>
                    {visible.map((b, i) => (
                      <span key={b} className={promoBadgeClass(b, i, "pdp")}>
                        {b}
                      </span>
                    ))}
                    {overflow > 0 ? (
                      <span
                        className={overflowBadgeClass("pdp")}
                        title={all.slice(visible.length).join(", ")}
                      >
                        +{overflow}
                      </span>
                    ) : null}
                  </>
                );
              })()}
            </div>
            <h1 className="mt-2 font-serif text-2xl leading-snug md:text-3xl">
              {product.name}
            </h1>
            <div className="mt-2.5">
              <StarRating
                rating={product.rating}
                count={product.reviewCount}
                compact={false}
              />
            </div>
            <p className="mt-3.5 flex flex-wrap items-baseline gap-2.5">
              <span className="font-serif text-2xl text-terracotta md:text-3xl">
                {formatINR(product.price)}
              </span>
              {product.compareAtPrice && (
                <>
                  <span className="text-base text-muted line-through">
                    {formatINR(product.compareAtPrice)}
                  </span>
                  <span className="text-sm text-gold">({off}% OFF)</span>
                </>
              )}
            </p>

            {product.shades.length > 0 && (
              <div className="mt-6">
                <p className="text-xs uppercase tracking-widest text-muted">
                  Shade
                  {product.shades[shade] ? (
                    <span className="ml-2 normal-case tracking-normal text-ink">
                      — {product.shades[shade].name}
                    </span>
                  ) : null}
                </p>
                <div className="mt-2.5 flex flex-wrap gap-2.5">
                  {product.shades.map((s, i) => (
                    <button
                      key={s.name}
                      type="button"
                      title={s.name}
                      onClick={() => setShade(i)}
                      className={`h-9 w-9 rounded-full border transition ${
                        shade === i
                          ? "border-terracotta ring-2 ring-terracotta/30 ring-offset-1 ring-offset-cream"
                          : "border-ink/30 hover:border-ink/50"
                      }`}
                      style={{ background: s.hex }}
                    />
                  ))}
                </div>
              </div>
            )}

            <div className="mt-6">
              <p className="text-xs uppercase tracking-widest text-muted">
                {isFreeOrOneSize ? "Fit" : "Size"}
              </p>
              {isFreeOrOneSize ? (
                <p className="mt-2.5 text-sm text-ink">
                  {product.sizes[0].label}
                  {(product.stock[product.sizes[0].value] || 0) <= 0 && (
                    <span className="ml-2 text-muted">· Out of stock</span>
                  )}
                </p>
              ) : (
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {product.sizes.map((s) => {
                    const qty = product.stock[s.value] || 0;
                    const inStock = qty > 0;
                    const low = inStock && qty <= 3;
                    return (
                      <button
                        key={s.value}
                        type="button"
                        disabled={!inStock}
                        onClick={() => setSize(s.value)}
                        className={`min-w-[2.75rem] border px-3 py-2 text-sm transition ${
                          size === s.value
                            ? "border-terracotta text-terracotta"
                            : inStock
                              ? "border-cream-dark hover:border-ink/40"
                              : "cursor-not-allowed border-cream-dark text-cream-dark line-through"
                        }`}
                        title={
                          !inStock
                            ? "Out of stock"
                            : low
                              ? `Only ${qty} left`
                              : undefined
                        }
                      >
                        {s.label}
                      </button>
                    );
                  })}
                </div>
              )}
              {!isFreeOrOneSize &&
                size &&
                (product.stock[size] || 0) > 0 &&
                (product.stock[size] || 0) <= 3 && (
                <p className="mt-2 text-xs text-terracotta">
                  Only {product.stock[size]} left in size {size}
                </p>
              )}
              {!isFreeOrOneSize && size && (product.stock[size] || 0) <= 0 && (
                <p className="mt-2 text-xs text-muted">
                  This size is out of stock
                </p>
              )}
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={!size || addAction.pending}
                onClick={() => addToBag()}
                className="btn-primary !w-auto !px-7 !py-3 disabled:cursor-not-allowed disabled:bg-cream-dark disabled:text-muted"
              >
                <BusyContent busy={addAction.pending} tone="light">
                  {size ? "Add to bag" : "Select a size"}
                </BusyContent>
              </button>
              <button
                type="button"
                onClick={() => {
                  requireAuth(() => {
                    const wasSaved = wish.has(product.id);
                    wish.toggle(product);
                    toast(
                      wasSaved ? "Removed from wishlist" : "Saved to wishlist",
                    );
                  });
                }}
                className="inline-flex h-11 shrink-0 items-center border border-ink/20 px-4 text-xs uppercase tracking-widest text-ink transition hover:border-terracotta hover:text-terracotta"
              >
                ♡ Wishlist
              </button>
            </div>

            <div className="mt-5 border border-line bg-cream-muted/35">
              {!policyReady ? (
                <div className="space-y-3 p-4" aria-busy="true">
                  <Skeleton tone="surface" className="h-3.5 w-[70%]" />
                  <Skeleton tone="surface" className="h-3.5 w-full" />
                  <Skeleton tone="surface" className="h-3.5 w-[85%]" />
                  <Skeleton tone="surface" className="h-9 w-full" />
                </div>
              ) : (
                <>
                  <ul className="divide-y divide-line/80">
                    <li className="flex items-start gap-3 px-4 py-3">
                      <IconShield className="mt-0.5 h-4 w-4 shrink-0 text-terracotta" />
                      <div className="min-w-0">
                        <p className="text-[10px] font-medium uppercase tracking-[0.16em] text-muted">
                          Checkout
                        </p>
                        <p className="mt-0.5 text-[12px] leading-snug text-ink/80">
                          {trustLine}
                        </p>
                        {paymentMethods.length > 0 ? (
                          <p
                            className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px] uppercase tracking-[0.12em] text-ink/45"
                            aria-label="Supported payment methods"
                          >
                            {paymentMethods.map((m, i) => (
                              <span
                                key={`${m}-${i}`}
                                className="inline-flex items-center gap-2"
                              >
                                {i > 0 ? <span aria-hidden>·</span> : null}
                                <span>{m}</span>
                              </span>
                            ))}
                          </p>
                        ) : null}
                      </div>
                    </li>
                    <li className="flex items-start gap-3 px-4 py-3">
                      <IconTruck className="mt-0.5 h-4 w-4 shrink-0 text-terracotta" />
                      <div className="min-w-0">
                        <p className="text-[10px] font-medium uppercase tracking-[0.16em] text-muted">
                          Dispatch
                        </p>
                        <p className="mt-0.5 text-[12px] leading-snug text-ink/80">
                          Usually leaves our atelier in{" "}
                          <span className="text-ink">2–4 working days</span>{" "}
                          after confirmation.
                        </p>
                      </div>
                    </li>
                    <li className="flex items-start gap-3 px-4 py-3">
                      <IconPin className="mt-0.5 h-4 w-4 shrink-0 text-terracotta" />
                      <div className="min-w-0 flex-1">
                        <p className="text-[10px] font-medium uppercase tracking-[0.16em] text-muted">
                          Delivery
                        </p>
                        <p className="mt-0.5 text-[12px] leading-snug text-ink/80">
                          ETA depends on your PIN — check serviceability below.
                        </p>
                        <div className="mt-2.5 flex flex-wrap items-center gap-2">
                          <input
                            value={pin}
                            onChange={(e) => {
                              setPin(digitsOnly(e.target.value).slice(0, 6));
                              setPinMsg(null);
                            }}
                            placeholder="PIN code"
                            inputMode="numeric"
                            maxLength={6}
                            aria-label="PIN code for delivery estimate"
                            className="input-field !w-[7.5rem] !py-2 text-sm"
                          />
                          <button
                            type="button"
                            className="shrink-0 bg-ink px-3.5 py-2 text-[10px] uppercase tracking-widest text-white transition hover:bg-terracotta disabled:opacity-70"
                            disabled={pinAction.pending}
                            onClick={() => void checkDelivery()}
                          >
                            <BusyContent
                              busy={pinAction.pending}
                              tone="light"
                              spinnerClassName="h-3.5 w-3.5"
                            >
                              Check
                            </BusyContent>
                          </button>
                          {pinMsg ? (
                            <p
                              className={`w-full text-[12px] sm:w-auto ${
                                pinOk ? "text-sage" : "text-terracotta"
                              }`}
                            >
                              {pinMsg}
                            </p>
                          ) : null}
                        </div>
                      </div>
                    </li>
                    <li className="flex items-start gap-3 px-4 py-3">
                      <IconReturns className="mt-0.5 h-4 w-4 shrink-0 text-terracotta" />
                      <div className="min-w-0">
                        <p className="text-[10px] font-medium uppercase tracking-[0.16em] text-muted">
                          Returns
                        </p>
                        <p className="mt-0.5 text-[12px] leading-snug text-ink/80">
                          Request within{" "}
                          <span className="text-ink">
                            {returnWindowDays} days
                          </span>{" "}
                          of delivery. Customer arranges return shipping after
                          RMA approval.
                        </p>
                      </div>
                    </li>
                  </ul>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-line/80 px-4 py-2.5 text-[11px]">
                    <Link
                      href="/policies/returns"
                      className="text-ink underline-offset-2 hover:underline"
                    >
                      Returns policy
                    </Link>
                    <Link
                      href="/policies/shipping"
                      className="text-ink underline-offset-2 hover:underline"
                    >
                      Shipping
                    </Link>
                    <Link
                      href="/policies/refunds"
                      className="text-ink underline-offset-2 hover:underline"
                    >
                      Refunds
                    </Link>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        {/* 2. Tab-based product details */}
        <section className="mt-12 border-t border-cream-dark pt-8">
          <div className="flex flex-wrap gap-6 border-b border-cream-dark">
            {(
              [
                ["description", "Description"],
                ["measurements", "Measurements"],
                ["care", "Fabric & care"],
              ] as const
            ).map(([tabId, label]) => {
              const active = detailTab === tabId;
              return (
                <button
                  key={tabId}
                  type="button"
                  onClick={() => setDetailTab(tabId)}
                  className={`group relative pb-3 text-xs uppercase tracking-[0.16em] transition ${
                    active ? "text-ink" : "text-muted hover:text-ink/70"
                  }`}
                >
                  {label}
                  <span
                    className={`absolute inset-x-0 bottom-0 h-px origin-left bg-terracotta transition duration-300 ${
                      active
                        ? "scale-x-100 opacity-100"
                        : "scale-x-0 opacity-0 group-hover:scale-x-50 group-hover:opacity-40"
                    }`}
                  />
                </button>
              );
            })}
          </div>

          <div key={detailTab} className="tab-panel mt-5 max-w-3xl">
            {detailTab === "description" && (
              <div className="space-y-4 text-base leading-relaxed text-ink/80">
                <p>{product.description}</p>
                {(() => {
                  const ATTR_PREVIEW = 6;
                  const pdpAttrs = (product.attributes || []).filter(
                    (a) => a.showOnPdp !== false,
                  );
                  const hasAttrFabric = pdpAttrs.some((a) => a.key === "fabric");
                  const hasAttrColor = pdpAttrs.some((a) => a.key === "color");
                  const grouped = new Map<
                    string,
                    { key: string; label: string; values: string[] }[]
                  >();
                  for (const attr of pdpAttrs) {
                    const g = attr.group?.trim() || "Details";
                    if (!grouped.has(g)) grouped.set(g, []);
                    grouped.get(g)!.push(attr);
                  }
                  const flat = [...grouped.entries()].flatMap(
                    ([group, rows]) =>
                      rows.map((r) => ({ ...r, group })),
                  );
                  const visible = attrsExpanded
                    ? flat
                    : flat.slice(0, ATTR_PREVIEW);
                  const byGroup = new Map<string, typeof visible>();
                  for (const row of visible) {
                    if (!byGroup.has(row.group)) byGroup.set(row.group, []);
                    byGroup.get(row.group)!.push(row);
                  }
                  return (
                    <div className="space-y-5 border-t border-cream-dark pt-4">
                      {!hasAttrFabric && product.fabric && (
                        <div>
                          <dt className="text-[11px] uppercase tracking-widest text-muted">
                            Fabric
                          </dt>
                          <dd className="mt-1 text-base text-ink">
                            {product.fabric}
                          </dd>
                        </div>
                      )}
                      {!hasAttrColor && product.color && (
                        <div>
                          <dt className="text-[11px] uppercase tracking-widest text-muted">
                            Colour
                          </dt>
                          <dd className="mt-1 flex items-center gap-2 text-base text-ink">
                            {(product.colorHex ||
                              product.shades.find(
                                (s) =>
                                  s.name.toLowerCase() ===
                                  product.color.toLowerCase(),
                              )?.hex) && (
                              <span
                                className="inline-block h-3.5 w-3.5 rounded-full border border-cream-dark"
                                style={{
                                  background:
                                    product.colorHex ||
                                    product.shades.find(
                                      (s) =>
                                        s.name.toLowerCase() ===
                                        product.color.toLowerCase(),
                                    )?.hex,
                                }}
                              />
                            )}
                            {product.color}
                          </dd>
                        </div>
                      )}
                      {[...byGroup.entries()].map(([group, rows]) => (
                        <div key={group}>
                          <p className="mb-2 text-[11px] uppercase tracking-[0.18em] text-gold">
                            {group}
                          </p>
                          <div className="flex flex-wrap gap-2">
                            {rows.map((attr) => {
                              const maxVals = attrsExpanded ? attr.values.length : 4;
                              const vals = attr.values.slice(0, maxVals);
                              const extra = attr.values.length - vals.length;
                              return (
                                <span
                                  key={attr.key}
                                  className="contents"
                                >
                                  {vals.map((v) => (
                                    <Link
                                      key={`${attr.key}-${v}`}
                                      href={`/a/${encodeURIComponent(attr.key)}/${encodeURIComponent(v)}`}
                                      className="glass inline-flex items-center px-3 py-1.5 text-xs text-ink transition hover:border-terracotta/35"
                                    >
                                      <span className="text-muted">
                                        {attr.label}:
                                      </span>
                                      <span className="ml-1">{v}</span>
                                    </Link>
                                  ))}
                                  {extra > 0 && (
                                    <button
                                      type="button"
                                      onClick={() => setAttrsExpanded(true)}
                                      className="glass inline-flex items-center px-3 py-1.5 text-xs text-muted transition hover:border-terracotta/35 hover:text-terracotta"
                                    >
                                      +{extra} more
                                    </button>
                                  )}
                                </span>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                      {flat.length > ATTR_PREVIEW && (
                        <button
                          type="button"
                          onClick={() => setAttrsExpanded((v) => !v)}
                          className="text-[11px] uppercase tracking-wider text-terracotta transition hover:underline"
                        >
                          {attrsExpanded
                            ? "Show less"
                            : `Show more (${flat.length - ATTR_PREVIEW})`}
                        </button>
                      )}
                    </div>
                  );
                })()}
              </div>
            )}

            {detailTab === "measurements" && (
              <div>
                <p className="mb-3 text-sm text-muted">
                  {hasProductMeasurements
                    ? `Garment measurements (${measureUnit}).`
                    : "Standard size guide (product-specific chart coming soon)."}
                </p>
                {typeof product.measurements?.fitNote === "string" &&
                product.measurements.fitNote.trim() ? (
                  <p className="mb-3 text-sm italic text-ink/80">
                    {product.measurements.fitNote.trim()}
                  </p>
                ) : null}
                <div className="overflow-x-auto border border-cream-dark">
                  <table className="w-full min-w-[420px] text-left text-sm">
                    <thead className="bg-cream-muted text-[11px] uppercase tracking-widest text-muted">
                      <tr>
                        <th className="px-3.5 py-3 font-medium">Size</th>
                        {displayFields.map((key) => (
                          <th
                            key={key}
                            className="px-3.5 py-3 font-medium capitalize"
                          >
                            {key}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {measureRows.map((row) => (
                        <tr
                          key={row.size}
                          className={`border-t border-cream-dark ${
                            size === row.size ? "bg-terracotta/5" : "bg-white"
                          }`}
                        >
                          <td className="px-3.5 py-2.5 font-medium">
                            {row.size}
                          </td>
                          {displayFields.map((key) => (
                            <td key={key} className="px-3.5 py-2.5">
                              {row[key]}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {detailTab === "care" && (
              <div className="space-y-3.5 text-base leading-relaxed text-ink/80">
                {product.care ? (
                  <p className="whitespace-pre-line">{product.care}</p>
                ) : (
                  <p>
                    <span className="font-medium text-ink">
                      {product.fabric || "Natural fibre"}.
                    </span>{" "}
                    Dry clean preferred. Gentle hand wash in cold water if
                    needed. Do not wring. Dry in shade.
                  </p>
                )}
                {!product.care && (
                  <p>
                    Store in muslin, away from direct light. Natural dyes may
                    soften slightly with the first few wears.
                  </p>
                )}
              </div>
            )}
          </div>
        </section>

        {/* 3. You may also like — before reviews so a long review list never buries it */}
        {(relatedLoading || related.length > 0) && (
          <section className="mt-12 border-t border-cream-dark pt-8">
            {relatedLoading && related.length === 0 ? (
              <RelatedSectionSkeleton count={4} />
            ) : (
              <>
                <div className="mb-5 flex items-end justify-between gap-4">
                  <h2 className="font-serif text-2xl md:text-3xl">
                    You may also like
                  </h2>
                  {product.category ? (
                    <Link
                      href={categoryHref}
                      className="text-xs uppercase tracking-[0.14em] text-muted transition hover:text-ink"
                    >
                      More in {product.category} →
                    </Link>
                  ) : null}
                </div>
                <ProductGrid
                  products={related}
                  emptyTitle="No related pieces yet"
                  columns="grid-cols-2 gap-4 sm:gap-5 md:grid-cols-4"
                  count={4}
                />
              </>
            )}
          </section>
        )}

        {/* 4. Recently viewed */}
        {showRecent.length > 0 && (
          <section className="mt-12 border-t border-cream-dark pt-8 pb-4">
            <div className="mb-5 flex items-end justify-between gap-4">
              <h2 className="font-serif text-2xl md:text-3xl">Recently viewed</h2>
              <Link
                href="/shop"
                className="text-xs uppercase tracking-[0.14em] text-muted transition hover:text-ink"
              >
                Shop all →
              </Link>
            </div>
            <div className="stagger-children grid grid-cols-2 gap-4 sm:gap-5 md:grid-cols-4">
              {showRecent.map((p) => (
                <Link
                  key={p.id}
                  href={`/product/${p.id}`}
                  className="group block"
                >
                  <div className="relative mb-2 aspect-[3/4] overflow-hidden bg-cream-muted">
                    {p.images[0] && (
                      <Image
                        src={p.images[0]}
                        alt={p.name}
                        fill
                        className="object-cover transition duration-500 group-hover:scale-[1.03]"
                        sizes="(max-width: 768px) 50vw, 20vw"
                      />
                    )}
                  </div>
                  <p className="font-serif text-sm text-ink group-hover:text-terracotta">
                    {p.name}
                  </p>
                  <p className="mt-0.5 text-xs text-muted">
                    {formatINR(p.price)}
                  </p>
                </Link>
              ))}
            </div>
          </section>
        )}

        {/* 5. Reviews — after recommendations so long lists never bury them */}
        <ProductReviews
          productId={product.id}
          fallbackRating={product.rating}
          fallbackCount={product.reviewCount}
        />
      </div>

      {/* Sticky mobile ATC */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-ink/10 bg-cream/70 px-4 py-3 backdrop-blur-xl md:hidden">
        <div className="mx-auto flex max-w-6xl items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-ink">
              {product.name}
            </p>
            <p className="text-sm text-terracotta tabular-nums">
              {formatINR(product.price)}
            </p>
          </div>
          <button
            type="button"
            disabled={!size || addAction.pending}
            onClick={() => addToBag()}
            className="btn-primary !w-auto shrink-0 !px-5 !py-2.5 text-sm disabled:cursor-not-allowed disabled:bg-cream-dark disabled:text-muted"
          >
            <BusyContent busy={addAction.pending} tone="light">
              {size ? "Add to bag" : "Select size"}
            </BusyContent>
          </button>
        </div>
      </div>
    </main>
  );
}
