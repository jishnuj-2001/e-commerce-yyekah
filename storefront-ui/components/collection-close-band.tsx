"use client";

import Link from "next/link";
import SectionReveal from "@/components/section-reveal";
import type { CollectionSection } from "@/lib/collections-api";

export function CollectionCloseBand({
  section,
  href,
}: {
  section: CollectionSection;
  href: string;
}) {
  const title = String(section.title || "").trim();
  const body = String(section.body || "").trim();
  const cta = String(section.ctaLabel || "").trim() || "Shop the collection";
  const dest = String(section.ctaHref || "").trim() || href;
  if (!title && !body) return null;

  return (
    <SectionReveal
      as="section"
      variant="fade-up"
      className="magazine-section border-t border-ink/10 px-4 py-20 text-center sm:px-6 md:py-28"
    >
      {title ? (
        <blockquote className="mx-auto max-w-2xl font-serif text-[clamp(1.75rem,4.5vw,3rem)] font-normal leading-[1.15] tracking-tight text-ink">
          {title}
        </blockquote>
      ) : null}
      {body ? (
        <p className="mx-auto mt-6 max-w-md text-sm leading-relaxed text-ink/50">
          {body}
        </p>
      ) : null}
      <Link href={dest} className="cta-link mt-10 inline-block">
        {cta}
      </Link>
    </SectionReveal>
  );
}
