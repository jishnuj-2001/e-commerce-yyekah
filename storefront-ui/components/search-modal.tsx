"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import Modal from "@/components/modal";
import { BusyContent } from "@/components/loader";
import { Skeleton } from "@/components/skeletons";
import { useAction } from "@/lib/use-action";
import { getCatalogPage } from "@/lib/catalog";
import { useFormatPrice } from "@/lib/use-format-price";
import { useMarketStore } from "@/store/market";
import { getCatalogMarketHandle, isMarketsEnabled } from "@/lib/markets";
import { useUiStore } from "@/store/ui";
import type { Product } from "@/types";
import { IconSearch } from "@/components/icons";

const SEARCH_TERMS = [
  "kurtas",
  "linen",
  "indigo",
  "embroidery",
  "handloom",
] as const;

function RotatingSearchPlaceholder({
  active,
  className = "",
}: {
  active: boolean;
  className?: string;
}) {
  const [index, setIndex] = useState(0);
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    if (!active) return;
    const t = window.setInterval(() => {
      setVisible(false);
      window.setTimeout(() => {
        setIndex((i) => (i + 1) % SEARCH_TERMS.length);
        setVisible(true);
      }, 360);
    }, 3200);
    return () => window.clearInterval(t);
  }, [active]);

  if (!active) return null;

  return (
    <span
      aria-hidden
      className={`pointer-events-none absolute top-1/2 -translate-y-1/2 truncate text-sm text-ink/35 ${className}`}
    >
      Search{" "}
      <span
        className={`inline-block transition-all duration-[420ms] ease-[cubic-bezier(0.2,0,0,1)] ${
          visible
            ? "translate-y-0 opacity-100"
            : "translate-y-1 opacity-0"
        }`}
      >
        &ldquo;{SEARCH_TERMS[index]}&rdquo;
      </span>
    </span>
  );
}

function SearchResultSkeleton() {
  return (
    <ul className="divide-y divide-line" aria-hidden>
      {Array.from({ length: 4 }).map((_, i) => (
        <li key={i} className="flex items-center gap-3 px-5 py-4">
          <Skeleton tone="surface" className="h-16 w-12 shrink-0 rounded-none" />
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton tone="surface" className="h-3.5 w-[85%] rounded-none" />
            <Skeleton tone="surface" className="h-2.5 w-16 rounded-none" />
          </div>
        </li>
      ))}
    </ul>
  );
}

