"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import BrandLogo from "@/components/brand-logo";
import { FooterSkeleton } from "@/components/skeletons";
import { fetchBootstrap, fetchContentMap } from "@/lib/customer-api";

const FALLBACK_TAGLINE = "Clothing that feels like home";
const FALLBACK_BODY =
  "Hand printing, natural dyeing, and embroidery — made slowly, worn longer.";

const EXPLORE = [
  { href: "/shop", label: "Shop" },
  { href: "/originals", label: "Originals" },
  { href: "/handpicked", label: "Selects" },
] as const;

const HOUSE = [
  { href: "/about", label: "Craft" },
  { href: "/journal", label: "Journal" },
  { href: "/offers", label: "Offers" },
] as const;

const LEGAL = [
  { href: "/policies/returns", label: "Returns" },
  { href: "/policies/refunds", label: "Refunds" },
  { href: "/policies/shipping", label: "Shipping" },
  { href: "/policies/privacy", label: "Privacy" },
  { href: "/policies/terms", label: "Terms" },
  { href: "/policies/grievance", label: "Grievance" },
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
      className="group/link relative inline-flex text-sm text-cream/70 transition duration-300 hover:text-cream"
    >
      <span>{children}</span>
      <span
        className="absolute -bottom-0.5 left-0 h-px w-0 bg-gold/80 transition-[width] duration-300 ease-out group-hover/link:w-full"
        aria-hidden
      />
    </Link>
  );
}

export default function Footer() {
  const [supportEmail, setSupportEmail] = useState<string | null>(null);
  const [supportPhone, setSupportPhone] = useState<string | null>(null);
  const [tagline, setTagline] = useState<string | null>(null);
  const [body, setBody] = useState<string | null>(null);
  const [gstin, setGstin] = useState<string | null>(null);
  const [legalEntity, setLegalEntity] = useState<string | null>(null);
  const [grievanceName, setGrievanceName] = useState<string | null>(null);
  const [grievanceEmail, setGrievanceEmail] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    void Promise.all([fetchBootstrap(), fetchContentMap()])
      .then(([boot, content]) => {
        setSupportEmail(boot?.supportEmail?.trim() || "hello@yyekah.com");
        setSupportPhone(boot?.supportPhone?.trim() || null);
        setGstin(boot?.gstin?.trim() || null);
        setLegalEntity(boot?.legalEntityName?.trim() || null);
        setGrievanceName(boot?.grievanceOfficerName?.trim() || null);
        setGrievanceEmail(boot?.grievanceOfficerEmail?.trim() || null);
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
    <footer className="relative overflow-hidden bg-ink text-cream">
      <div className="pointer-events-none absolute inset-0" aria-hidden>
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_12%_0%,rgba(176,141,87,0.12),transparent_50%)]" />
        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-gold/40 to-transparent" />
      </div>

      <div className="container-site relative grid gap-8 py-9 md:grid-cols-2 md:gap-8 md:py-10 lg:grid-cols-12 lg:gap-8 lg:py-11">
        <div className="md:col-span-2 lg:col-span-4">
          <BrandLogo href="/" variant="footer" />
          <p className="mt-4 max-w-sm font-serif text-xl leading-snug tracking-tight text-cream md:text-[1.35rem]">
            {tagline}
          </p>
          <p className="mt-2 max-w-sm text-sm leading-relaxed text-cream/55">
            {body}
          </p>
        </div>

        <div className="lg:col-span-2">
          <h3 className="mb-3.5 text-[10px] font-medium uppercase tracking-[0.22em] text-gold">
            Explore
          </h3>
          <ul className="space-y-2.5">
            {EXPLORE.map((item) => (
              <li key={item.href}>
                <FooterLink href={item.href}>{item.label}</FooterLink>
              </li>
            ))}
          </ul>
        </div>

        <div className="lg:col-span-2">
          <h3 className="mb-3.5 text-[10px] font-medium uppercase tracking-[0.22em] text-gold">
            House
          </h3>
          <ul className="space-y-2.5">
            {HOUSE.map((item) => (
              <li key={item.href}>
                <FooterLink href={item.href}>{item.label}</FooterLink>
              </li>
            ))}
          </ul>
        </div>

        <div className="lg:col-span-2">
          <h3 className="mb-3.5 text-[10px] font-medium uppercase tracking-[0.22em] text-gold">
            Legal
          </h3>
          <ul className="space-y-2.5">
            {LEGAL.map((item) => (
              <li key={item.href}>
                <FooterLink href={item.href}>{item.label}</FooterLink>
              </li>
            ))}
          </ul>
        </div>

        <div className="md:col-span-2 lg:col-span-2">
          <h3 className="mb-3.5 text-[10px] font-medium uppercase tracking-[0.22em] text-gold">
            Atelier
          </h3>
          {supportEmail ? (
            <a
              href={`mailto:${supportEmail}`}
              className="inline-block text-sm text-cream/85 transition hover:text-gold"
            >
              {supportEmail}
            </a>
          ) : null}
          {supportPhone ? (
            <a
              href={`tel:${supportPhone.replace(/\s/g, "")}`}
              className="mt-1.5 block text-sm text-cream/70 transition hover:text-gold"
            >
              {supportPhone}
            </a>
          ) : null}
          {grievanceName || grievanceEmail ? (
            <p className="mt-3 text-[11px] leading-relaxed text-cream/45">
              Grievance: {grievanceName || "Officer"}
              {grievanceEmail ? (
                <>
                  <br />
                  <a
                    href={`mailto:${grievanceEmail}`}
                    className="text-cream/70 transition hover:text-gold"
                  >
                    {grievanceEmail}
                  </a>
                </>
              ) : null}
            </p>
          ) : null}
        </div>
      </div>

      <div className="relative border-t border-white/[0.07]">
        <div className="container-site flex flex-col gap-2 py-3.5 text-[11px] text-cream/40 sm:flex-row sm:items-center sm:justify-between">
          <p>
            © {year} {legalEntity || "YYEKAH"}
            {gstin ? ` · GSTIN ${gstin}` : ""}
          </p>
          <p className="tracking-[0.04em] text-cream/35">
            Buy less · Choose better · Wear longer
          </p>
        </div>
      </div>
    </footer>
  );
}
