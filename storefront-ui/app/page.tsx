"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import CollectionMagazine from "@/components/collection-magazine";
import { CollectionMagazineSkeleton } from "@/components/skeletons";
import {
  getFeaturedCollectionClient,
  type PublicCollection,
} from "@/lib/collections-api";
import { isMarketsEnabled } from "@/lib/markets";
import { useMarketStore } from "@/store/market";

export default function HomePage() {
  const [featured, setFeatured] = useState<PublicCollection | null | undefined>(
    undefined,
  );
  const marketReady = useMarketStore((s) => s.ready);
  const marketHandle = useMarketStore((s) => s.market?.handle ?? "");

  useEffect(() => {
    if (isMarketsEnabled() && !marketReady) {
      setFeatured(undefined);
      return;
    }
    let cancelled = false;
    setFeatured(undefined);
    void getFeaturedCollectionClient(marketHandle || undefined)
      .then((row) => {
        if (!cancelled) setFeatured(row);
      })
      .catch(() => {
        if (!cancelled) setFeatured(null);
      });
    return () => {
      cancelled = true;
    };
  }, [marketReady, marketHandle]);

  if (featured === undefined) {
    return <CollectionMagazineSkeleton />;
  }

  if (!featured) {
    return (
      <main className="flex min-h-[70vh] flex-col items-center justify-center bg-paper px-6 text-center">
        <p className="text-[11px] uppercase tracking-[0.2em] text-muted">
          YYEKAH
        </p>
        <h1 className="mt-4 max-w-lg font-serif text-3xl text-ink md:text-4xl">
          The next collection is being prepared
        </h1>
        <p className="mt-4 max-w-md text-sm leading-relaxed text-muted">
          Browse the shop while we craft the next seasonal drop. Limited pieces —
          never restocked.
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-8">
          <Link href="/shop" className="cta-link">
            Shop
          </Link>
          <Link href="/collections" className="cta-link-muted">
            Collections
          </Link>
        </div>
      </main>
    );
  }

  const collection: PublicCollection = {
    ...featured,
    sections: (featured.sections || []).map((s) =>
      s.type === "hero" || s.key === "hero"
        ? { ...s, viewportHeightPct: 88 }
        : s,
    ),
  };

  return <CollectionMagazine collection={collection} />;
}
