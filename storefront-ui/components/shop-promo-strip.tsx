"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  fetchOffers,
  fetchSales,
  type PublicOffer,
} from "@/lib/customer-api";
import { Skeleton } from "@/components/skeletons";

type SaleRow = {
  id: string;
  name: string;
  label: string;
  percentOff: number;
};

type Chip = {
  id: string;
  kind: "sale" | "coupon" | "auto";
  text: string;
  href: string;
};

/**
 * Slim shop strip for live sales / coupons — fills empty chrome above the grid.
 */
export default function ShopPromoStrip() {
  const [chips, setChips] = useState<Chip[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([fetchOffers(), fetchSales()])
      .then(([offers, sales]) => {
        if (cancelled) return;
        const next: Chip[] = [];
        for (const s of (sales as SaleRow[] | null) || []) {
          const label = (s.label || s.name || "").trim();
          if (!label) continue;
          next.push({
            id: `sale-${s.id}`,
            kind: "sale",
            text: label.toLowerCase().includes("%")
              ? label
              : `${label} · ${s.percentOff}% off`,
            href: "/offers",
          });
          if (next.length >= 4) break;
        }
        for (const [i, o] of ((offers as PublicOffer[] | null) || []).entries()) {
          if (next.length >= 4) break;
          const code = o.code?.trim();
          const label = o.label?.trim();
          if (o.autoApply) {
            next.push({
              id: `auto-${code || label || i}`,
              kind: "auto",
              text: label || "Auto offer on qualifying bags",
              href: "/offers",
            });
          } else if (code) {
            next.push({
              id: `coupon-${code}`,
              kind: "coupon",
              text: label ? `${code} · ${label}` : `Use code ${code}`,
              href: "/offers",
            });
          }
        }
        setChips(next);
      })
      .catch(() => {
        if (!cancelled) setChips([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (chips === null) {
    return (
      <div
        className="mb-5 flex h-9 items-center gap-2 overflow-hidden border border-line bg-cream-muted/40 px-3"
        aria-busy="true"
        aria-label="Loading offers"
      >
        <Skeleton className="h-3 w-16 rounded-none" />
        <Skeleton className="h-5 w-28 rounded-none" />
        <Skeleton className="h-5 w-36 rounded-none" />
      </div>
    );
  }

  if (!chips.length) return null;

  return (
    <div className="mb-5 flex min-h-9 flex-wrap items-center gap-x-2 gap-y-1.5 border border-line bg-cream-muted/40 px-3 py-1.5">
      <span className="shrink-0 text-[9px] font-medium uppercase tracking-[0.16em] text-muted">
        Offers
      </span>
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
        {chips.map((c) => (
          <Link
            key={c.id}
            href={c.href}
            className={`inline-flex max-w-full truncate px-2 py-0.5 text-[10px] uppercase tracking-[0.08em] transition hover:opacity-90 ${
              c.kind === "sale"
                ? "bg-terracotta/15 text-terracotta"
                : c.kind === "auto"
                  ? "bg-ink/8 text-ink"
                  : "border border-gold/50 bg-gold/10 text-ink"
            }`}
          >
            {c.text}
          </Link>
        ))}
      </div>
      <Link
        href="/offers"
        className="shrink-0 text-[10px] uppercase tracking-[0.12em] text-terracotta transition hover:text-ink"
      >
        All →
      </Link>
    </div>
  );
}
