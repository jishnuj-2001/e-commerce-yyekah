"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { NAV_LOGO_EVENT, ROUTE_COMMITTED_EVENT, type NavLogoPhase } from "@/components/loader";
import { msUntilLogoInkSharp } from "@/lib/logo-ink-motion";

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

function NavInkMark({
  src,
  width,
  height,
  imgClassName,
}: {
  src: string;
  width: number;
  height: number;
  imgClassName: string;
}) {
  const wrapRef = useRef<HTMLImageElement>(null);
  const finishTimer = useRef(0);
  const playingRef = useRef(false);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) return;

    function setLoop(next: boolean) {
      playingRef.current = next;
      setPlaying(next);
    }

    function stop() {
      window.clearTimeout(finishTimer.current);
      setLoop(false);
    }

    function finishToSharp() {
      if (!playingRef.current) return;
      window.clearTimeout(finishTimer.current);
      const el = wrapRef.current;
      if (!el) {
        stop();
        return;
      }
      finishTimer.current = window.setTimeout(stop, msUntilLogoInkSharp(el));
    }

    function onNavLogo(e: Event) {
      const phase = (e as CustomEvent<{ phase?: NavLogoPhase }>).detail?.phase;
      if (phase === "start") {
        window.clearTimeout(finishTimer.current);
        setLoop(true);
        return;
      }
      if (phase === "abort") {
        stop();
        return;
      }
      if (phase === "finish") finishToSharp();
    }

    function onCommitted() {
      finishToSharp();
    }

    function onBack() {
      stop();
    }

    window.addEventListener(NAV_LOGO_EVENT, onNavLogo);
    window.addEventListener(ROUTE_COMMITTED_EVENT, onCommitted);
    window.addEventListener("popstate", onBack);
    window.addEventListener("pageshow", onBack);
    return () => {
      window.removeEventListener(NAV_LOGO_EVENT, onNavLogo);
      window.removeEventListener(ROUTE_COMMITTED_EVENT, onCommitted);
      window.removeEventListener("popstate", onBack);
      window.removeEventListener("pageshow", onBack);
      window.clearTimeout(finishTimer.current);
    };
  }, []);

  return (
    <Image
      ref={wrapRef}
      src={src}
      alt="yyekah"
      width={width}
      height={height}
      priority
      unoptimized
      className={`${imgClassName} ${playing ? "nav-logo-ink-loop" : ""}`.trim()}
    />
  );
}

export default function BrandLogo({
  href = "/",
  variant = "nav",
  tone,
  className = "",
}: BrandLogoProps) {
  const cfg = SIZES[variant];
  const src = LOGO_SRC[tone ?? cfg.tone];
  const imgClassName = `${cfg.className} object-contain object-left ${className}`;
  const mark =
    variant === "nav" ? (
      <NavInkMark
        src={src}
        width={cfg.width}
        height={cfg.height}
        imgClassName={imgClassName}
      />
    ) : (
      <Image
        src={src}
        alt="yyekah"
        width={cfg.width}
        height={cfg.height}
        priority={variant === "splash"}
        unoptimized
        className={imgClassName}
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
