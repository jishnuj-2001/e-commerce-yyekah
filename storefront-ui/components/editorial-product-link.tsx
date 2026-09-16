"use client";

import Link from "next/link";
import DualImageAuto from "@/components/dual-image-auto";
import { FadeImage } from "@/components/fade-image";
import { useFormatPrice } from "@/lib/use-format-price";

type Props = {
  id: string;
  name: string;
  price: number;
  currencyCode?: string | null;
  images: string[];
  className?: string;
  frameClassName?: string;
  sizes?: string;
  /** Dual-image swap between the first two photos. Default on for every tile. */
  dual?: boolean;
};

/** Homepage / collection magazine product tile — market currency + press motion. */
export default function EditorialProductLink({
  id,
  name,
  price,
  currencyCode,
  images,
  className = "",
  frameClassName = "magazine-product-frame",
  sizes = "(max-width:1024px) 92vw, 448px",
  dual = true,
}: Props) {
  const formatPrice = useFormatPrice();
  const src = images.filter(Boolean);

  return (
    <Link
      href={`/product/${id}`}
      className={`magazine-product-link tile-route-hit group relative block outline-none ${className}`}
    >
      <div
        className={`relative overflow-hidden bg-[#f0f0f0] ${frameClassName}`}
      >
        <div className="absolute inset-0 origin-center transition-transform duration-700 ease-[cubic-bezier(0.2,0,0,1)] will-change-transform group-hover:scale-[1.045] group-active:scale-[0.97] group-[&[data-route-busy]]:scale-[1.03]">
          {dual && src.length > 1 ? (
            <DualImageAuto
              images={src}
              alt={name}
              className="absolute inset-0"
              sizes={sizes}
            />
          ) : src[0] ? (
            <FadeImage
              src={src[0]}
              alt={name}
              fill
              className="object-cover"
              sizes={sizes}
            />
          ) : (
            <div className="absolute inset-0 bg-[#f0f0f0]" />
          )}
        </div>
        <span className="pointer-events-none absolute inset-0 bg-ink/0 transition-colors duration-300 group-active:bg-ink/[0.04]" />
      </div>
      <div className="mt-4 flex items-baseline justify-between gap-4">
        <h3 className="min-w-0 flex-1 truncate font-serif text-[15px] font-normal tracking-tight text-ink md:text-base">
          {name}
        </h3>
        <p className="shrink-0 text-[13px] tabular-nums text-ink/55">
          {formatPrice(price, currencyCode)}
        </p>
      </div>
    </Link>
  );
}
