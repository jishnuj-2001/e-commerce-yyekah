"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { fetchOffers, fetchSales, type PublicOffer } from "@/lib/customer-api";
import { formatINR } from "@/lib/format";
import { OffersPageSkeleton } from "@/components/skeletons";

type SaleOffer = {
  id: string;
  name: string;
  label: string;
  scope: string;
  target: string | null;
  percentOff: number;
};

export default function OffersPage() {
  const [offers, setOffers] = useState<PublicOffer[] | null>(null);
  const [sales, setSales] = useState<SaleOffer[] | null>(null);

  useEffect(() => {
    void Promise.all([fetchOffers(), fetchSales()])
      .then(([o, s]) => {
        setOffers(o);
        setSales(s);
      })
      .catch(() => {
        setOffers([]);
        setSales([]);
      });
  }, []);

  const loading = offers === null || sales === null;
  const empty = !loading && offers.length === 0 && sales.length === 0;

  if (loading) return <OffersPageSkeleton />;

  return (
    <main>
      <section className="surface-soft border-b border-cream-dark/60">
        <div className="container-site py-14 md:py-20">
          <p className="eyebrow">Promotions</p>
          <h1 className="section-title mt-3">Current offers</h1>
          <div className="divider-gold mt-5 ml-0" />
          <p className="mt-4 max-w-lg text-sm leading-relaxed text-muted">
            Sale prices, coupons, and automatic discounts — applied when your
            cart qualifies.
          </p>
        </div>
      </section>

      <section className="container-site py-12 md:py-16">
        {empty ? (
          <p className="border border-dashed border-cream-dark py-20 text-center text-sm text-muted">
            No active offers right now.{" "}
            <Link href="/shop" className="text-terracotta underline-offset-2 hover:underline">
              Browse the shop
            </Link>
          </p>
        ) : (
          <div className="space-y-12">
            {sales.length > 0 ? (
              <div>
                <h2 className="font-serif text-2xl text-ink">Live sales</h2>
                <p className="mt-2 text-sm text-muted">
                  Prices already reduced on qualifying pieces — no code needed.
                </p>
                <ul className="stagger-children mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                  {sales.map((s) => (
                    <li
                      key={s.id}
                      className="border border-cream-dark/80 bg-white/80 p-6"
                    >
                      <p className="text-[10px] uppercase tracking-[0.18em] text-terracotta">
                        Sale · {s.percentOff}% off
                      </p>
                      <h3 className="mt-3 font-serif text-2xl text-ink">
                        {s.label || s.name}
                      </h3>
                      <p className="mt-2 text-xs text-muted">
                        {s.scope === "ALL"
                          ? "All products"
                          : s.scope === "COLLECTION"
                            ? `Collection: ${s.target}`
                            : `Category: ${s.target}`}
                      </p>
                      <Link href="/shop" className="btn-ink mt-6 inline-flex text-[10px]">
                        Shop sale
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {offers.length > 0 ? (
              <div>
                <h2 className="font-serif text-2xl text-ink">Coupons</h2>
                <ul className="stagger-children mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                  {offers.map((o, i) => (
                    <li
                      key={`${o.code || "auto"}-${i}`}
                      className="group relative overflow-hidden border border-cream-dark/80 bg-white/80 p-6 transition duration-300 hover:border-terracotta/40 hover:bg-white"
                    >
                      <p className="text-[10px] uppercase tracking-[0.18em] text-gold">
                        {o.autoApply ? "Auto applied" : "Coupon"}
                      </p>
                      <h3 className="mt-3 font-serif text-2xl text-ink md:text-[1.65rem]">
                        {o.label}
                      </h3>
                      {!o.autoApply && o.code && (
                        <p className="mt-4 inline-block border border-dashed border-terracotta/40 bg-terracotta/5 px-3 py-1.5 font-mono text-sm uppercase tracking-wider text-terracotta">
                          {o.code}
                        </p>
                      )}
                      {o.minSubtotalPaise > 0 && (
                        <p className="mt-3 text-xs text-muted">
                          Min order {formatINR(o.minSubtotalPaise / 100)}
                        </p>
                      )}
                      <Link href="/shop" className="btn-ink mt-7 inline-flex text-[10px]">
                        Shop now
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        )}
      </section>
    </main>
  );
}
