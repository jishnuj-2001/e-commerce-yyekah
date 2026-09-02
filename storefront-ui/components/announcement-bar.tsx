"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Skeleton } from "@/components/skeletons";
import { useAuthStore } from "@/store/auth";
import { useMarketStore } from "@/store/market";

const API_URL =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") ||
  "http://localhost:4000/api";

const ROTATE_MS = 4000;
const BAR_H = "h-5 sm:h-6";

type BarLine = { text: string; href: string };

async function fetchStorefrontBar(params: {
  marketId?: string;
  customerEmail?: string;
  customerUserId?: string;
}): Promise<BarLine[]> {
  const qs = new URLSearchParams();
  if (params.marketId) qs.set("marketId", params.marketId);
  if (params.customerEmail) qs.set("customerEmail", params.customerEmail);
  if (params.customerUserId) qs.set("customerUserId", params.customerUserId);
  const suffix = qs.toString();
  const res = await fetch(
    `${API_URL}/storefront/announcements${suffix ? `?${suffix}` : ""}`,
    { cache: "no-store" },
  );
  if (!res.ok) return [];
  const data = (await res.json()) as { lines?: BarLine[] };
  return data.lines ?? [];
}

/**
 * Top trust strip — fixed height; rotating lines with slide+fade.
 */
export default function AnnouncementBar({
  loading: externalLoading,
}: {
  /** @deprecated bootstrap announcement is no longer used */
  announcement?: string | null;
  loading?: boolean;
}) {
  const marketId = useMarketStore((s) => s.market?.id);
  const user = useAuthStore((s) => s.user);
  const authReady = useAuthStore((s) => s.ready);

  const barParams = useMemo(
    () => ({
      marketId,
      customerEmail: user?.email ?? undefined,
      customerUserId: user?.id,
    }),
    [marketId, user?.email, user?.id],
  );

  const [lines, setLines] = useState<BarLine[]>([]);
  const [ready, setReady] = useState(false);
  const [index, setIndex] = useState(0);
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    if (!authReady) return;
    let cancelled = false;
    setReady(false);
    void fetchStorefrontBar(barParams)
      .then((rows) => {
        if (!cancelled) setLines(rows);
      })
      .catch(() => {
        if (!cancelled) setLines([]);
      })
      .finally(() => {
        if (!cancelled) setReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [authReady, barParams]);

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

  const showLoader = externalLoading || !ready || !authReady;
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
            className={`absolute inset-x-3 min-w-0 truncate text-center text-[8px] font-medium uppercase tracking-[0.12em] text-white/90 transition-all duration-[420ms] ease-[cubic-bezier(0.2,0,0,1)] sm:inset-x-6 sm:text-[9px] sm:tracking-[0.2em] ${
              visible
                ? "translate-y-0 opacity-100"
                : "translate-y-0.5 opacity-0"
            }`}
            aria-live="polite"
          >
            <Link
              href={active.href}
              className="block max-w-full truncate transition hover:text-white"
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
