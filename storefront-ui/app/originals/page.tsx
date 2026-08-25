"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import SectionHeader from "@/components/section-header";
import ProductGrid from "@/components/product-grid";
import CollectionHero from "@/components/collection-hero";
import { IMAGES } from "@/lib/mock-data";
import { useCatalogPage } from "@/lib/use-catalog";
import { fetchContentMap } from "@/lib/customer-api";
import { CraftBandSkeleton, HomeSplitPanelsSkeleton, ProductSectionSkeleton } from "@/components/skeletons";

const CRAFTS = [
  {
    title: "Hand Block Printing",
    img: IMAGES.blockPrint,
    copy: "Teak blocks, vegetable dye, and a printer who still counts the repeats by eye.",
  },
  {
    title: "Hand Embroidery",
    img: IMAGES.embroidery,
    copy: "Quiet stitching that celebrates organic imperfection — never factory-identical.",
  },
  {
    title: "Natural Dye & Handloom",
    img: IMAGES.loom,
    copy: "Indigo vats, warm sand tones, and cloth that softens with every wash.",
  },
];

export default function OriginalsPage() {
  const [intro, setIntro] = useState<string | null>(null);
  const [introReady, setIntroReady] = useState(false);

  const { items, loading, total } = useCatalogPage({
    isOriginal: true,
    sort: "featured",
    pageSize: 24,
  });

  useEffect(() => {
    void fetchContentMap()
      .then((map) => {
        setIntro(
          map.originals_intro?.trim() ||
            "Originals are not trend drops. They are contemporary silhouettes built with traditional craft — made to feel calm, comfortable, and lasting.",
        );
      })
      .catch(() => {
        setIntro(
          "Originals are not trend drops. They are contemporary silhouettes built with traditional craft — made to feel calm, comfortable, and lasting.",
        );
      })
      .finally(() => setIntroReady(true));
  }, []);

  const pageReady = introReady && !loading;

  return (
    <main className="page-enter">
      <CollectionHero
        variant="originals"
        eyebrow="YYEKAH Originals"
        title="Signature originals"
        subtitle={intro}
        loading={!pageReady}
        image={IMAGES.embroidery}
      />

      {!pageReady ? (
        <>
          <HomeSplitPanelsSkeleton />
          <section className="bg-cream-muted py-16">
            <div className="container-site">
              <ProductSectionSkeleton count={3} align="center" />
            </div>
          </section>
          <section className="container-site py-16">
            <ProductSectionSkeleton count={8} align="center" />
          </section>
          <CraftBandSkeleton />
        </>
      ) : (
        <>
      <section className="container-site grid items-center gap-12 py-16 md:grid-cols-2 md:py-20">
        <div>
          <SectionHeader
            eyebrow="Signature"
            title="Unique by design"
            subtitle="Every original begins in the atelier — cut for modern lives, finished by hand."
          />
          <div className="mt-2 grid grid-cols-3 gap-4 text-center">
            {[
              ["100%", "handmade touch"],
              ["Small", "batches"],
              ["Years", "not weeks"],
            ].map(([n, l]) => (
              <div key={l} className="border border-cream-dark p-4">
                <p className="font-serif text-3xl text-terracotta">{n}</p>
                <p className="mt-1 text-xs uppercase tracking-widest text-muted">
                  {l}
                </p>
              </div>
            ))}
          </div>
        </div>
        <div className="relative min-h-[400px] overflow-hidden">
          <Image src={IMAGES.loom} alt="" fill className="object-cover" />
        </div>
      </section>

      <section className="bg-cream-muted py-16">
        <div className="container-site">
          <SectionHeader title="Behind the craft" align="center" />
          <div className="grid gap-8 md:grid-cols-3">
            {CRAFTS.map((c) => (
              <article key={c.title}>
                <div className="relative aspect-square overflow-hidden">
                  <Image
                    src={c.img}
                    alt={c.title}
                    fill
                    className="object-cover transition duration-700 hover:scale-[1.03]"
                  />
                </div>
                <h3 className="mt-4 font-serif text-2xl">{c.title}</h3>
                <p className="mt-2 text-sm text-ink/70">{c.copy}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="container-site py-16">
        <SectionHeader
          title="The originals edit"
          subtitle={
            total > 0
              ? `${total} ${total === 1 ? "piece" : "pieces"}`
              : undefined
          }
          align="center"
        />
        <ProductGrid products={items} />
      </section>

      <section className="container-site mb-20 grid overflow-hidden border border-cream-dark md:grid-cols-2">
        <div className="relative min-h-[360px]">
          <Image
            src={IMAGES.weavingHands}
            alt="Artisan"
            fill
            className="object-cover"
          />
        </div>
        <div className="flex flex-col justify-center bg-white p-10">
          <p className="eyebrow">Artisan spotlight</p>
          <h2 className="mt-3 font-serif text-3xl">The hand behind the cloth</h2>
          <p className="mt-4 font-serif text-xl italic text-ink/70">
            “The cloth tells you when it is finished — not the calendar.”
          </p>
        </div>
      </section>
        </>
      )}
    </main>
  );
}
