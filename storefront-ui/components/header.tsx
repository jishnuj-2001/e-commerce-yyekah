"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  useEffect,
  useState,
  type ButtonHTMLAttributes,
  type ReactNode,
} from "react";
import { useCartStore } from "@/store/cart";
import { useUiStore } from "@/store/ui";
import { useAuthStore } from "@/store/auth";
import { useNavTaxonomy } from "@/lib/use-nav-taxonomy";
import { getCatalogPage } from "@/lib/catalog";
import BrandLogo from "@/components/brand-logo";
import AnnouncementBar from "@/components/announcement-bar";
import AccountDrawer from "@/components/account-drawer";
import { BusyContent } from "@/components/loader";
import { Skeleton } from "@/components/skeletons";
import { useAction } from "@/lib/use-action";
import { formatINR } from "@/lib/format";
import {
  beginStickyChromeReveal,
  hideStickyChrome,
  lockStickyChromeScroll,
  PANEL_EXIT_MS,
  resetStaleStickyChromeDom,
  unlockStickyChromeScroll,
} from "@/lib/sticky-chrome-lock";
import type { Product } from "@/types";
import { IconAccount, IconBag, IconSearch } from "@/components/icons";

const NAV = [
  { href: "/", label: "Latest" },
  { href: "/collections", label: "Collections" },
  { href: "/shop", label: "Shop" },
  { href: "/about", label: "About" },
] as const;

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

function displayFirstName(user: {
  name?: string | null;
  email?: string | null;
  phone?: string | null;
}) {
  if (user.name?.trim()) return user.name.trim().split(/\s+/)[0];
  if (user.email) return user.email.split("@")[0];
  if (user.phone) return user.phone.replace(/^\+91/, "");
  return "Account";
}

