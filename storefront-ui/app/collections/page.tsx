"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { listCollectionsClient, type PublicCollection } from "@/lib/collections-api";
import SectionReveal from "@/components/section-reveal";
import { ProductGridSkeleton } from "@/components/skeletons";

export default function CollectionsIndexPage() {
  const [collections, setCollections] = useState<PublicCollection[] | null>(
    null,
  );

  useEffect(() => {
    let cancelled = false;
    void listCollectionsClient()
      .then((rows) => {
        if (!cancelled) setCollections(rows);
      })
      .catch(() => {
        if (!cancelled) setCollections([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <main className="bg-paper pb-24">
      <header className="animate-panel-in px-6 pb-6 pt-16 text-center md:pt-24">
        <h1 className="font-serif text-4xl font-normal tracking-tight text-ink md:text-6xl">
          Collections
        </h1>
        <p className="mx-auto mt-5 max-w-lg text-sm leading-relaxed text-ink/45">
          Every edition stays open — shop what is in stock, show interest on
          sold-through pieces. Earlier seasons remain here.
        </p>
      </header>

      {collections === null ? (
        <div className="mx-auto max-w-[1400px] px-4 pt-10 md:px-8">
          <ProductGridSkeleton
            count={3}
            className="grid grid-cols-1 gap-10 sm:grid-cols-2 md:gap-8 lg:grid-cols-3"
          />
        </div>
      ) : collections.length === 0 ? (
        <p className="py-20 text-center text-sm text-ink/40">
          No editions published yet.
        </p>
      ) : (
        <ul className="mx-auto grid max-w-[1400px] grid-cols-1 gap-10 px-4 pt-10 sm:grid-cols-2 sm:gap-6 md:gap-8 md:px-8 lg:grid-cols-3">
          {collections.map((c, i) => (
            <SectionReveal as="li" key={c.id} delay={i * 50}>
              <Link href={`/collections/${c.slug}`} className="group block">
                <div className="relative aspect-[4/5] overflow-hidden bg-[#f0f0f0] sm:aspect-[3/4]">
                  {c.heroImageUrl || c.coverImageUrl ? (
                    <Image
                      src={c.heroImageUrl || c.coverImageUrl || ""}
                      alt=""
                      fill
                      unoptimized
                      className="object-cover object-[center_38%] transition duration-[800ms] ease-[cubic-bezier(0.2,0,0,1)] group-hover:scale-[1.03] sm:object-[center_32%]"
                      sizes="(max-width:768px) 100vw, 33vw"
                    />
                  ) : null}
                </div>
                <h2 className="mt-2 font-serif text-2xl tracking-tight text-ink md:text-3xl">
                  {c.title}
                </h2>
                {c.periodCode ? (
                  <p className="mt-1 text-[11px] uppercase tracking-[0.2em] text-ink/40">
                    {c.periodCode}
                  </p>
                ) : null}
              </Link>
            </SectionReveal>
          ))}
        </ul>
      )}
    </main>
  );
}
