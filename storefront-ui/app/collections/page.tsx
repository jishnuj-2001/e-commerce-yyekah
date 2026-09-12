"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { listCollectionsClient, type PublicCollection } from "@/lib/collections-api";
import { fetchContentMap } from "@/lib/customer-api";
import SectionReveal from "@/components/section-reveal";
import { ProductGridSkeleton } from "@/components/skeletons";
import { isMarketsEnabled } from "@/lib/markets";
import { useMarketStore } from "@/store/market";
import { awaitAtLeast } from "@/lib/await-at-least";
import Presence from "@/components/presence";

const FALLBACK_INTRO =
  "Handloom, dye & embroidery — every season stays open. Shop in stock or show interest on sold-through pieces.";

export default function CollectionsIndexPage() {
  const [collections, setCollections] = useState<PublicCollection[] | null>(
    null,
  );
  const [intro, setIntro] = useState(FALLBACK_INTRO);
  const [loading, setLoading] = useState(true);
  const marketReady = useMarketStore((s) => s.ready);
  const marketHandle = useMarketStore((s) => s.market?.handle ?? "");

  useEffect(() => {
    if (isMarketsEnabled() && !marketReady) {
      setLoading(true);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setCollections(null);
    void awaitAtLeast(listCollectionsClient(marketHandle || undefined))
      .then((rows) => {
        if (!cancelled) setCollections(rows);
      })
      .catch(() => {
        if (!cancelled) setCollections([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [marketReady, marketHandle]);

  useEffect(() => {
    let cancelled = false;
    void fetchContentMap()
      .then((content) => {
        if (cancelled) return;
        const next = content.collections_intro?.trim();
        if (next) setIntro(next);
      })
      .catch(() => {
        /* keep fallback */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <main className="bg-paper pb-20 md:pb-24">
      <header className="inward-enter-top px-4 pb-4 pt-12 text-center sm:px-6 md:pb-6 md:pt-24">
        <p className="text-[10px] uppercase tracking-[0.32em] text-ink/35">
          Editions
        </p>
        <h1 className="mt-3 font-serif text-[clamp(2rem,8vw,3.75rem)] font-normal tracking-tight text-ink">
          Collections
        </h1>
        <p className="mx-auto mt-4 max-w-sm text-[13px] leading-relaxed text-ink/45 sm:max-w-lg sm:text-sm">
          {intro}
        </p>
      </header>

      <Presence
        childKey={
          loading || collections === null
            ? "skel"
            : collections.length === 0
              ? "empty"
              : "grid"
        }
        variant="fade-up"
        mode="wait"
      >
      {loading || collections === null ? (
        <div className="mx-auto max-w-[1400px] px-0 pt-6 sm:px-4 md:px-8 md:pt-10">
          <ProductGridSkeleton
            count={3}
            className="grid grid-cols-1 gap-6 sm:grid-cols-2 sm:gap-6 md:gap-8 lg:grid-cols-3"
          />
        </div>
      ) : collections.length === 0 ? (
        <p className="py-20 text-center text-sm text-ink/40">
          No collections published yet.
        </p>
      ) : (
        <ul className="mx-auto flex max-w-[1400px] flex-col gap-8 px-0 pt-6 sm:grid sm:grid-cols-2 sm:gap-6 sm:px-4 md:gap-8 md:px-8 lg:grid-cols-3">
          {collections.map((c, i) => (
            <SectionReveal as="li" key={c.id} delay={i * 50}>
              <Link href={`/collections/${c.slug}`} className="group block">
                <div className="relative aspect-[4/5] overflow-hidden bg-[#f0f0f0] sm:rounded-sm">
                  {c.heroImageUrl || c.coverImageUrl ? (
                    <>
                      <Image
                        src={c.mobileHeroImageUrl || c.coverImageUrl || c.heroImageUrl || ""}
                        alt=""
                        fill
                        unoptimized
                        className="object-cover object-[center_40%] transition duration-[800ms] ease-[cubic-bezier(0.2,0,0,1)] group-hover:scale-[1.02] group-active:scale-[0.99] md:hidden"
                        sizes="100vw"
                      />
                      <Image
                        src={c.heroImageUrl || c.coverImageUrl || ""}
                        alt=""
                        fill
                        unoptimized
                        className="hidden object-cover object-[center_32%] transition duration-[800ms] ease-[cubic-bezier(0.2,0,0,1)] group-hover:scale-[1.03] md:block"
                        sizes="(max-width:768px) 100vw, 33vw"
                      />
                    </>
                  ) : null}
                  <div className="overlay-inward-bottom absolute inset-x-3 bottom-3 px-4 py-4 sm:inset-x-4 sm:bottom-4 sm:px-5 sm:py-5">
                    {c.periodCode ? (
                      <p className="text-[10px] uppercase tracking-[0.28em] text-white/70">
                        {c.periodCode}
                      </p>
                    ) : null}
                    <h2 className="mt-1 font-serif text-2xl tracking-tight text-white md:text-3xl">
                      {c.title}
                    </h2>
                    {c.subtitle ? (
                      <p className="mt-2 line-clamp-2 text-[12px] leading-relaxed text-white/75 sm:text-[13px]">
                        {c.subtitle}
                      </p>
                    ) : null}
                  </div>
                </div>
              </Link>
            </SectionReveal>
          ))}
        </ul>
      )}
      </Presence>
    </main>
  );
}
