"use client";

import Link from "next/link";
import DualImageAuto from "@/components/dual-image-auto";
import { Product } from "@/types";
import { useFormatPrice } from "@/lib/use-format-price";
import { merchBadgesFromProduct, promoBadgeClass } from "@/lib/product-badges";
import { productTileMeta } from "@/lib/product-display";

/** Lookbook tile — tap through to PDP for size, bag, or show interest. */
export default function ProductCard({
  product,
  priority = false,
}: {
  product: Product;
  cta?: string;
  priority?: boolean;
  /** @deprecated Quick bag removed — tiles link to PDP only */
  showQuickBag?: boolean;
}) {
  const promos = merchBadgesFromProduct(product.badges, product.badge);
  const formatPrice = useFormatPrice();
  const { primary: story, secondary: model } = productTileMeta(product);

  return (
    <article className="relative">
      <Link
        href={`/product/${product.id}`}
        className="group block outline-none"
      >
        <div className="relative aspect-[3/4] overflow-hidden rounded-sm sm:rounded-none">
          <div className="absolute inset-0 origin-center transition-transform duration-700 ease-[cubic-bezier(0.2,0,0,1)] will-change-transform group-hover:scale-[1.035] group-active:scale-[0.98] group-[&[data-route-busy]]:scale-[1.02] md:group-hover:scale-[1.045]">
            <DualImageAuto
              images={product.images}
              alt={product.name}
              priority={priority}
              className="absolute inset-0"
              sizes="(max-width: 768px) 50vw, (max-width: 1280px) 50vw, 640px"
            />
          </div>
          {promos[0] ? (
            <span
              className={`absolute left-2 top-2 z-[1] sm:left-3 sm:top-3 ${promoBadgeClass(promos[0], 0, "card")}`}
            >
              {promos[0]}
            </span>
          ) : null}
          {product.onOffer ? (
            <span className="absolute right-2 top-2 z-[1] text-[9px] font-medium uppercase tracking-[0.14em] text-[color:var(--madder)] sm:right-3 sm:top-3">
              Offer
            </span>
          ) : null}
        </div>
        <h3 className="mt-3 font-serif text-[15px] font-normal leading-snug tracking-tight text-ink sm:mt-5 sm:text-base md:text-lg">
          {product.name}
        </h3>
        <p className="mt-1 text-[12px] tabular-nums tracking-wide text-ink/60 sm:text-[13px]">
          <span
            className={
              product.compareAtPrice
                ? "text-[color:var(--madder)]"
                : undefined
            }
          >
            {formatPrice(product.price, product.currencyCode)}
          </span>
          {product.compareAtPrice ? (
            <span className="ml-2 text-ink/35 line-through">
              {formatPrice(product.compareAtPrice, product.currencyCode)}
            </span>
          ) : null}
        </p>
        <p className="mt-1 text-[11px] tracking-wide text-ink/40">
          {story}
          {model ? (
            <>
              {story ? " · " : ""}
              {model}
            </>
          ) : null}
        </p>
      </Link>
    </article>
  );
}
