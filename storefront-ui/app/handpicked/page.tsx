"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import SectionHeader from "@/components/section-header";
import ProductGrid from "@/components/product-grid";
import EmptyState from "@/components/empty-state";
import CollectionHero from "@/components/collection-hero";
import { IMAGES } from "@/lib/mock-data";
import { fetchContentMap, fetchMerch } from "@/lib/customer-api";
import type { Product } from "@/types";
import { ProductSectionSkeleton } from "@/components/skeletons";

const FALLBACK_INTRO =
  "Pieces we pick and curate — craft, character, and conscious design from partner ateliers.";

export default function HandpickedPage() {
  const [intro, setIntro] = useState<string | null>(null);
  const [introReady, setIntroReady] = useState(false);
  const [items, setItems] = useState<Product[]>([]);
  const [heroImage, setHeroImage] = useState(IMAGES.indigo);
  const [loading, setLoading] = useState(true);
  const [heroReady, setHeroReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void Promise.all([fetchMerch(), fetchContentMap()])
      .then(([merch, map]) => {
        if (cancelled) return;
        setIntro(map.handpicked_intro?.trim() || FALLBACK_INTRO);
        setIntroReady(true);
        const list = merch?.handpicked ?? [];
        setItems(list);
        const fromMerch = list.find((p) => p.images?.[0])?.images?.[0];
        if (fromMerch) setHeroImage(fromMerch);
        setHeroReady(true);
      })
      .catch(() => {
        if (!cancelled) {
          setIntro(FALLBACK_INTRO);
          setIntroReady(true);
          setHeroReady(true);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const pageReady = introReady && heroReady && !loading;

  return (
    <main className="page-enter">
      <CollectionHero
        variant="selects"
        eyebrow="Selects"
        title="The Selects edit"
        subtitle={intro}
        loading={!pageReady}
        image={heroImage}
        imageReady={heroReady}
      />

      <div className="container-site py-10 md:py-14">
        {!pageReady ? (
          <ProductSectionSkeleton count={8} />
        ) : (
          <>
            <SectionHeader
              eyebrow="Curated"
              title="Handpicked for you"
              subtitle={
                items.length > 0
                  ? `${items.length} ${items.length === 1 ? "piece" : "pieces"} in the edit`
                  : "Pieces we curate for craft and character"
              }
            />
            {items.length === 0 ? (
              <EmptyState
                title="No Selects pieces yet."
                action={{ href: "/shop", label: "Browse all pieces" }}
              />
            ) : (
              <ProductGrid products={items} count={8} />
            )}
            {items.length > 0 ? (
              <div className="mt-12 text-center">
                <Link href="/shop" className="link-arrow">
                  Browse all pieces
                  <span aria-hidden>→</span>
                </Link>
              </div>
            ) : null}
          </>
        )}
      </div>
    </main>
  );
}
