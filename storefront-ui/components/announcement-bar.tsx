"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import { Skeleton } from "@/components/skeletons";
import {
  fetchOffers,
  fetchSales,
  type PublicOffer,
} from "@/lib/customer-api";

type SaleOffer = {
  id: string;
  name: string;
  label: string;
  percentOff: number;
};

function offerLine(o: PublicOffer): string {
  if (o.autoApply) {
    return o.label || "Auto offer on qualifying bags";
  }
  const code = o.code?.trim();
  if (code && o.label) return `${code} · ${o.label}`;
  if (code) return `Use code ${code}`;
  return o.label;
}

function saleLine(s: SaleOffer): string {
  const label = s.label?.trim() || s.name;
  if (label.toLowerCase().includes("%")) return label;
  return `${label} · ${s.percentOff}% off`;
}

/**
 * Top trust/promo strip. Marquee only when the combined line overflows
 * the viewport — never duplicates text on large screens.
 */
export default function AnnouncementBar({
  announcement,
  loading,
}: {
  announcement: string | null;
  loading?: boolean;
}) {
  const [offers, setOffers] = useState<PublicOffer[]>([]);
  const [sales, setSales] = useState<SaleOffer[]>([]);
  const [promoReady, setPromoReady] = useState(false);
  const [overflows, setOverflows] = useState(false);

  const viewportRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([fetchOffers(), fetchSales()])
      .then(([o, s]) => {
        if (cancelled) return;
        setOffers(Array.isArray(o) ? o.slice(0, 4) : []);
        setSales(Array.isArray(s) ? (s as SaleOffer[]).slice(0, 3) : []);
      })
      .catch(() => {
        if (!cancelled) {
          setOffers([]);
          setSales([]);
        }
      })
      .finally(() => {
        if (!cancelled) setPromoReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const text = useMemo(() => {
    const parts: string[] = [];
    if (announcement?.trim()) parts.push(announcement.trim());
    for (const s of sales) {
      const line = saleLine(s).trim();
      if (line) parts.push(line);
    }
    for (const o of offers) {
      const line = offerLine(o).trim();
      if (line) parts.push(line);
    }
    return parts.join("  ·  ");
  }, [announcement, offers, sales]);

  const measure = useCallback(() => {
    const vp = viewportRef.current;
    const measureEl = measureRef.current;
    if (!vp || !measureEl) {
      setOverflows(false);
      return;
    }
    // Compare natural text width to available viewport
    setOverflows(measureEl.scrollWidth > vp.clientWidth + 2);
  }, []);

  useLayoutEffect(() => {
    measure();
  }, [text, measure, loading, promoReady]);

  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp || typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", measure);
      return () => window.removeEventListener("resize", measure);
    }
    const ro = new ResizeObserver(() => measure());
    ro.observe(vp);
    return () => ro.disconnect();
  }, [measure]);

  if (loading || !promoReady) {
    return (
      <div className="bg-ink px-4 py-1.5 sm:px-6" aria-hidden>
        <Skeleton tone="dark" className="mx-auto h-3 w-52 max-w-full" />
      </div>
    );
  }

  if (!text) return null;

  return (
    <div className="bg-ink text-cream">
      <div
        ref={viewportRef}
        className={`relative overflow-hidden py-1.5 ${
          overflows ? "" : "px-4 sm:px-6"
        }`}
      >
        {/* Hidden measurer — single copy, natural width */}
        <span
          ref={measureRef}
          className="pointer-events-none invisible absolute left-0 top-0 whitespace-nowrap text-[10px] font-medium uppercase tracking-[0.18em]"
          aria-hidden
        >
          {text}
        </span>

        {overflows ? (
          <div className="announce-marquee" aria-label={text}>
            <p className="announce-marquee__track text-[10px] font-medium uppercase tracking-[0.18em] text-cream/90">
              {text}
            </p>
          </div>
        ) : (
          <p className="truncate text-center text-[10px] font-medium uppercase tracking-[0.18em] text-cream/90">
            <Link
              href="/offers"
              className="transition hover:text-gold"
            >
              {text}
            </Link>
          </p>
        )}
      </div>
    </div>
  );
}
