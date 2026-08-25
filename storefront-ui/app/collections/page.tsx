"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import SectionHeader from "@/components/section-header";
import EmptyState from "@/components/empty-state";
import { SectionHeaderSkeleton, Skeleton } from "@/components/skeletons";
import { useCatalogProducts } from "@/lib/use-catalog";
import { fetchBootstrap, fetchContentMap } from "@/lib/customer-api";

function collectionSlug(name: string) {
  return encodeURIComponent(name.trim());
}

export default function CollectionsPage() {
  const { products, loading } = useCatalogProducts();
  const [intro, setIntro] = useState<string | null>(null);
  const [introReady, setIntroReady] = useState(false);
  const [bootstrapCollections, setBootstrapCollections] = useState<string[]>(
    [],
  );

  useEffect(() => {
    void fetchContentMap()
      .then((map) => {
        setIntro(
          map.collections_intro?.trim() ||
            "Stories on the loom — explore each collection.",
        );
      })
      .catch(() => {
        setIntro("Stories on the loom — explore each collection.");
      })
      .finally(() => setIntroReady(true));
    void fetchBootstrap().then((b) => {
      if (b?.collections?.length) setBootstrapCollections(b.collections);
    });
  }, []);

  const collections = useMemo(() => {
    if (bootstrapCollections.length) return [...bootstrapCollections].sort();
    const set = new Set(
      products.map((p) => p.collection).filter((c): c is string => Boolean(c)),
    );
    return Array.from(set).sort();
  }, [products, bootstrapCollections]);

  const pageReady =
    introReady && !(loading && collections.length === 0);

  return (
    <main className="container-site page-enter py-10 md:py-14">
      {!pageReady ? (
        <>
          <SectionHeaderSkeleton withAction={false} />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-hidden>
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-24 w-full rounded-none" />
            ))}
          </div>
        </>
      ) : (
        <>
          <SectionHeader
            eyebrow="Browse"
            title="Collections"
            subtitle={intro ?? undefined}
          />

          {collections.length === 0 ? (
            <EmptyState
              title="No collections yet."
              action={{ href: "/shop", label: "Browse shop" }}
            />
          ) : (
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {collections.map((c) => (
                <li key={c}>
                  <Link
                    href={`/collections/${collectionSlug(c)}`}
                    className="group block border border-cream-dark px-5 py-6 transition hover:border-terracotta"
                  >
                    <p className="font-serif text-2xl text-ink transition group-hover:text-terracotta">
                      {c}
                    </p>
                    <p className="mt-2 text-xs uppercase tracking-[0.14em] text-muted">
                      View collection →
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </main>
  );
}
