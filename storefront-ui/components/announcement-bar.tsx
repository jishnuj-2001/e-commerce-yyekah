"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Skeleton } from "@/components/skeletons";
import { getFeaturedCollectionClient } from "@/lib/collections-api";
import type { PublicCollection } from "@/lib/collections-api";

const ROTATE_MS = 4000;
/** Fixed strip height — prevents layout shift while content/loader swaps. */
const BAR_H = "h-6";

function pad(n: number) {
  return String(Math.max(0, n)).padStart(2, "0");
}

function countdownParts(target: Date, now: number) {
  const ms = Math.max(0, target.getTime() - now);
  const totalSec = Math.floor(ms / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  return { days, hours, mins, secs, done: ms <= 0 };
}

function dropLine(featured: PublicCollection | null, now: number): string | null {
  if (!featured) return null;
  const code = featured.periodCode?.trim();
  const title = featured.title?.trim() || "Latest edition";
  const label = code ? `${code} · ${title}` : title;

  const futureIso = featured.publishAt
    ? (() => {
        const d = new Date(featured.publishAt as string);
        return !Number.isNaN(d.getTime()) && d.getTime() > now ? d : null;
      })()
    : null;

  if (futureIso) {
    const c = countdownParts(futureIso, now);
    if (!c.done) {
      const clock =
        c.days > 0
          ? `${c.days}d ${pad(c.hours)}:${pad(c.mins)}:${pad(c.secs)}`
          : `${pad(c.hours)}:${pad(c.mins)}:${pad(c.secs)}`;
      return `Upcoming · ${label} · ${clock}`;
    }
  }

  return `Now showing · ${label}`;
}

/**
 * Top trust strip — fixed height; rotating lines with slide+fade.
 */
export default function AnnouncementBar({
  announcement,
  loading,
}: {
  announcement: string | null;
  loading?: boolean;
}) {
  const [featured, setFeatured] = useState<PublicCollection | null>(null);
  const [dropReady, setDropReady] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [index, setIndex] = useState(0);
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    let cancelled = false;
    void getFeaturedCollectionClient()
      .then((c) => {
        if (!cancelled) setFeatured(c);
      })
      .catch(() => {
        if (!cancelled) setFeatured(null);
      })
      .finally(() => {
        if (!cancelled) setDropReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const drop = useMemo(() => dropLine(featured, now), [featured, now]);

  const lines = useMemo(() => {
    const out: { text: string; href: string }[] = [];
    if (announcement?.trim()) {
      out.push({ text: announcement.trim(), href: "/shop" });
    }
    if (drop) {
      const href = featured?.periodCode
        ? `/shop?collection=${encodeURIComponent(featured.periodCode)}`
        : featured?.slug
          ? `/collections/${featured.slug}`
          : "/collections";
      out.push({ text: drop, href });
    }
    return out;
  }, [announcement, drop, featured]);

  useEffect(() => {
    if (!drop?.includes("Upcoming")) return;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [drop]);

  useEffect(() => {
    if (lines.length <= 1) {
      setIndex(0);
      setVisible(true);
      return;
    }
    const t = window.setInterval(() => {
      setVisible(false);
      window.setTimeout(() => {
        setIndex((i) => (i + 1) % lines.length);
        setVisible(true);
      }, 380);
    }, ROTATE_MS);
    return () => window.clearInterval(t);
  }, [lines.length]);

  const showLoader = loading || !dropReady;
  const active = lines.length
    ? lines[Math.min(index, lines.length - 1)]
    : null;

  return (
    <div
      className={`site-chrome-bar bg-ink text-white ${BAR_H}`}
      data-announcement-bar
    >
      <div className="relative flex h-full items-center justify-center overflow-hidden px-4 sm:px-6">
        {showLoader ? (
          <Skeleton tone="dark" className="h-2 w-40 max-w-[60%] shrink-0" />
        ) : active ? (
          <p
            className={`absolute inset-x-4 truncate text-center text-[9px] font-medium uppercase tracking-[0.2em] text-white/90 transition-all duration-[420ms] ease-[cubic-bezier(0.2,0,0,1)] sm:inset-x-6 ${
              visible
                ? "translate-y-0 opacity-100"
                : "translate-y-0.5 opacity-0"
            }`}
            aria-live="polite"
          >
            <Link
              href={active.href}
              className="transition hover:text-white"
            >
              {active.text}
            </Link>
          </p>
        ) : (
          <span className="sr-only">YYEKAH</span>
        )}
      </div>
    </div>
  );
}
