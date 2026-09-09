"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { fetchBootstrap, fetchContentMap } from "@/lib/customer-api";
import { AboutPageSkeleton } from "@/components/skeletons";
import { FadeImage } from "@/components/fade-image";
import SectionReveal from "@/components/section-reveal";

const FALLBACK =
  "YYEKAH releases limited seasonal editions — handloom and natural dye, made slowly. When a piece sells through, it is gone.";

/** Local editorial stills only — avoid broken remote seed URLs on this page. */
const SECTIONS = [
  {
    title: "Soil & seed",
    body: "We start with fibre that can return to the earth. Regenerative choices over endless restock — cotton, linen, and plant dyes chosen for breath and longevity.",
    image: "/editorial/values-cotton.png",
  },
  {
    title: "Dyeing",
    body: "Indigo and mineral baths set by hand. Colour that ages with you, not plastics that wash out in a season.",
    image: "/editorial/craft-dyeing.png",
  },
  {
    title: "Handloom",
    body: "Cloth woven once per edition with weaving communities. No mill overruns. Each yard is counted into a limited cut.",
    image: "/editorial/hero-lookbook.png",
  },
  {
    title: "Community",
    body: "Fair-paced work, living wages where we can influence them, and pieces made with people who know the loom — not anonymous factory lines.",
    image: "/editorial/values-cotton.png",
  },
  {
    title: "Wear longer",
    body: "When a size sells through, it stays gone. We would rather you repair and restyle than chase the next drop of the same SKU.",
    image: "/editorial/craft-dyeing.png",
  },
] as const;

export default function AboutPage() {
  const [body, setBody] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    void Promise.all([fetchBootstrap(), fetchContentMap()])
      .then(([boot, content]) => {
        const fromSettings = boot?.aboutBody?.trim();
        const fromContent = content.about_body?.trim();
        setBody(fromSettings || fromContent || FALLBACK);
      })
      .catch(() => setBody(FALLBACK))
      .finally(() => setReady(true));
  }, []);

  if (!ready) return <AboutPageSkeleton />;

  return (
    <main className="bg-paper pb-24">
      <section className="relative h-[70vh] min-h-[420px] w-full">
        <FadeImage
          src="/editorial/hero-lookbook.png"
          alt=""
          fill
          priority
          className="object-cover object-[68%_center]"
          sizes="100vw"
        />
        <div className="absolute inset-0 bg-ink/25" />
        <div className="absolute inset-0 flex flex-col items-center justify-end px-6 pb-14 text-center">
          <div className="hero-copy-in">
            <h1 className="font-serif text-5xl font-normal tracking-tight text-white md:text-7xl">
              Our Values
            </h1>
            <p className="mt-4 max-w-md text-sm text-white/75">
              Traceable fashion — soil to stitch
            </p>
          </div>
        </div>
      </section>

      <SectionReveal as="section" className="mx-auto max-w-xl px-6 py-16 md:py-24">
        <p className="font-serif text-xl leading-[1.55] tracking-tight text-ink md:text-2xl">
          {body}
        </p>
      </SectionReveal>

      {SECTIONS.map((s, i) => (
        <SectionReveal
          as="section"
          key={s.title}
          delay={40}
          className={i % 2 === 0 ? "bg-paper" : "bg-[#fafafa]"}
        >
          <div className="relative aspect-[4/5] w-full overflow-hidden md:aspect-[21/9]">
            <FadeImage
              src={s.image}
              alt=""
              fill
              className="object-cover"
              sizes="100vw"
            />
            <div className="absolute inset-0 flex items-center justify-center bg-ink/15">
              <span className="text-[12px] font-medium uppercase tracking-[0.4em] text-white md:text-sm">
                {s.title}
              </span>
            </div>
          </div>
          <div className="mx-auto max-w-xl px-6 py-12 md:py-16">
            <h2 className="font-serif text-3xl tracking-tight text-ink">
              {s.title}
            </h2>
            <p className="mt-5 font-serif text-base leading-[1.7] text-ink/70 md:text-lg">
              {s.body}
            </p>
          </div>
        </SectionReveal>
      ))}

      <SectionReveal
        as="section"
        className="border-t border-ink/10 px-6 py-20 text-center"
      >
        <p className="font-serif text-2xl text-ink md:text-3xl">
          See what we are making now
        </p>
        <div className="mt-10 flex flex-wrap justify-center gap-8">
          <Link href="/shop" className="cta-link">
            Shop
          </Link>
          <Link href="/collections" className="cta-link-muted">
            Collections
          </Link>
        </div>
      </SectionReveal>
    </main>
  );
}
