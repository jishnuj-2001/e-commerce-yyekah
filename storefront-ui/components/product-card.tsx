"use client";

import Link from "next/link";
import { useState } from "react";
import { Product } from "@/types";
import { formatINR } from "@/lib/format";
import { useWishlistStore } from "@/store/wishlist";
import { useCartStore } from "@/store/cart";
import StarRating from "./star-rating";
import { BusyContent } from "./loader";
import { useAction } from "@/lib/use-action";
import { useRequireAuth } from "@/lib/use-require-auth";
import { toast } from "./toast-host";
import { IconBag } from "@/components/icons";
import { FadeImage } from "@/components/fade-image";

function badgeClass(label: string, index: number) {
  const u = label.toUpperCase().replace(/\s+/g, "_");
  if (u === "ORIGINALS" || u === "ORIGINAL") return "bg-ink/90 text-cream";
  if (u === "SELECTS" || u === "SELECT" || u === "HANDPICKED")
    return "bg-gold/90 text-ink";
  if (index % 3 === 1) return "bg-terracotta/90 text-cream";
  if (index % 3 === 2) return "bg-cream/95 text-ink";
  return "bg-ink/80 text-cream";
}

export default function ProductCard({
  product,
  priority = false,
}: {
  product: Product;
  cta?: string;
  /** Eager-load primary image (first tiles above the fold). */
  priority?: boolean;
}) {
  const wish = useWishlistStore();
  const addItem = useCartStore((s) => s.addItem);
  const saved = wish.has(product.id);
  const size = product.sizes.find((s) => (product.stock[s.value] || 0) > 0)
    ?.value;
  const addAction = useAction(500);
  const requireAuth = useRequireAuth();
  const [justAdded, setJustAdded] = useState(false);
  const [showSecond, setShowSecond] = useState(false);
  const second = product.images[1];

  const badges: string[] = [];
  if (product.isOriginal === true) badges.push("Originals");
  else if (product.isOriginal === false) badges.push("Selects");

  const promo = (
    product.badges?.length
      ? product.badges
      : product.badge
        ? [product.badge]
        : []
  )
    .map((b) => b.replace(/_/g, " ").trim())
    .filter(Boolean)
    .filter((b) => {
      const u = b.toUpperCase().replace(/\s+/g, "_");
      return (
        u !== "ORIGINAL" &&
        u !== "ORIGINALS" &&
        u !== "SELECT" &&
        u !== "SELECTS" &&
        u !== "HANDPICKED"
      );
    });

  for (const b of promo) {
    if (badges.length >= 3) break;
    if (!badges.some((x) => x.toLowerCase() === b.toLowerCase())) {
      badges.push(b);
    }
  }

  function addToBag() {
    if (!requireAuth()) return;
    if (!size) return;
    addAction.run(async () => {
      const result = addItem(product, size);
      if (!result.ok) {
        toast(
          result.reason === "out_of_stock"
            ? "This size is out of stock"
            : "Bag already has the maximum for this size",
          "error",
        );
        return;
      }
      setJustAdded(true);
      toast("Added to bag", "success");
      setTimeout(() => setJustAdded(false), 1600);
    });
  }

  return (
    <article
      className="group relative"
      onMouseEnter={() => {
        if (second) setShowSecond(true);
      }}
    >
      <div className="relative mb-3 aspect-[3/4] overflow-hidden bg-cream-muted">
        <Link href={`/product/${product.id}`} className="absolute inset-0 block">
          <FadeImage
            src={product.images[0]}
            alt={product.name}
            fill
            priority={priority}
            loading={priority ? "eager" : "lazy"}
            className={`object-cover transition duration-700 ease-out group-hover:scale-[1.03] ${
              second && showSecond ? "group-hover:opacity-0" : ""
            }`}
            sizes="(max-width: 768px) 50vw, (max-width: 1280px) 25vw, 280px"
          />
          {second && showSecond ? (
            <FadeImage
              src={second}
              alt=""
              fill
              loading="lazy"
              className="object-cover opacity-0 transition duration-700 ease-out group-hover:scale-[1.03] group-hover:opacity-100"
              sizes="(max-width: 768px) 50vw, (max-width: 1280px) 25vw, 280px"
            />
          ) : null}
        </Link>

        {badges.length > 0 ? (
          <div className="pointer-events-none absolute left-0 top-0 z-[1] flex max-w-[70%] flex-col items-start gap-0.5">
            {badges.map((label, i) => (
              <span
                key={`${label}-${i}`}
                className={`inline-block max-w-full truncate px-1.5 py-0.5 text-[8px] font-medium uppercase tracking-[0.1em] ${badgeClass(label, i)}`}
              >
                {label}
              </span>
            ))}
          </div>
        ) : null}
      </div>

      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="origin-left scale-90">
            <StarRating rating={product.rating} count={product.reviewCount} />
          </div>
          <p className="mt-1.5">
            <span className="text-sm font-medium tabular-nums text-ink">
              {formatINR(product.price)}
            </span>
            {product.compareAtPrice ? (
              <span className="ml-1.5 text-[11px] text-muted line-through">
                {formatINR(product.compareAtPrice)}
              </span>
            ) : null}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => {
              if (!requireAuth()) return;
              wish.toggle(product);
              toast(saved ? "Removed from wishlist" : "Saved to wishlist");
            }}
            className="inline-flex h-8 w-8 items-center justify-center border border-line bg-white text-ink/55 transition hover:border-terracotta hover:text-terracotta"
            aria-label="Wishlist"
          >
            <svg
              className="h-3.5 w-3.5"
              fill={saved ? "#C45C3E" : "none"}
              viewBox="0 0 24 24"
              stroke={saved ? "#C45C3E" : "currentColor"}
              strokeWidth={1.5}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M21 8.25c0-2.485-2.099-4.5-4.688-4.5-1.935 0-3.597 1.126-4.312 2.733C11.285 4.876 9.623 3.75 7.688 3.75 5.1 3.75 3 5.765 3 8.25c0 7.22 9 12 9 12s9-4.78 9-12z"
              />
            </svg>
          </button>
          <button
            type="button"
            disabled={!size || addAction.pending}
            onClick={addToBag}
            className="inline-flex h-8 w-8 items-center justify-center border border-line bg-white text-ink transition hover:border-terracotta hover:text-terracotta disabled:opacity-50"
            aria-label="Add to bag"
          >
            <BusyContent
              busy={addAction.pending}
              tone="dark"
              spinnerClassName="h-3.5 w-3.5"
            >
              {justAdded ? (
                <span className="text-[11px]">✓</span>
              ) : (
                <IconBag className="!h-3.5 !w-3.5" />
              )}
            </BusyContent>
          </button>
        </div>
      </div>
    </article>
  );
}