export default function SearchModal() {
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { searchOpen, closeSearch } = useUiStore();
  const marketReady = useMarketStore((s) => !s.enabled || s.ready);
  const marketHandle = useMarketStore((s) => s.market?.handle ?? "");
  const formatPrice = useFormatPrice();
  const inputRef = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState("");
  const [suggestions, setSuggestions] = useState<Product[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const searchAction = useAction(300);

  useEffect(() => {
    if (pathname === "/shop") setQ(searchParams.get("q") || "");
  }, [pathname, searchParams]);

  useEffect(() => {
    if (!searchOpen) return;
    const t = window.setTimeout(() => inputRef.current?.focus(), 120);
    return () => window.clearTimeout(t);
  }, [searchOpen]);

  useEffect(() => {
    setSuggestions([]);
    setSearchLoading(false);
  }, [marketHandle]);

  useEffect(() => {
    const needle = q.trim();
    if (!needle || needle.length < 2) {
      setSuggestions([]);
      setSearchLoading(false);
      return;
    }
    if (isMarketsEnabled() && !marketReady) {
      setSuggestions([]);
      setSearchLoading(true);
      return;
    }
    let cancelled = false;
    setSearchLoading(true);
    setSuggestions([]);
    const market = marketHandle || getCatalogMarketHandle();
    const t = window.setTimeout(() => {
      void getCatalogPage({
        q: needle,
        pageSize: 12,
        sort: "featured",
        market,
      })
        .then((page) => {
          if (!cancelled) setSuggestions(page.items);
        })
        .finally(() => {
          if (!cancelled) setSearchLoading(false);
        });
    }, 220);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [q, marketReady, marketHandle]);

  function runSearch(term = q) {
    const value = term.trim();
    closeSearch();
    if (!value) {
      router.push("/shop");
      return;
    }
    searchAction.run(async () => {
      router.push(`/shop?q=${encodeURIComponent(value)}`);
    });
  }

  function goToProduct(productId: string) {
    closeSearch();
    setQ("");
    setSuggestions([]);
    router.push(`/product/${productId}`);
  }

  function clearQuery() {
    setQ("");
    setSuggestions([]);
    if (pathname === "/shop") {
      const next = new URLSearchParams(searchParams.toString());
      next.delete("q");
      const qs = next.toString();
      router.push(qs ? `/shop?${qs}` : "/shop");
    }
    inputRef.current?.focus();
  }

  const needle = q.trim();

  return (
    <Modal
      open={searchOpen}
      onClose={closeSearch}
      variant="drawer"
      panelClassName="bg-white max-sm:h-[min(88dvh,100%)]"
      labelledBy="search-drawer-title"
    >
      <div className="flex h-full min-h-0 flex-col">
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-ink/10 px-5 py-5">
          <div className="min-w-0 flex-1">
            <h2
              id="search-drawer-title"
              className="font-serif text-2xl tracking-tight text-ink"
            >
              Search
            </h2>
            <p className="mt-1 text-[11px] uppercase tracking-[0.16em] text-ink/40">
              Pieces, collections, crafts
            </p>
          </div>
          <button
            type="button"
            onClick={closeSearch}
            className="shrink-0 text-ink/40 transition hover:text-ink"
            aria-label="Close search"
          >
            ✕
          </button>
        </div>

        <div className="shrink-0 border-b border-ink/10 px-5 py-4">
          <form
            className="relative"
            onSubmit={(e) => {
              e.preventDefault();
              runSearch();
            }}
          >
            <label className="sr-only" htmlFor="search-modal-input">
              Search
            </label>
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink/40">
              <BusyContent
                busy={searchLoading || searchAction.pending}
                tone="dark"
                spinnerClassName="h-4 w-4"
              >
                <IconSearch className="!h-4 !w-4" />
              </BusyContent>
            </span>
            <input
              ref={inputRef}
              id="search-modal-input"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder=""
              aria-label="Search"
              className="input-field pl-9 pr-9"
              autoComplete="off"
            />
            <RotatingSearchPlaceholder active={!q} className="left-9" />
            {q ? (
              <button
                type="button"
                aria-label="Clear search"
                className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center text-ink/40 transition hover:text-ink"
                onClick={clearQuery}
              >
                ×
              </button>
            ) : null}
          </form>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {searchLoading ? (
            <SearchResultSkeleton />
          ) : needle.length < 2 ? (
            <p className="px-5 py-10 text-center text-sm text-muted">
              Type at least 2 characters to search
            </p>
          ) : suggestions.length > 0 ? (
            <ul className="divide-y divide-line">
              {suggestions.map((p) => (
                <li key={p.id}>
                  <Link
                    href={`/product/${p.id}`}
                    onClick={(e) => {
                      e.preventDefault();
                      goToProduct(p.id);
                    }}
                    className="flex items-center gap-3 px-5 py-4 transition hover:bg-paper-muted"
                  >
                    <div className="relative h-16 w-12 shrink-0 overflow-hidden bg-paper-muted">
                      {p.images[0] ? (
                        <Image
                          src={p.images[0]}
                          alt=""
                          fill
                          className="object-cover"
                          sizes="48px"
                        />
                      ) : null}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-serif text-base text-ink">
                        {p.name}
                      </p>
                      <p className="mt-0.5 text-[11px] text-muted">
                        {formatPrice(p.price, p.currencyCode)}
                      </p>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-5 py-10 text-center text-sm text-muted">
              No matches for &ldquo;{needle}&rdquo;
            </p>
          )}
        </div>

        {needle.length >= 2 ? (
          <div className="modal-footer-primary shrink-0 border-t border-ink/10 px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom,0px))]">
            <button
              type="button"
              className="btn-modal-primary"
              disabled={searchLoading || searchAction.pending}
              onClick={() => runSearch()}
            >
              <BusyContent busy={searchAction.pending} tone="light">
                {searchLoading ? "Searching…" : "View all results"}
              </BusyContent>
            </button>
          </div>
        ) : null}
      </div>
    </Modal>
  );
}
