"use client";

import Image from "next/image";
import Link from "next/link";

export type LogoTone = "white" | "ink" | "cream" | "madder" | "brass" | "taupe";

type BrandLogoProps = {
  href?: string | null;
  variant?: "nav" | "sidebar" | "splash" | "footer" | "modal" | "mark";
  tone?: LogoTone;
  className?: string;
  /** @deprecated Prefer variant="sidebar" tone="white" */
  onDark?: boolean;
  /** @deprecated Prefer variant="mark" */
  compact?: boolean;
};

const LOGO_SRC: Record<LogoTone, string> = {
  white: "/brand/logo-white-clear.png",
  ink: "/brand/logo-ink.png",
  cream: "/brand/logo-cream.png",
  madder: "/brand/logo-madder.png",
  brass: "/brand/logo-brass.png",
  taupe: "/brand/logo-taupe.png",
};

/** Favicon assets live under /brand/favicon* — not used in sidebar UI */
const WORDMARK_CLEAR = "/brand/logo-white-clear.png?v=5";

const SIZES = {
  nav: {
    width: 148,
    height: 72,
    className: "h-8 w-auto",
    tone: "white" as LogoTone,
  },
  sidebar: {
    width: 160,
    height: 48,
    className: "h-9 w-auto",
    tone: "ink" as LogoTone,
  },
  splash: {
    width: 280,
    height: 136,
    className: "h-14 w-auto md:h-16",
    tone: "white" as LogoTone,
  },
  footer: {
    width: 148,
    height: 72,
    className: "h-8 w-auto",
    tone: "white" as LogoTone,
  },
  modal: {
    width: 160,
    height: 48,
    className: "h-9 w-auto",
    tone: "ink" as LogoTone,
  },
  mark: {
    width: 40,
    height: 40,
    className: "h-8 w-8",
    tone: "ink" as LogoTone,
  },
} as const;

export function BrandLogo({
  href = "/",
  variant = "nav",
  tone,
  className = "",
  onDark,
  compact,
}: BrandLogoProps) {
  let resolved: keyof typeof SIZES = variant;
  if (compact) resolved = "mark";
  else if (onDark) resolved = "sidebar";

  const cfg = SIZES[resolved];
  const resolvedTone = tone ?? cfg.tone;

  // Expanded sidebar + login: wordmark + "Console" label
  const stackedWordmark = resolved === "sidebar" || resolved === "modal";
  const invertToInk =
    stackedWordmark || resolvedTone === "ink" || resolved === "mark";
  const src = invertToInk ? WORDMARK_CLEAR : LOGO_SRC[resolvedTone];

  const image = (
    <Image
      src={src}
      alt={stackedWordmark ? "" : "YYEKAH"}
      width={resolved === "mark" ? 36 : cfg.width}
      height={resolved === "mark" ? 18 : cfg.height}
      priority={
        resolved === "nav" || resolved === "sidebar" || resolved === "splash"
      }
      unoptimized
      className={`${
        resolved === "mark" ? "h-4 w-8" : cfg.className
      } object-contain object-left ${invertToInk ? "logo-ink" : ""} ${
        stackedWordmark ? "" : className
      }`}
    />
  );

  const mark = stackedWordmark ? (
    <span
      className={`inline-flex flex-col items-start gap-0.5 ${className}`}
    >
      {image}
      <span className="pl-0.5 text-[10px] font-semibold uppercase tracking-[0.22em] text-[color:var(--sidebar-text)]">
        Console
      </span>
    </span>
  ) : (
    image
  );

  if (href === null) {
    return stackedWordmark ? (
      <span className="inline-flex" aria-label="YYEKAH Console">
        {mark}
      </span>
    ) : (
      mark
    );
  }

  return (
    <Link
      href={href}
      className="inline-flex items-center"
      aria-label="YYEKAH console home"
    >
      {mark}
    </Link>
  );
}

export default BrandLogo;
