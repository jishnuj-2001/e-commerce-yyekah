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
import {
  IconBag,
  IconHeart,
  IconOriginals,
  IconSelects,
} from "@/components/icons";
import { FadeImage } from "@/components/fade-image";
import { isLineBadge, promoBadgeClass, splitPromoBadges, overflowBadgeClass } from "@/lib/product-badges";

function lineKind(product: Product): "originals" | "selects" | null {
  if (product.isOriginal === true) return "originals";
  if (product.isOriginal === false) return "selects";
  return null;
}

function promoLabels(product: Product): string[] {
  return (
    product.badges?.length
      ? product.badges
      : product.badge
        ? [product.badge]
        : []
  )
    .map((b) => b.replace(/_/g, " ").trim())
    .filter(Boolean)
    .filter((b) => !isLineBadge(b));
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
  const line = lineKind(product);
  const { visible: promos, overflow: promoOverflow } = splitPromoBadges(
    promoLabels(product),
  );

  function addToBag() {
    requireAuth(() => {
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
    });
  }

  function toggleWish() {
    requireAuth(() => {
      const wasSaved = wish.has(product.id);
      wish.toggle(product);
      toast(wasSaved ? "Removed from wishlist" : "Saved to wishlist");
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

        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 z-[1] bg-gradient-to-t from-ink/35 via-ink/8 to-transparent pt-12 opacity-100 transition duration-300 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100"
          aria-hidden
        />
        <div className="absolute bottom-2 right-2 z-[2] flex gap-1 opacity-100 transition duration-300 [@media(hover:hover)]:translate-y-1 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:translate-y-0 [@media(hover:hover)]:group-hover:opacity-100">
          <button
            type="button"
            onClick={toggleWish}
            className="inline-flex h-8 w-8 items-center justify-center border border-white/20 bg-cream/95 text-ink/70 shadow-sm backdrop-blur-sm transition hover:text-terracotta"
            aria-label={saved ? "Remove from wishlist" : "Save to wishlist"}
            aria-pressed={saved}
          >
            <IconHeart
              className={`!h-3.5 !w-3.5 ${saved ? "text-terracotta" : ""}`}
              filled={saved}
            />
          </button>
          <button
            type="button"
            disabled={!size || addAction.pending}
            onClick={addToBag}
            className="inline-flex h-8 w-8 items-center justify-center border border-white/20 bg-ink/90 text-cream shadow-sm backdrop-blur-sm transition hover:bg-terracotta disabled:opacity-50"
            aria-label={justAdded ? "Added to bag" : "Add to bag"}
          >
            <BusyContent
              busy={addAction.pending}
              tone="light"
              spinnerClassName="h-3.5 w-3.5"
            >
              {justAdded ? (
                <span className="text-[10px] font-medium">✓</span>
              ) : (
                <IconBag className="!h-3.5 !w-3.5" />
              )}
            </BusyContent>
          </button>
        </div>
      </div>

      <div className="min-w-0">
        <div className="origin-left scale-90">
          <StarRating rating={product.rating} count={product.reviewCount} />
        </div>
        {(line || promos.length > 0 || promoOverflow > 0) && (
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            {line === "originals" ? (
              <span
                className="inline-flex text-ink/80"
                title="Originals"
                aria-label="Originals"
              >
                <IconOriginals className="!h-3.5 !w-3.5 text-terracotta" />
              </span>
            ) : null}
            {line === "selects" ? (
              <span
                className="inline-flex text-gold"
                title="Selects"
                aria-label="Selects"
              >
                <IconSelects className="!h-3.5 !w-3.5" />
              </span>
            ) : null}
            {promos.map((label, i) => (
              <span key={label} className={promoBadgeClass(label, i, "card")}>
                {label}
              </span>
            ))}
            {promoOverflow > 0 ? (
              <span
                className={overflowBadgeClass("card")}
                title={`${promoOverflow} more`}
              >
                +{promoOverflow}
              </span>
            ) : null}
          </div>
        )}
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
    </article>
  );
}
