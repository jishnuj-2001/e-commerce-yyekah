"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { IMAGES } from "@/lib/mock-data";
import { fetchContentMap } from "@/lib/customer-api";
import { JournalPageSkeleton } from "@/components/skeletons";

/** Brochure lifestyle + buyer-value themes only — no invented topics. */
const DEFAULT_STORIES = [
  {
    title: "Slow mornings",
    line: "A quieter start — cloth that feels like home.",
    img: IMAGES.calmNature,
  },
  {
    title: "Comfortable clothing",
    line: "Timeless pieces for everyday life, not loud trends.",
    img: IMAGES.linenLine,
  },
  {
    title: "Quality over quantity",
    line: "Fewer, higher-quality garments with lasting value.",
    img: IMAGES.softPortrait,
  },
  {
    title: "Local craftsmanship",
    line: "Handmade in India — stories behind every garment.",
    img: IMAGES.embroidery,
  },
  {
    title: "Mindful consumption",
    line: "Buy less. Choose better. Wear longer.",
    img: IMAGES.loom,
  },
  {
    title: "Nature",
    line: "Earth-inspired colour and natural light.",
    img: IMAGES.dyeing,
  },
  {
    title: "Heritage architecture",
    line: "Rooted in culture; modern in perspective.",
    img: IMAGES.palaceArch,
  },
  {
    title: "Cultural appreciation",
    line: "Authenticity, craftsmanship, and conscious design.",
    img: IMAGES.blockPrint,
  },
] as const;

const DEFAULT_VALUES = [
  "Sustainability",
  "Craftsmanship",
  "Conscious consumption",
  "Authenticity",
  "Quality over quantity",
  "Cultural appreciation",
  "Ethical production",
  "Handmade",
  "Slow living",
  "Timeless style",
] as const;

const DEFAULT_INTRO =
  "They value the story behind a garment as much as its appearance. A slower, more intentional way of living — simplicity without compromising culture and craftsmanship.";

type Story = { title: string; line: string; img: string };

function parseStories(raw?: string): Story[] | null {
  if (!raw?.trim()) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed) || !parsed.length) return null;
    const out: Story[] = [];
    for (const row of parsed) {
      if (!row || typeof row !== "object") continue;
      const r = row as Record<string, unknown>;
      if (
        typeof r.title === "string" &&
        typeof r.line === "string" &&
        typeof r.img === "string"
      ) {
        out.push({ title: r.title, line: r.line, img: r.img });
      }
    }
    return out.length ? out : null;
  } catch {
    return null;
  }
}

function parseValues(raw?: string): string[] | null {
  if (!raw?.trim()) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return null;
    const out = parsed.filter(
      (v): v is string => typeof v === "string" && Boolean(v.trim()),
    );
    return out.length ? out : null;
  } catch {
    return null;
  }
}

export default function JournalPage() {
  const [intro, setIntro] = useState(DEFAULT_INTRO);
  const [stories, setStories] = useState<Story[]>([...DEFAULT_STORIES]);
  const [values, setValues] = useState<string[]>([...DEFAULT_VALUES]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    void fetchContentMap()
      .then((map) => {
        if (map.journal_intro?.trim()) setIntro(map.journal_intro.trim());
        const s = parseStories(map.journal_stories);
        if (s) setStories(s);
        const v = parseValues(map.journal_values);
        if (v) setValues(v);
      })
      .finally(() => setReady(true));
  }, []);

  if (!ready) return <JournalPageSkeleton />;

  return (
    <main className="page-enter">
      <section className="container-site border-b border-line py-14 md:py-20">
        <p className="eyebrow">Journal</p>
        <h1 className="mt-2 font-serif text-4xl text-ink md:text-5xl">
          The story behind a garment
        </h1>
        <p className="mt-4 max-w-2xl text-sm leading-relaxed text-ink/70 md:text-base">
          {intro}
        </p>
      </section>

      <section className="container-site py-12 md:py-16">
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          {stories.map((s) => (
            <article key={s.title}>
              <div className="relative mb-4 aspect-[3/4] overflow-hidden bg-cream-muted">
                <Image
                  src={s.img}
                  alt=""
                  fill
                  className="object-cover"
                  sizes="(max-width: 768px) 50vw, 25vw"
                />
              </div>
              <h2 className="font-serif text-xl text-ink">{s.title}</h2>
              <p className="mt-1.5 text-sm text-muted">{s.line}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="surface-soft py-14">
        <div className="container-site">
          <p className="eyebrow">Values we share</p>
          <ul className="mt-6 flex flex-wrap gap-2">
            {values.map((v) => (
              <li
                key={v}
                className="border border-line bg-white px-3 py-1.5 text-[11px] uppercase tracking-[0.12em] text-ink/80"
              >
                {v}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="container-site flex flex-wrap gap-4 py-14">
        <Link href="/originals" className="btn-primary">
          Shop Originals
        </Link>
        <Link href="/handpicked" className="btn-outline">
          Shop Selects
        </Link>
      </section>
    </main>
  );
}
