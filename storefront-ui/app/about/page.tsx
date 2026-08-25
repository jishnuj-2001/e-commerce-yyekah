"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { IMAGES } from "@/lib/mock-data";
import { fetchContentMap } from "@/lib/customer-api";
import { AboutPageSkeleton } from "@/components/skeletons";

const FALLBACK =
  "YYEKAH is a slow fashion atelier rooted in Indian craft.";

const TECHNIQUES = [
  {
    title: "Hand block printing",
    copy: "Teak blocks and natural colour — each repeat counted by eye.",
    img: IMAGES.blockPrint,
  },
  {
    title: "Natural dyeing",
    copy: "Plants, roots, and minerals. Colour that ages with the cloth.",
    img: IMAGES.dyeing,
  },
  {
    title: "Hand embroidery",
    copy: "Quiet stitching. Organic imperfections are signatures of the artisan's hand.",
    img: IMAGES.embroidery,
  },
  {
    title: "Weaving",
    copy: "Cloth made slowly on the loom — softens with every wash.",
    img: IMAGES.loom,
  },
  {
    title: "Textile artistry",
    copy: "Traditional Indian craftsmanship with contemporary silhouettes.",
    img: IMAGES.weavingHands,
  },
] as const;

const MISSION = [
  "Preserve Indian textile traditions",
  "Empower skilled artisans",
  "Promote ethical manufacturing",
  "Reduce textile waste",
  "Create garments with lasting emotional and functional value",
] as const;

export default function AboutPage() {
  const [body, setBody] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    void fetchContentMap()
      .then((m) => {
        setBody(m.about_body || FALLBACK);
      })
      .catch(() => setBody(FALLBACK))
      .finally(() => setReady(true));
  }, []);

  if (!ready) return <AboutPageSkeleton />;

  return (
    <main className="page-enter">
      <section className="relative h-[min(70vh,520px)] w-full">
        <Image
          src={IMAGES.loom}
          alt=""
          fill
          className="object-cover"
          priority
          sizes="100vw"
        />
        <div className="absolute inset-0 bg-ink/45" />
        <div className="relative flex h-full flex-col justify-end px-6 pb-12 text-cream sm:px-10 md:px-14">
          <p className="text-[10px] uppercase tracking-[0.22em] text-gold">
            Craft
          </p>
          <h1 className="mt-2 font-serif text-4xl md:text-5xl lg:text-6xl">
            Unique.
          </h1>
          <p className="mt-3 max-w-xl text-sm text-cream/85 md:text-base">
            YYEKAH means unique — individuality, authenticity, and timeless
            value.
          </p>
          <p className="mt-4 text-[11px] uppercase tracking-[0.18em] text-cream/70">
            Buy less · Choose better · Wear longer
          </p>
        </div>
      </section>

      <section className="container-site grid gap-6 py-14 md:grid-cols-2 md:gap-8 md:py-20">
        <div className="border border-line bg-white p-6 md:p-8">
          <p className="eyebrow">Our designs</p>
          <h2 className="mt-2 font-serif text-2xl text-ink">Originals</h2>
          <p className="mt-3 text-sm leading-relaxed text-ink/70">
            Pieces we design — fabric and craft through traditional
            craftsmanship, made to last for years.
          </p>
          <Link href="/originals" className="link-arrow mt-6">
            Shop Originals →
          </Link>
        </div>
        <div className="border border-line bg-white p-6 md:p-8">
          <p className="eyebrow">We pick & curate</p>
          <h2 className="mt-2 font-serif text-2xl text-ink">Selects</h2>
          <p className="mt-3 text-sm leading-relaxed text-ink/70">
            Finished garments we carefully choose — for story, craftsmanship,
            and conscious design.
          </p>
          <Link href="/handpicked" className="link-arrow mt-6">
            Shop Selects →
          </Link>
        </div>
      </section>

      <section className="container-site pb-16">
        <h2 className="section-title">Craftsmanship</h2>
        <p className="mt-2 max-w-xl text-sm text-muted">
          Slight variations are signatures of the artisan&apos;s hand — not
          imperfections.
        </p>
        <div className="mt-10 grid gap-8 sm:grid-cols-2 lg:grid-cols-3">
          {TECHNIQUES.map((t) => (
            <div key={t.title}>
              <div className="relative mb-4 aspect-[4/3] overflow-hidden bg-cream-muted">
                <Image
                  src={t.img}
                  alt=""
                  fill
                  className="object-cover"
                  sizes="(max-width: 768px) 100vw, 33vw"
                />
              </div>
              <h3 className="font-serif text-xl text-ink">{t.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-ink/70">
                {t.copy}
              </p>
            </div>
          ))}
        </div>
      </section>

      <section className="surface-soft py-16">
        <div className="container-site grid gap-12 md:grid-cols-2">
          <div>
            <p className="eyebrow">Purpose</p>
            <p className="mt-3 animate-panel-in text-sm leading-relaxed text-ink/80">
              {body}
            </p>
            <p className="eyebrow mt-8">Vision</p>
            <p className="mt-3 text-sm leading-relaxed text-ink/80">
              Celebrate Indian craftsmanship while inspiring slow fashion and
              mindful living.
            </p>
          </div>
          <div>
            <p className="eyebrow">Mission</p>
            <ul className="mt-3 space-y-2.5">
              {MISSION.map((item) => (
                <li
                  key={item}
                  className="flex gap-2 text-sm text-ink/80 before:mt-2 before:h-1 before:w-1 before:shrink-0 before:rounded-full before:bg-terracotta before:content-['']"
                >
                  {item}
                </li>
              ))}
            </ul>
          </div>
        </div>
        <p className="container-site mt-12 font-serif text-2xl italic text-ink/70 md:text-3xl">
          “Behind every brand there is a hand.”
        </p>
      </section>
    </main>
  );
}
