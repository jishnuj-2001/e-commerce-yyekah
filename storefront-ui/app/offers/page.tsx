"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  fetchBanners,
  fetchOffers,
  fetchSales,
  type PublicOffer,
  type PublicSale,
  type StorefrontBanner,
} from "@/lib/customer-api";
import { formatINR } from "@/lib/format";
import { OffersPageSkeleton } from "@/components/skeletons";
import SectionReveal from "@/components/section-reveal";
import { useAuthStore } from "@/store/auth";
import { useMarketStore } from "@/store/market";
import { awaitAtLeast } from "@/lib/await-at-least";
import Presence from "@/components/presence";

function saleHref(s: PublicSale): string {
  if (!s.target) return "/shop";
  const q = encodeURIComponent(s.target);
  if (s.scope === "COLLECTION") return `/shop?collection=${q}`;
  if (s.scope === "OCCASION") return `/shop?occasion=${q}`;
  if (s.scope === "CATEGORY") return `/shop?category=${q}`;
  return "/shop";
}

function saleScopeLabel(s: PublicSale): string {
  if (s.scope === "ALL") return "All products";
  if (s.scope === "COLLECTION") return `Collection: ${s.target}`;
  if (s.scope === "OCCASION") return `Occasion: ${s.target}`;
  if (s.scope === "CATEGORY") return `Category: ${s.target}`;
  return s.target || "Selected products";
}

function offerAppliesLabel(o: PublicOffer): string | null {
  if (o.appliesTo === "COLLECTION") return "Matching collection items";
  if (o.appliesTo === "PRODUCTS") return "Matching products only";
  if (o.appliesTo === "CUSTOMERS") return "For selected customers";
  return null;
}

function offerCta(o: PublicOffer): { href: string; label: string } {
  if (o.shopHref) {
    if (o.appliesTo === "CUSTOMERS") return { href: o.shopHref, label: "Visit YYEKAH" };
    if (o.appliesTo === "PRODUCTS" || o.appliesTo === "COLLECTION") {
      return { href: o.shopHref, label: "Shop the offer" };
    }
    return { href: o.shopHref, label: "Shop now" };
  }
  if (o.appliesTo === "CUSTOMERS") return { href: "/", label: "Visit YYEKAH" };
  if (o.appliesTo === "PRODUCTS" || o.appliesTo === "COLLECTION") {
    return { href: "/shop", label: "Shop the offer" };
  }
  return { href: "/shop", label: "Shop now" };
}

function offerSavings(o: PublicOffer): string {
  if (o.type === "PERCENT") return `${o.value}% off`;
  return `${formatINR(o.value / 100)} off`;
}

