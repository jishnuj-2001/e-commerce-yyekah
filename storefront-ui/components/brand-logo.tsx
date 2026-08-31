"use client";

import Image from "next/image";
import Link from "next/link";

export type LogoTone = "white" | "ink" | "cream" | "madder" | "brass" | "taupe";

type BrandLogoProps = {
  href?: string | null;
  variant?: "nav" | "splash" | "footer" | "modal";
  /** Explicit color mark; defaults by variant (nav/modal → ink, footer/splash → white) */
  tone?: LogoTone;
  className?: string;
};

const LOGO_SRC: Record<LogoTone, string> = {
  white: "/brand/logo-white.png",
  ink: "/brand/logo-ink.png",
  cream: "/brand/logo-cream.png",
  madder: "/brand/logo-madder.png",
  brass: "/brand/logo-brass.png",
  taupe: "/brand/logo-taupe.png",
};

const SIZES = {
  nav: {
    width: 148,
    height: 72,
    className: "h-8 w-auto md:h-9",
    tone: "ink" as LogoTone,
  },
  splash: {
    width: 280,
    height: 136,
    className: "h-16 w-auto md:h-20",
    tone: "white" as LogoTone,
  },
  footer: {
    width: 148,
    height: 72,
    className: "h-9 w-auto",
    tone: "white" as LogoTone,
  },
  modal: {
    width: 148,
    height: 72,
    className: "h-9 w-auto",
    tone: "ink" as LogoTone,
  },
} as const;

export default function BrandLogo({
  href = "/",
  variant = "nav",
  tone,
  className = "",
}: BrandLogoProps) {
  const cfg = SIZES[variant];
  const src = LOGO_SRC[tone ?? cfg.tone];
  const mark = (
    <Image
      src={src}
      alt="yyekah"
      width={cfg.width}
      height={cfg.height}
      priority={variant === "nav" || variant === "splash"}
      unoptimized
      className={`${cfg.className} object-contain object-left ${className}`}
    />
  );

  if (href === null) return mark;
  return (
    <Link
      href={href}
      className="inline-flex items-center"
      aria-label="yyekah home"
      data-route-progress-bar-only
    >
      {mark}
    </Link>
  );
}
