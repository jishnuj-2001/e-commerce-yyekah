"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { BusyContent } from "@/components/loader";

type Props = {
  href?: string;
  onClick?: () => void;
  children: ReactNode;
  className?: string;
  /** light = on photo; dark = on paper */
  tone?: "light" | "dark";
};

/**
 * Banner CTA — glass by default; solid white (light) / solid ink (dark) on hover/focus.
 * Shows Android circular progress on the button while navigating / handling click.
 */
export default function GlassTextCta({
  href,
  onClick,
  children,
  className = "",
  tone = "light",
}: Props) {
  const pathname = usePathname();
  const [busy, setBusy] = useState(false);
  const busySpinnerTone = tone === "light" ? "dark" : "light";
  const idleSpinnerTone = tone === "light" ? "light" : "dark";

  useEffect(() => {
    setBusy(false);
  }, [pathname]);

  const base =
    tone === "light"
      ? "border-white/45 bg-white/20 text-white backdrop-blur-md hover:border-white hover:bg-white hover:text-ink hover:backdrop-blur-none focus-visible:border-white focus-visible:bg-white focus-visible:text-ink focus-visible:backdrop-blur-none data-[busy=true]:border-white data-[busy=true]:bg-white data-[busy=true]:text-ink data-[busy=true]:backdrop-blur-none"
      : "border-ink/20 bg-ink/[0.06] text-ink backdrop-blur-sm hover:border-ink hover:bg-ink hover:text-white hover:backdrop-blur-none focus-visible:border-ink focus-visible:bg-ink focus-visible:text-white focus-visible:backdrop-blur-none data-[busy=true]:border-ink data-[busy=true]:bg-ink data-[busy=true]:text-white data-[busy=true]:backdrop-blur-none";

  const cls = `glass-text-cta inline-flex min-h-[2.75rem] min-w-[10rem] items-center justify-center border px-5 py-2.5 text-[11px] font-medium uppercase tracking-[0.28em] transition-all duration-500 ease-[cubic-bezier(0.2,0,0,1)] ${base} ${className}`;

  if (href) {
    return (
      <Link
        href={href}
        className={cls}
        data-busy={busy ? "true" : undefined}
        aria-busy={busy || undefined}
        onClick={() => setBusy(true)}
      >
        <BusyContent busy={busy} tone={busy ? busySpinnerTone : idleSpinnerTone}>
          {children}
        </BusyContent>
      </Link>
    );
  }

  return (
    <button
      type="button"
      disabled={busy}
      data-busy={busy ? "true" : undefined}
      className={cls}
      onClick={() => {
        setBusy(true);
        onClick?.();
      }}
    >
      <BusyContent busy={busy} tone={busy ? busySpinnerTone : idleSpinnerTone}>
        {children}
      </BusyContent>
    </button>
  );
}