function formatEndsAt(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export default function OffersPage() {
  const [offers, setOffers] = useState<PublicOffer[] | null>(null);
  const [sales, setSales] = useState<PublicSale[] | null>(null);
  const [banners, setBanners] = useState<StorefrontBanner[] | null>(null);
  const marketId = useMarketStore((s) => s.market?.id);
  const user = useAuthStore((s) => s.user);
  const authReady = useAuthStore((s) => s.ready);

  const offerCtx = useMemo(
    () => ({
      marketId,
    }),
    [marketId],
  );

  useEffect(() => {
    if (!authReady) return;
    let cancelled = false;
    void awaitAtLeast(
      Promise.all([fetchOffers(offerCtx), fetchSales(), fetchBanners()]),
    ).then(([o, s, b]) => {
      if (cancelled) return;
      setOffers(Array.isArray(o) ? o : []);
      setSales(Array.isArray(s) ? s : []);
      setBanners(Array.isArray(b) ? b : []);
    });
    return () => {
      cancelled = true;
    };
  }, [authReady, offerCtx, user?.id]);

  const loading =
    !authReady || offers === null || sales === null || banners === null;
  const empty =
    !loading &&
    offers.length === 0 &&
    sales.length === 0 &&
    banners.length === 0;

  if (loading) return <OffersPageSkeleton />;

  return (
    <Presence childKey={empty ? "empty" : "list"} variant="fade-up">
    <main className="bg-paper">
      <header className="inward-enter-top border-b border-line">
        <div className="container-site py-14 md:py-20">
          <p className="eyebrow">Promotions</p>
          <h1 className="section-title mt-3">Current offers</h1>
          <p className="mt-4 max-w-lg text-sm leading-relaxed text-muted">
            Live sales, coupons, automatic discounts, and featured edits —
            applied when your bag qualifies.
          </p>
        </div>
      </header>

      <section className="container-site py-12 md:py-16">
        {empty ? (
          <p className="border border-dashed border-line py-20 text-center text-sm text-muted">
            No active offers right now.{" "}
            <Link
              href="/shop"
              className="text-ink underline-offset-2 hover:underline"
            >
              Browse the shop
            </Link>
          </p>
        ) : (
          <div className="space-y-14">
            {sales.length > 0 ? (
              <SectionReveal>
                <h2 className="font-serif text-2xl text-ink">Live sales</h2>
                <p className="mt-2 text-sm text-muted">
                  Prices already reduced on qualifying pieces — no code needed.
                </p>
                <ul className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                  {sales.map((s, i) => {
                    const ends = formatEndsAt(s.endsAt);
                    const href = saleHref(s);
                    return (
                      <SectionReveal
                        as="li"
                        key={s.id}
                        item
                        variant="fade-up"
                        delay={i * 50}
                        className="border border-line bg-white/80 p-6"
                      >
                        <p className="text-[10px] uppercase tracking-[0.18em] text-ink">
                          Sale · {s.percentOff}% off
                        </p>
                        <h3 className="mt-3 font-serif text-2xl text-ink">
                          {s.label || s.name}
                        </h3>
                        <p className="mt-2 text-xs text-muted">
                          {saleScopeLabel(s)}
                        </p>
                        {ends ? (
                          <p className="mt-1 text-xs text-muted">Until {ends}</p>
                        ) : null}
                        <Link
                          href={href}
                          className="cta-link mt-6 inline-flex text-[10px]"
                        >
                          Shop sale
                        </Link>
                      </SectionReveal>
                    );
                  })}
                </ul>
              </SectionReveal>
            ) : null}

            {offers.length > 0 ? (
              <SectionReveal>
                <h2 className="font-serif text-2xl text-ink">Offers</h2>
                <p className="mt-2 text-sm text-muted">
                  Qualifying auto offers apply at checkout. Collection and
                  product offers discount matching items only.
                </p>
                <ul className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                  {offers.map((o, i) => {
                    const ends = formatEndsAt(o.endsAt);
                    const cta = offerCta(o);
                    return (
                      <SectionReveal
                        as="li"
                        key={`${o.code || "auto"}-${o.label}-${i}`}
                        item
                        variant="fade-up"
                        delay={i * 50}
                        className="group relative overflow-hidden border border-[color:var(--madder)]/25 bg-white/80 p-6 transition duration-300 hover:border-[color:var(--madder)]/50 hover:bg-white"
                      >
                        <p className="text-[10px] uppercase tracking-[0.18em] text-muted">
                          {o.autoApply ? "Auto applied" : "Coupon"} ·{" "}
                          {offerSavings(o)}
                        </p>
                        <h3 className="mt-3 font-serif text-2xl text-ink md:text-[1.65rem]">
                          {o.label}
                        </h3>
                        {!o.autoApply && o.code ? (
                          <p className="mt-4 inline-block border border-[color:var(--madder)]/30 bg-[color:var(--madder)]/8 px-3 py-1.5 font-mono text-sm uppercase tracking-wider text-ink">
                            {o.code}
                          </p>
                        ) : null}
                        {o.minSubtotalPaise > 0 ? (
                          <p className="mt-3 text-xs text-muted">
                            Min order {formatINR(o.minSubtotalPaise / 100)}
                          </p>
                        ) : (
                          <p className="mt-3 text-xs text-muted">
                            No minimum order
                          </p>
                        )}
                        {offerAppliesLabel(o) ? (
                          <p className="mt-1 text-xs text-muted">
                            {offerAppliesLabel(o)}
                          </p>
                        ) : null}
                        {ends ? (
                          <p className="mt-1 text-xs text-muted">Until {ends}</p>
                        ) : null}
                        <Link
                          href={cta.href}
                          className="cta-link mt-7 inline-flex text-[10px]"
                        >
                          {cta.label}
                        </Link>
                      </SectionReveal>
                    );
                  })}
                </ul>
              </SectionReveal>
            ) : null}

            {banners.length > 0 ? (
              <SectionReveal>
                <h2 className="font-serif text-2xl text-ink">Featured edits</h2>
                <p className="mt-2 text-sm text-muted">
                  Current homepage carousel — same campaigns, collected here.
                </p>
                <ul className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                  {banners.map((b, i) => {
                    const href = b.ctaHref?.trim() || "/shop";
                    return (
                      <SectionReveal
                        as="li"
                        key={b.id}
                        item
                        variant="fade-up"
                        delay={i * 50}
                        className="overflow-hidden border border-line bg-white/80"
                      >
                        <div className="relative aspect-[16/10] bg-paper-muted">
                          <Image
                            src={b.imageUrl}
                            alt=""
                            fill
                            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                            className="object-cover"
                          />
                        </div>
                        <div className="p-5">
                          <h3 className="font-serif text-xl text-ink">
                            {b.title}
                          </h3>
                          {b.subtitle ? (
                            <p className="mt-2 text-xs leading-relaxed text-muted">
                              {b.subtitle}
                            </p>
                          ) : null}
                          <Link
                            href={href}
                            className="cta-link mt-5 inline-flex text-[10px]"
                          >
                            {b.ctaLabel?.trim() || "Explore"}
                          </Link>
                        </div>
                      </SectionReveal>
                    );
                  })}
                </ul>
              </SectionReveal>
            ) : null}
          </div>
        )}
      </section>
    </main>
    </Presence>
  );
}
