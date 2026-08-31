"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import BrandLogo from "@/components/brand-logo";
import { FooterSkeleton } from "@/components/skeletons";
import SectionReveal from "@/components/section-reveal";
import { fetchBootstrap, fetchContentMap } from "@/lib/customer-api";

const FALLBACK_TAGLINE = "Made once. Worn often.";
const FALLBACK_BODY =
  "Handloom, plant dyes, and measured embroidery — limited editions, never restocked.";

const EXPLORE = [
  { href: "/", label: "Latest" },
  { href: "/collections", label: "Collections" },
  { href: "/shop", label: "Shop" },
  { href: "/about", label: "About" },
] as const;

const LEGAL = [
  { href: "/policies/shipping", label: "Shipping" },
  { href: "/policies/returns", label: "Returns" },
  { href: "/policies/refunds", label: "Refunds" },
  { href: "/policies/privacy", label: "Privacy" },
  { href: "/policies/terms", label: "Terms" },
] as const;

function FooterLink({
  href,
  children,
}: {
  href: string;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      className="nav-link text-sm text-white/55 hover:text-white"
    >
      {children}
    </Link>
  );
}

export default function Footer() {
  const [supportEmail, setSupportEmail] = useState<string | null>(null);
  const [supportPhone, setSupportPhone] = useState<string | null>(null);
  const [tagline, setTagline] = useState<string | null>(null);
  const [body, setBody] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    void Promise.all([fetchBootstrap(), fetchContentMap()])
      .then(([boot, content]) => {
        setSupportEmail(boot?.supportEmail?.trim() || "hello@yyekah.com");
        setSupportPhone(boot?.supportPhone?.trim() || null);
        setTagline(content.home_hero_title?.trim() || FALLBACK_TAGLINE);
        setBody(content.home_hero_body?.trim() || FALLBACK_BODY);
      })
      .catch(() => {
        setSupportEmail("hello@yyekah.com");
        setTagline(FALLBACK_TAGLINE);
        setBody(FALLBACK_BODY);
      })
      .finally(() => setReady(true));
  }, []);

  const year = new Date().getFullYear();

  if (!ready) return <FooterSkeleton />;

  return (
    <SectionReveal as="footer" className="bg-ink text-white">
      <div className="container-site grid gap-12 border-t border-white/10 py-14 md:grid-cols-12 md:gap-10 md:py-16">
        <div className="md:col-span-5">
          <BrandLogo href="/" variant="footer" tone="white" />
          <p className="mt-6 max-w-sm font-serif text-xl leading-snug tracking-tight text-white">
            {tagline}
          </p>
          <p className="mt-3 max-w-sm text-sm leading-relaxed text-white/55">
            {body}
          </p>
        </div>

        <div className="md:col-span-2">
          <p className="text-[10px] uppercase tracking-[0.2em] text-white/40">
            Explore
          </p>
          <ul className="mt-4 space-y-3">
            {EXPLORE.map((l) => (
              <li key={l.href}>
                <FooterLink href={l.href}>{l.label}</FooterLink>
              </li>
            ))}
          </ul>
        </div>

        <div className="md:col-span-2">
          <p className="text-[10px] uppercase tracking-[0.2em] text-white/40">
            Help
          </p>
          <ul className="mt-4 space-y-3">
            {LEGAL.map((l) => (
              <li key={l.href}>
                <FooterLink href={l.href}>{l.label}</FooterLink>
              </li>
            ))}
          </ul>
        </div>

        <div className="md:col-span-3">
          <p className="text-[10px] uppercase tracking-[0.2em] text-white/40">
            Contact
          </p>
          <ul className="mt-4 space-y-3 text-sm text-white/55">
            {supportEmail ? (
              <li>
                <a
                  href={`mailto:${supportEmail}`}
                  className="nav-link transition hover:text-white"
                >
                  {supportEmail}
                </a>
              </li>
            ) : null}
            {supportPhone ? <li>{supportPhone}</li> : null}
          </ul>
        </div>
      </div>

      <div className="container-site border-t border-white/10 py-6 text-xs text-white/35">
        © {year} YYEKAH
      </div>
    </SectionReveal>
  );
}
