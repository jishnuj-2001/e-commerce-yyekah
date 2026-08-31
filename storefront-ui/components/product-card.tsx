"use client";

import { useState } from "react";
import Link from "next/link";
import DualImageAuto from "@/components/dual-image-auto";
import { Product } from "@/types";
import { formatINR } from "@/lib/format";
import { merchBadgesFromProduct, promoBadgeClass } from "@/lib/product-badges";
import {
  isFreeOrOneSize,
  modelNote,
  pickFirstInStockSize,
  sizeStory,
  sortProductSizes,
} from "@/lib/product-display";
import { useCartStore } from "@/store/cart";
import { useUiStore } from "@/store/ui";
import { useRequireAuth } from "@/lib/use-require-auth";
import { toast } from "@/components/toast-host";
import { useAction } from "@/lib/use-action";
import { BusyContent } from "@/components/loader";

/** Lookbook tile — one product; multi-size expands to size chips then bag. */
export default function ProductCard({
  product,
  priority = false,
  showQuickBag = true,
}: {
  product: Product;
  cta?: string;
  priority?: boolean;
  showQuickBag?: boolean;
}) {
  const promos = merchBadgesFromProduct(product.badges, product.badge);
  const addItem = useCartStore((s) => s.addItem);
  const openBag = useUiStore((s) => s.openBag);
  const requireAuth = useRequireAuth();
  const addAction = useAction(500);
  const [pickingSize, setPickingSize] = useState(false);

  const sizes = sortProductSizes(product.sizes);
  const anyStock = sizes.some((s) => (product.stock[s.value] || 0) > 0);
  const freeOrOne = isFreeOrOneSize(product);
  const multiSize = !freeOrOne && sizes.length > 1;
  const story = sizeStory({ ...product, sizes });
  const model = freeOrOne ? null : modelNote(product);

  function addSize(size: string) {
    requireAuth(() => {
      addAction.run(async () => {
        const result = addItem(product, size, 1);
        if (!result.ok) {
          toast(
            result.reason === "out_of_stock"
              ? "Out of stock"
              : "Bag already has the maximum for this size",
            "error",
          );
          return;
        }
        toast(
          freeOrOne ? "Added to bag" : `Added · size ${size}`,
          "success",
        );
        setPickingSize(false);
        openBag();
      });
    });
  }

  function quickAdd(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (!anyStock) return;
    if (multiSize) {
      setPickingSize(true);
      return;
    }
    const size = pickFirstInStockSize({ ...product, sizes });
    if (!size) {
      toast("This piece is unavailable", "error");
      return;
    }
    addSize(size);
  }

  return (
    <article className="group relative">
      <Link href={`/product/${product.id}`} className="block">
        <div className="relative aspect-[3/4] overflow-hidden">
          <DualImageAuto
            images={product.images}
            alt={product.name}
            priority={priority}
            className="absolute inset-0"
            sizes="(max-width: 768px) 50vw, (max-width: 1280px) 50vw, 640px"
          />
          {promos[0] ? (
            <span
              className={`absolute left-3 top-3 z-[1] ${promoBadgeClass(promos[0], 0, "card")}`}
            >
              {promos[0]}
            </span>
          ) : null}

          {showQuickBag ? (
            <div
              className={`absolute inset-x-0 bottom-0 z-[2] p-2.5 transition duration-300 ease-[cubic-bezier(0.2,0,0,1)] max-md:translate-y-0 max-md:opacity-100 max-md:p-2 ${
                pickingSize
                  ? "translate-y-0 opacity-100"
                  : "translate-y-full opacity-0 group-hover:translate-y-0 group-hover:opacity-100"
              }`}
            >
              {anyStock && pickingSize && multiSize ? (
                <div
                  className="relative mx-auto flex w-full max-w-[14rem] origin-bottom flex-col gap-2 border border-white/45 bg-white/25 p-2 backdrop-blur-md transition duration-200 ease-[cubic-bezier(0.2,0,0,1)]"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                  }}
                >
                  {addAction.pending ? (
                    <p className="text-center">
                      <span
                        className="cta-link-on-dark cta-link-chip"
                        aria-busy="true"
                        data-busy="true"
                      >
                        Adding…
                      </span>
                    </p>
                  ) : null}
                  <div className="flex flex-wrap justify-center gap-x-3 gap-y-1">
                    {sizes.map((s) => {
                      const qty = product.stock[s.value] || 0;
                      const ok = qty > 0;
                      return (
                        <button
                          key={s.value}
                          type="button"
                          disabled={!ok || addAction.pending}
                          onClick={() => ok && addSize(s.value)}
                          className={`cta-link-chip cta-link-on-dark disabled:pointer-events-none disabled:opacity-35 ${
                            ok ? "" : "line-through"
                          }`}
                        >
                          {s.label}
                        </button>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    disabled={addAction.pending}
                    className="cta-link-on-dark cta-link-chip mx-auto opacity-70"
                    onClick={() => setPickingSize(false)}
                  >
                    Cancel
                  </button>
                </div>
              ) : anyStock ? (
                <button
                  type="button"
                  onClick={quickAdd}
                  disabled={addAction.pending}
                  className="cta-link-on-dark cta-link-chip mx-auto"
                >
                  <BusyContent busy={addAction.pending} tone="light">
                    {freeOrOne
                      ? "Add to bag"
                      : multiSize
                        ? "Select size"
                        : "Add to bag"}
                  </BusyContent>
                </button>
              ) : (
                <Link
                  href={`/product/${product.id}`}
                  onClick={(e) => e.stopPropagation()}
                  className="cta-link-on-dark cta-link-chip mx-auto"
                >
                  Show interest
                </Link>
              )}
            </div>
          ) : null}
        </div>
        <h3 className="mt-5 font-serif text-base font-normal leading-snug tracking-tight text-ink md:text-lg">
          {product.name}
        </h3>
        <p className="mt-1.5 text-[13px] tabular-nums tracking-wide text-ink/60">
          {formatINR(product.price)}
          {product.compareAtPrice ? (
            <span className="ml-2 text-ink/35 line-through">
              {formatINR(product.compareAtPrice)}
            </span>
          ) : null}
        </p>
        <p className="mt-1 text-[11px] tracking-wide text-ink/40">
          {story}
          {model ? ` · ${model}` : ""}
        </p>
      </Link>
    </article>
  );
}