function IconBtn({
  children,
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { children: ReactNode }) {
  return (
    <button
      type="button"
      className={`inline-flex h-9 w-9 items-center justify-center text-ink/70 transition hover:text-ink ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

function SearchSuggestionSkeleton() {
  return (
    <ul className="max-h-80 overflow-y-auto py-1" aria-hidden>
      {Array.from({ length: 4 }).map((_, i) => (
        <li key={i} className="flex items-center gap-3 px-3.5 py-2.5">
          <Skeleton tone="surface" className="h-12 w-9 shrink-0 rounded-none" />
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton tone="surface" className="h-3.5 w-[85%] rounded-none" />
            <Skeleton tone="surface" className="h-2.5 w-16 rounded-none" />
          </div>
        </li>
      ))}
    </ul>
  );
}

function CountBadge({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span className="absolute -right-1 -top-1 flex h-[15px] min-w-[15px] items-center justify-center bg-ink px-0.5 text-[9px] font-medium leading-none text-white">
      {count > 9 ? "9+" : count}
    </span>
  );
}

export default function Header() {
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const itemCount = useCartStore((s) => s.getItemCount());
  const cartHydrated = useCartStore((s) => s._hasHydrated);
  const { mobileNav, setMobileNav, openLogin, openBag } = useUiStore();
  const { user, isLoggedIn } = useAuthStore();
  const {
    announcement: bootAnnouncement,
    loading: taxonomyLoading,
  } = useNavTaxonomy();
  const [q, setQ] = useState("");
  const [focused, setFocused] = useState(false);
  const [mobileSearch, setMobileSearch] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [mobileNavVisible, setMobileNavVisible] = useState(false);
  const [mobileNavLeaving, setMobileNavLeaving] = useState(false);
  const loggedIn = isLoggedIn();
  const accountLabel = loggedIn && user ? displayFirstName(user) : "Sign in";
  const [suggestions, setSuggestions] = useState<Product[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [announcement, setAnnouncement] = useState<string | null>(
    bootAnnouncement,
  );
  const searchAction = useAction(300);

  useEffect(() => {
    if (pathname === "/shop") setQ(searchParams.get("q") || "");
  }, [pathname, searchParams]);

  useEffect(() => {
    if (taxonomyLoading) return;
    setAnnouncement(bootAnnouncement);
  }, [bootAnnouncement, taxonomyLoading]);

  useEffect(() => {
    resetStaleStickyChromeDom();
  }, []);

  useEffect(() => {
    setMobileNav(false);
    setMobileSearch(false);
    setFocused(false);
    setAccountOpen(false);
    setMobileNavVisible(false);
    setMobileNavLeaving(false);
    resetStaleStickyChromeDom();
  }, [pathname, setMobileNav]);

  useEffect(() => {
    if (mobileNav) {
      setMobileNavVisible(true);
      setMobileNavLeaving(false);
      hideStickyChrome();
      return;
    }
    if (!mobileNavVisible) return;
    setMobileNavLeaving(true);
    beginStickyChromeReveal();
    const t = window.setTimeout(() => {
      setMobileNavVisible(false);
      setMobileNavLeaving(false);
    }, PANEL_EXIT_MS);
    return () => window.clearTimeout(t);
  }, [mobileNav, mobileNavVisible]);

  useEffect(() => {
    if (!mobileNavVisible) return;
    lockStickyChromeScroll();
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setMobileNav(false);
    }
    window.addEventListener("keydown", onKey);
    return () => {
      unlockStickyChromeScroll();
      window.removeEventListener("keydown", onKey);
    };
  }, [mobileNavVisible, setMobileNav]);

  useEffect(() => {
    const needle = q.trim();
    if (!needle || needle.length < 2) {
      setSuggestions([]);
      setSearchLoading(false);
      return;
    }
    let cancelled = false;
    setSearchLoading(true);
    const t = window.setTimeout(() => {
      void getCatalogPage({ q: needle, pageSize: 8, sort: "featured" })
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
  }, [q]);

  const isActive = (href: string) => {
    if (href === "/") return pathname === "/";
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  function runSearch(term = q) {
    const value = term.trim();
    if (!value) {
      router.push("/shop");
      return;
    }
    searchAction.run(async () => {
      router.push(`/shop?q=${encodeURIComponent(value)}`);
      setFocused(false);
      setMobileSearch(false);
    });
  }

  function goToProduct(productId: string) {
    setFocused(false);
    setMobileSearch(false);
    setQ("");
    setSuggestions([]);
    router.push(`/product/${productId}`);
  }

  const needle = q.trim();

  const searchPanel = (
    <div className="absolute right-0 top-[calc(100%+6px)] z-30 w-[min(100vw-2rem,360px)] animate-panel-in border border-line bg-white shadow-card">
      {searchLoading ? (
        <SearchSuggestionSkeleton />
      ) : suggestions.length > 0 ? (
        <ul className="max-h-80 overflow-y-auto py-1">
          {suggestions.map((p) => (
            <li key={p.id}>
              <Link
                href={`/product/${p.id}`}
                onMouseDown={(e) => e.preventDefault()}
                onClick={(e) => {
                  e.preventDefault();
                  goToProduct(p.id);
                }}
                className="flex items-center gap-3 px-3.5 py-2.5 transition hover:bg-paper-muted"
              >
                <div className="relative h-12 w-9 shrink-0 overflow-hidden bg-paper-muted">
                  {p.images[0] && (
                    <Image
                      src={p.images[0]}
                      alt=""
                      fill
                      className="object-cover"
                      sizes="36px"
                    />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-serif text-sm text-ink">{p.name}</p>
                  <p className="mt-0.5 truncate text-[11px] text-muted">
                    {formatINR(p.price)}
                  </p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      ) : needle.length >= 2 ? (
        <p className="px-4 py-3.5 text-xs text-muted">
          No matches for “{needle}”
        </p>
      ) : null}
      <button
        type="button"
        className="w-full border-t border-line px-4 py-3 text-left text-[10px] font-medium uppercase tracking-[0.16em] text-sage-deep transition hover:bg-paper-muted disabled:opacity-50"
        disabled={searchLoading || !needle}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => runSearch()}
      >
        {searchLoading ? "Searching…" : "Search all results →"}
      </button>
    </div>
  );

  return (
    <>
      <header
        className="sticky top-0 z-[100] isolate bg-paper"
        data-sticky-chrome
      >
        <AnnouncementBar
          announcement={announcement}
          loading={taxonomyLoading}
        />

        <div className="site-chrome-bar relative border-b border-ink/10 bg-paper">
          <div className="relative mx-auto flex h-16 w-full max-w-[1400px] items-center px-4 sm:px-6 md:px-8 lg:px-10">
            <IconBtn
              className="relative z-20 shrink-0 lg:hidden"
              onClick={() => setMobileNav(!mobileNav)}
              aria-label="Menu"
              aria-expanded={mobileNavVisible && !mobileNavLeaving}
            >
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
              {mobileNavVisible && !mobileNavLeaving ? (
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              ) : (
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 7h16M4 12h16M4 17h16" />
              )}
            </svg>
          </IconBtn>

          <nav className="hidden items-center gap-8 lg:flex">
            {NAV.map((item) => {
              const active = isActive(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`whitespace-nowrap ${
                    active ? "cta-link" : "cta-link-muted"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none">
            <BrandLogo href="/" tone="ink" className="pointer-events-auto shrink-0" />
          </div>

          <div className="relative z-20 ml-auto flex items-center gap-0.5 md:gap-1">
            <form
              className="relative mr-1 hidden md:block"
              onSubmit={(e) => {
                e.preventDefault();
                runSearch();
              }}
            >
              <label className="sr-only" htmlFor="header-search">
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
                id="header-search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                onFocus={() => setFocused(true)}
                onBlur={() => window.setTimeout(() => setFocused(false), 160)}
                placeholder=""
                aria-label="Search"
                className="h-9 w-44 border border-line bg-white pl-9 pr-8 text-sm text-ink outline-none transition focus:border-ink xl:w-56"
                autoComplete="off"
              />
              <RotatingSearchPlaceholder active={!q} className="left-9" />
              {q ? (
                <button
                  type="button"
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center text-ink/40 hover:text-ink"
                  onClick={() => {
                    setQ("");
                    if (pathname === "/shop") {
                      const next = new URLSearchParams(searchParams.toString());
                      next.delete("q");
                      const qs = next.toString();
                      router.push(qs ? `/shop?${qs}` : "/shop");
                    }
                  }}
                >
                  ×
                </button>
              ) : null}
              {focused && needle.length >= 2 ? (
                <div id="header-search-results">{searchPanel}</div>
              ) : null}
            </form>

            <IconBtn
              className="md:hidden"
              aria-label="Search"
              onClick={() => setMobileSearch((v) => !v)}
            >
              <IconSearch />
            </IconBtn>

            <button
              type="button"
              onClick={() => openBag()}
              className="relative inline-flex items-center px-2 py-2 text-ink/60 transition hover:text-ink"
              aria-label={itemCount > 0 ? `Bag, ${itemCount} items` : "Bag"}
            >
              <span className="relative">
                <IconBag />
                <CountBadge count={cartHydrated ? itemCount : 0} />
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setMobileNav(false);
                setMobileSearch(false);
                if (loggedIn) {
                  setAccountOpen(true);
                  return;
                }
                openLogin();
              }}
              className="relative z-[2] inline-flex items-center gap-1.5 px-2 py-2 text-[11px] uppercase tracking-[0.14em] text-ink/65 transition hover:text-ink"
              aria-label={accountLabel}
              aria-expanded={loggedIn ? accountOpen : undefined}
              data-no-route-progress
            >
              <IconAccount />
              <span className="hidden max-w-[7rem] truncate sm:inline">
                {accountLabel}
              </span>
            </button>
          </div>
        </div>

        {mobileSearch ? (
          <div className="border-t border-line px-4 py-3 md:hidden">
            <form
              className="relative"
              onSubmit={(e) => {
                e.preventDefault();
                runSearch();
              }}
            >
              <div className="relative">
                <input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  onFocus={() => setFocused(true)}
                  placeholder=""
                  aria-label="Search"
                  className="h-10 w-full border border-line bg-white px-3 text-sm outline-none focus:border-ink"
                  autoComplete="off"
                />
                <RotatingSearchPlaceholder active={!q} className="left-3" />
              </div>
              {focused && needle.length >= 2 ? (
                <div className="absolute left-0 right-0 top-12 z-30">{searchPanel}</div>
              ) : null}
            </form>
          </div>
        ) : null}
        </div>
      </header>

      {mobileNavVisible ? (
        <div
          className="fixed inset-0 z-[110] lg:hidden"
          aria-hidden={!mobileNavVisible}
        >
          <button
            type="button"
            tabIndex={mobileNavVisible ? 0 : -1}
            className={`absolute inset-0 bg-ink/40 transition-opacity duration-300 ease-[cubic-bezier(0.2,0,0,1)] ${
              mobileNav && !mobileNavLeaving ? "opacity-100" : "opacity-0"
            }`}
            aria-label="Close menu"
            onClick={() => setMobileNav(false)}
          />
          <nav
            className={`absolute inset-y-0 left-0 flex w-[min(100%,19rem)] flex-col bg-paper shadow-card transition-transform duration-300 ease-[cubic-bezier(0.2,0,0,1)] ${
              mobileNav && !mobileNavLeaving ? "translate-x-0" : "-translate-x-full"
            }`}
            aria-label="Mobile menu"
          >
            <div className="flex h-14 shrink-0 items-center justify-between border-b border-line px-4">
              <span className="font-serif text-lg text-ink">Menu</span>
              <IconBtn onClick={() => setMobileNav(false)} aria-label="Close menu">
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </IconBtn>
            </div>
            <div className="flex-1 overflow-y-auto px-2 py-2">
              {NAV.map((item) => {
                const active = isActive(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileNav(false)}
                    className="flex min-h-11 items-center border-b border-ink/10 px-3 py-3.5"
                  >
                    <span className={active ? "cta-link" : "cta-link-muted"}>
                      {item.label}
                    </span>
                  </Link>
                );
              })}
              <button
                type="button"
                onClick={() => {
                  setMobileNav(false);
                  if (loggedIn) setAccountOpen(true);
                  else openLogin();
                }}
                className="flex min-h-11 w-full items-center border-b border-ink/10 px-3 py-3.5 text-left"
              >
                <span className="cta-link-muted">{accountLabel}</span>
              </button>
            </div>
          </nav>
        </div>
      ) : null}

      <AccountDrawer open={accountOpen} onClose={() => setAccountOpen(false)} />
    </>
  );
}
