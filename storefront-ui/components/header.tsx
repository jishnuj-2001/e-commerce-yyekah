"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  useEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ComponentType,
  type ReactNode,
} from "react";
import { useCartStore } from "@/store/cart";
import { useUiStore } from "@/store/ui";
import { useAuthStore } from "@/store/auth";
import { useWishlistStore } from "@/store/wishlist";
import { useNavTaxonomy } from "@/lib/use-nav-taxonomy";
import { getCatalogPage } from "@/lib/catalog";
import BrandLogo from "@/components/brand-logo";
import AnnouncementBar from "@/components/announcement-bar";
import { BusyContent } from "@/components/loader";
import { Skeleton } from "@/components/skeletons";
import { useAction } from "@/lib/use-action";
import { formatINR } from "@/lib/format";
import { toast } from "@/components/toast-host";
import type { Product } from "@/types";
import {
  IconAccount,
  IconBag,
  IconCraft,
  IconHeart,
  IconJournal,
  IconOriginals,
  IconPin,
  IconSearch,
  IconSelects,
  IconShop,
  IconSlow,
  IconTruck,
} from "@/components/icons";

const NAV: {
  href: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
  hasDropdown?: boolean;
}[] = [
  { href: "/shop", label: "Shop", icon: IconShop, hasDropdown: true },
  { href: "/originals", label: "Originals", icon: IconOriginals },
  { href: "/handpicked", label: "Selects", icon: IconSelects },
  { href: "/about", label: "Craft", icon: IconCraft },
  { href: "/journal", label: "Journal", icon: IconJournal },
];

const TRUST_BASE = [
  { icon: IconPin, label: "Made in India" },
  { icon: IconTruck, key: "shipping" as const },
  { icon: IconSlow, label: "Slow made" },
  { icon: IconAccount, label: "Support" },
] as const;

function categoryHref(name: string) {
  return `/shop?category=${encodeURIComponent(name)}`;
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
      className={`inline-flex h-9 w-9 items-center justify-center text-ink/70 transition hover:text-terracotta ${className}`}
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
    <span className="absolute -right-1 -top-1 flex h-[15px] min-w-[15px] items-center justify-center bg-terracotta px-0.5 text-[9px] font-medium leading-none text-cream">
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
  const wishCount = useWishlistStore((s) => s.ids.length);
  const wishHydrated = useWishlistStore((s) => s._hasHydrated);
  const { mobileNav, setMobileNav, openLogin } = useUiStore();
  const { user, isLoggedIn, logout } = useAuthStore();
  const {
    categories,
    announcement: bootAnnouncement,
    freeShippingMinPaise,
    loading: taxonomyLoading,
  } = useNavTaxonomy();
  const [q, setQ] = useState("");
  const [focused, setFocused] = useState(false);
  const [mobileSearch, setMobileSearch] = useState(false);
  const [shopOpen, setShopOpen] = useState(false);
  const [desktopShopOpen, setDesktopShopOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const shopRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);
  const shopLeaveTimer = useRef<number | null>(null);
  const profileLeaveTimer = useRef<number | null>(null);
  const loggedIn = isLoggedIn();
  const accountLabel = loggedIn && user ? displayFirstName(user) : "Sign in";
  const [suggestions, setSuggestions] = useState<Product[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [announcement, setAnnouncement] = useState<string | null>(
    bootAnnouncement,
  );
  const searchAction = useAction(300);

  useEffect(() => {
    if (pathname === "/shop") {
      setQ(searchParams.get("q") || "");
    }
  }, [pathname, searchParams]);

  useEffect(() => {
    if (taxonomyLoading) return;
    setAnnouncement(bootAnnouncement);
  }, [bootAnnouncement, taxonomyLoading]);

  useEffect(() => {
    setMobileNav(false);
    setMobileSearch(false);
    setFocused(false);
    setShopOpen(false);
    setDesktopShopOpen(false);
    setProfileOpen(false);
  }, [pathname, setMobileNav]);

  useEffect(() => {
    if (!mobileNav) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setMobileNav(false);
    }
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [mobileNav, setMobileNav]);

  useEffect(() => {
    function onDocPointer(e: MouseEvent) {
      const target = e.target as Node;
      if (shopRef.current && !shopRef.current.contains(target)) {
        setDesktopShopOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(target)) {
        setProfileOpen(false);
      }
    }
    document.addEventListener("mousedown", onDocPointer);
    return () => document.removeEventListener("mousedown", onDocPointer);
  }, []);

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
    const path = href.split("?")[0];
    return pathname === path || (path !== "/" && pathname.startsWith(path));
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
  const freeShipLabel = `Free shipping over ${formatINR(freeShippingMinPaise / 100)}`;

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
                // Keep input from blurring before click so the row isn't unmounted mid-tap
                onMouseDown={(e) => e.preventDefault()}
                onClick={(e) => {
                  e.preventDefault();
                  goToProduct(p.id);
                }}
                className="flex items-center gap-3 px-3.5 py-2.5 transition hover:bg-cream-muted"
              >
                <div className="relative h-12 w-9 shrink-0 overflow-hidden bg-cream-muted">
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
                    {[p.category, p.fabric].filter(Boolean).join(" · ")}
                    {p.category || p.fabric ? " · " : ""}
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
        className="w-full border-t border-line px-4 py-3 text-left text-[10px] font-medium uppercase tracking-[0.16em] text-terracotta transition hover:bg-cream-muted disabled:opacity-50"
        disabled={searchLoading || !needle}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => runSearch()}
      >
        {searchLoading ? "Searching…" : "Search all results →"}
      </button>
    </div>
  );

  return (
    <header className="sticky top-0 z-50">
      <AnnouncementBar
        announcement={announcement}
        loading={taxonomyLoading}
      />

      <div className="flex h-12 items-center justify-center bg-black md:h-[3.25rem]">
        <BrandLogo variant="nav" />
      </div>

      {/* Trust strip — wait for bootstrap so shipping label matches other chrome */}
      <div className="hidden border-b border-line bg-cream-muted/60 md:block">
        {taxonomyLoading ? (
          <ul className="mx-auto grid max-w-[1400px] grid-cols-4 divide-x divide-line" aria-hidden>
            {Array.from({ length: 4 }).map((_, i) => (
              <li key={i} className="flex items-center justify-center gap-2 px-3 py-2">
                <Skeleton tone="surface" className="h-3.5 w-3.5 rounded-none" />
                <Skeleton tone="surface" className="h-3 w-28 rounded-none" />
              </li>
            ))}
          </ul>
        ) : (
        <ul className="mx-auto grid max-w-[1400px] grid-cols-4 divide-x divide-line">
          {TRUST_BASE.map((item) => {
            const Icon = item.icon;
            const itemKey = "key" in item ? item.key : item.label;
            return (
            <li
              key={itemKey}
              className="flex items-center justify-center gap-2 px-3 py-2 text-[11px] text-ink/70"
            >
              <Icon className="text-terracotta" />
              {"key" in item && item.key === "shipping" ? (
                <span>{freeShipLabel}</span>
              ) : (
                <span>{"label" in item ? item.label : ""}</span>
              )}
            </li>
            );
          })}
        </ul>
        )}
      </div>

      <div className="border-b border-line bg-cream">
        <div className="mx-auto flex h-14 w-full max-w-[1400px] items-center gap-3 px-4 sm:px-6 md:px-8 lg:px-10">
          <IconBtn
            className="lg:hidden"
            onClick={() => setMobileNav(!mobileNav)}
            aria-label="Menu"
            aria-expanded={mobileNav}
          >
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
              {mobileNav ? (
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              ) : (
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 7h16M4 12h16M4 17h16" />
              )}
            </svg>
          </IconBtn>

          <nav className="hidden flex-1 items-center justify-center gap-1 lg:flex xl:gap-2">
            {NAV.map((item) => {
              const active = isActive(item.href);
              const Icon = item.icon;
              const linkClass = `group relative inline-flex items-center gap-1.5 whitespace-nowrap px-2.5 py-2 text-[12px] font-medium transition ${
                active ? "text-ink" : "text-ink/60 hover:text-ink"
              }`;
              const underline = (
                <span
                  className={`absolute inset-x-2.5 -bottom-0.5 h-px origin-center bg-terracotta transition duration-300 ${
                    active
                      ? "scale-x-100 opacity-100"
                      : "scale-x-0 opacity-0 group-hover:scale-x-100 group-hover:opacity-70"
                  }`}
                />
              );

              if (item.hasDropdown) {
                return (
                  <div
                    key={item.href}
                    ref={shopRef}
                    className="relative"
                    onMouseEnter={() => {
                      if (shopLeaveTimer.current) {
                        window.clearTimeout(shopLeaveTimer.current);
                      }
                      setDesktopShopOpen(true);
                    }}
                    onMouseLeave={() => {
                      shopLeaveTimer.current = window.setTimeout(
                        () => setDesktopShopOpen(false),
                        140,
                      );
                    }}
                  >
                    <Link
                      href={item.href}
                      className={linkClass}
                      aria-haspopup="true"
                      aria-expanded={desktopShopOpen}
                      onClick={() => setDesktopShopOpen(false)}
                    >
                      <Icon className={active ? "text-terracotta" : "text-ink/45 group-hover:text-terracotta"} />
                      {item.label}
                      {underline}
                    </Link>
                    <div
                      className={`absolute left-1/2 top-full z-40 w-56 -translate-x-1/2 pt-3 transition duration-200 ${
                        desktopShopOpen
                          ? "visible opacity-100"
                          : "pointer-events-none invisible opacity-0"
                      }`}
                    >
                      <ul className="nav-dropdown-panel max-h-[min(70vh,420px)] overflow-y-auto border border-line bg-white py-2 shadow-card">
                        <li>
                          <Link
                            href="/shop"
                            className="block px-4 py-2 text-[12px] text-ink/70 transition hover:bg-cream-muted hover:text-terracotta"
                            onClick={() => setDesktopShopOpen(false)}
                          >
                            All pieces
                          </Link>
                        </li>
                        <li className="mx-4 my-1.5 h-px bg-line" aria-hidden />
                        {taxonomyLoading && !categories.length ? (
                          <li className="px-4 py-2 text-[11px] text-muted">Loading…</li>
                        ) : (
                          categories.map((cat) => (
                            <li key={cat}>
                              <Link
                                href={categoryHref(cat)}
                                className="block px-4 py-2 text-[12px] text-ink/70 transition hover:bg-cream-muted hover:text-terracotta"
                                onClick={() => setDesktopShopOpen(false)}
                              >
                                {cat}
                              </Link>
                            </li>
                          ))
                        )}
                      </ul>
                    </div>
                  </div>
                );
              }

              return (
                <Link key={item.href} href={item.href} className={linkClass}>
                  <Icon className={active ? "text-terracotta" : "text-ink/45 group-hover:text-terracotta"} />
                  {item.label}
                  {underline}
                </Link>
              );
            })}
          </nav>

          <div className="ml-auto flex items-center gap-0.5 md:gap-1">
            <form
              className="relative mr-1 hidden md:block"
              onSubmit={(e) => {
                e.preventDefault();
                runSearch();
              }}
            >
              <label className="sr-only" htmlFor="header-search">
                Search pieces
              </label>
              <input
                id="header-search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                onFocus={() => setFocused(true)}
                onBlur={() => setTimeout(() => setFocused(false), 180)}
                placeholder="Search products, fabrics…"
                autoComplete="off"
                role="combobox"
                aria-expanded={focused && needle.length >= 2}
                aria-controls="header-search-results"
                className={`h-10 w-[11rem] border border-line/80 bg-white pl-9 text-sm text-ink shadow-sm outline-none transition placeholder:text-ink/35 focus:border-terracotta focus:shadow-md focus:ring-1 focus:ring-terracotta/15 lg:w-[15rem] xl:w-[17rem] ${
                  q ? "pr-10" : "pr-3"
                }`}
              />
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink/40">
                <BusyContent
                  busy={searchLoading || searchAction.pending}
                  tone="dark"
                  spinnerClassName="h-4 w-4"
                >
                  <IconSearch className="!h-4 !w-4" />
                </BusyContent>
              </span>
              {q ? (
                <button
                  type="button"
                  aria-label="Clear search"
                  className="absolute right-1.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-ink/45 transition hover:bg-cream-muted hover:text-ink"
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
                  <svg
                    viewBox="0 0 24 24"
                    className="h-3.5 w-3.5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    aria-hidden
                  >
                    <path
                      d="M6 6l12 12M18 6 6 18"
                      strokeLinecap="round"
                    />
                  </svg>
                </button>
              ) : null}
              {focused && needle.length >= 2 && (
                <div id="header-search-results">{searchPanel}</div>
              )}
            </form>

            <IconBtn
              className="md:hidden"
              aria-label="Search"
              onClick={() => setMobileSearch((v) => !v)}
            >
              <IconSearch />
            </IconBtn>

            <Link
              href="/wishlist"
              className="relative inline-flex items-center px-2 py-2 text-ink/60 transition hover:text-ink"
              aria-label={
                wishCount > 0 ? `Wishlist, ${wishCount} saved` : "Wishlist"
              }
            >
              <span className="relative">
                <IconHeart />
                <CountBadge count={wishHydrated ? wishCount : 0} />
              </span>
            </Link>

            <Link
              href="/cart"
              className="relative inline-flex items-center px-2 py-2 text-ink/60 transition hover:text-ink"
              aria-label={
                itemCount > 0 ? `Bag, ${itemCount} items` : "Bag"
              }
            >
              <span className="relative">
                <IconBag />
                <CountBadge count={cartHydrated ? itemCount : 0} />
              </span>
            </Link>

            <div
              ref={profileRef}
              className="relative"
              onMouseEnter={() => {
                if (!loggedIn) return;
                if (profileLeaveTimer.current) {
                  window.clearTimeout(profileLeaveTimer.current);
                }
                setProfileOpen(true);
              }}
              onMouseLeave={() => {
                profileLeaveTimer.current = window.setTimeout(
                  () => setProfileOpen(false),
                  140,
                );
              }}
            >
              <button
                type="button"
                onClick={() => {
                  if (loggedIn) {
                    setProfileOpen((v) => !v);
                  } else {
                    openLogin();
                  }
                }}
                className={`relative inline-flex items-center gap-1.5 px-2 py-2 text-[12px] transition ${
                  loggedIn
                    ? "text-ink hover:text-terracotta"
                    : "text-ink/50 hover:text-ink"
                }`}
                aria-label={loggedIn ? "Account menu" : "Sign in"}
                aria-haspopup={loggedIn ? "true" : undefined}
                aria-expanded={loggedIn ? profileOpen : undefined}
                title={
                  loggedIn
                    ? user?.name || user?.email || user?.phone || "Account"
                    : "Sign in to your account"
                }
              >
                <span className="relative">
                  <IconAccount className={loggedIn ? "" : "opacity-70"} />
                  {!loggedIn ? (
                    <span
                      className="absolute -bottom-0.5 -right-0.5 h-1.5 w-1.5 rounded-full border border-cream bg-muted"
                      aria-hidden
                    />
                  ) : null}
                </span>
                <span className="hidden max-w-[7rem] truncate md:inline">
                  {accountLabel}
                </span>
              </button>

              {loggedIn && user ? (
                <div
                  className={`absolute right-0 top-[calc(100%+6px)] z-40 w-52 transition duration-200 ${
                    profileOpen
                      ? "visible opacity-100"
                      : "pointer-events-none invisible opacity-0"
                  }`}
                >
                  <div className="nav-dropdown-panel border border-line bg-white py-2 shadow-card">
                    <div className="border-b border-line px-4 py-3">
                      <p className="truncate font-serif text-base text-ink">
                        {user.name || "Patron"}
                      </p>
                      <p className="mt-0.5 truncate text-[11px] text-muted">
                        {user.email || user.phone}
                      </p>
                    </div>
                    <Link
                      href="/account?tab=profile"
                      className="block px-4 py-2.5 text-[12px] text-ink/75 transition hover:bg-cream-muted hover:text-terracotta"
                      onClick={() => setProfileOpen(false)}
                    >
                      Profile
                    </Link>
                    <Link
                      href="/account?tab=addresses"
                      className="block px-4 py-2.5 text-[12px] text-ink/75 transition hover:bg-cream-muted hover:text-terracotta"
                      onClick={() => setProfileOpen(false)}
                    >
                      Addresses
                    </Link>
                    <Link
                      href="/account?tab=orders"
                      className="block px-4 py-2.5 text-[12px] text-ink/75 transition hover:bg-cream-muted hover:text-terracotta"
                      onClick={() => setProfileOpen(false)}
                    >
                      Order history
                    </Link>
                    <Link
                      href="/account?tab=support"
                      className="block px-4 py-2.5 text-[12px] text-ink/75 transition hover:bg-cream-muted hover:text-terracotta"
                      onClick={() => setProfileOpen(false)}
                    >
                      Tickets
                    </Link>
                    <div className="mx-4 my-1.5 h-px bg-line" aria-hidden />
                    <button
                      type="button"
                      className="block w-full px-4 py-2.5 text-left text-[12px] text-terracotta transition hover:bg-cream-muted"
                      onClick={() => {
                        setProfileOpen(false);
                        logout();
                        toast("Signed out");
                        router.push("/shop");
                      }}
                    >
                      Sign out
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </div>

        {mobileSearch && (
          <div className="animate-panel-in border-t border-line px-4 py-3 md:hidden sm:px-6">
            <form
              className="relative"
              onSubmit={(e) => {
                e.preventDefault();
                runSearch();
              }}
            >
              <input
                autoFocus
                value={q}
                onChange={(e) => setQ(e.target.value)}
                onFocus={() => setFocused(true)}
                placeholder="Search products, fabrics…"
                autoComplete="off"
                className={`w-full border border-line/80 bg-white py-2.5 pl-10 text-sm text-ink shadow-sm outline-none placeholder:text-ink/35 focus:border-terracotta focus:ring-1 focus:ring-terracotta/15 ${
                  q ? "pr-11" : "pr-3"
                }`}
              />
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-ink/40">
                <BusyContent
                  busy={searchLoading || searchAction.pending}
                  tone="dark"
                  spinnerClassName="h-4 w-4"
                >
                  <IconSearch className="!h-4 !w-4" />
                </BusyContent>
              </span>
              {q ? (
                <button
                  type="button"
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-ink/45 transition hover:bg-cream-muted hover:text-ink"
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
                  <svg
                    viewBox="0 0 24 24"
                    className="h-3.5 w-3.5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    aria-hidden
                  >
                    <path
                      d="M6 6l12 12M18 6 6 18"
                      strokeLinecap="round"
                    />
                  </svg>
                </button>
              ) : null}
              {focused && needle.length >= 2 && (
                <div className="absolute left-0 right-0 top-12 z-30">{searchPanel}</div>
              )}
            </form>
          </div>
        )}

      </div>

      {/* Mobile drawer — fixed overlay (not expanding sticky header) */}
      <div
        className={`fixed inset-0 z-[80] lg:hidden ${
          mobileNav ? "pointer-events-auto" : "pointer-events-none"
        }`}
        aria-hidden={!mobileNav}
      >
        <button
          type="button"
          tabIndex={mobileNav ? 0 : -1}
          className={`absolute inset-0 bg-ink/50 transition-opacity duration-300 ${
            mobileNav ? "opacity-100" : "opacity-0"
          }`}
          aria-label="Close menu"
          onClick={() => setMobileNav(false)}
        />
        <nav
          className={`absolute inset-y-0 left-0 flex w-[min(100%,19.5rem)] flex-col bg-cream shadow-card transition-transform duration-300 ease-out ${
            mobileNav ? "translate-x-0" : "-translate-x-full"
          }`}
          aria-label="Mobile menu"
        >
          <div className="flex h-14 shrink-0 items-center justify-between border-b border-line px-4">
            <span className="font-serif text-lg text-ink">Menu</span>
            <IconBtn
              onClick={() => setMobileNav(false)}
              aria-label="Close menu"
            >
              <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </IconBtn>
          </div>
          <div className="flex-1 overflow-y-auto overscroll-contain px-4 py-1">
            {NAV.map((item) => {
              const Icon = item.icon;
              if (item.hasDropdown) {
                return (
                  <div key={item.href} className="border-b border-line">
                    <button
                      type="button"
                      className={`flex w-full items-center gap-2.5 py-3.5 text-left text-[13px] font-medium ${
                        isActive(item.href) ? "text-terracotta" : "text-ink"
                      }`}
                      aria-expanded={shopOpen}
                      onClick={() => setShopOpen((v) => !v)}
                    >
                      <Icon />
                      {item.label}
                      <span
                        className={`ml-auto text-ink/40 transition ${shopOpen ? "rotate-180" : ""}`}
                        aria-hidden
                      >
                        ▾
                      </span>
                    </button>
                    {shopOpen ? (
                      <div className="animate-panel-in pb-3 pl-8">
                        <Link
                          href="/shop"
                          onClick={() => {
                            setShopOpen(false);
                            setMobileNav(false);
                          }}
                          className="block py-2.5 text-[13px] text-ink/65 hover:text-terracotta"
                        >
                          All pieces
                        </Link>
                        {categories.map((cat) => (
                          <Link
                            key={cat}
                            href={categoryHref(cat)}
                            onClick={() => {
                              setShopOpen(false);
                              setMobileNav(false);
                            }}
                            className="block py-2.5 text-[13px] text-ink/65 hover:text-terracotta"
                          >
                            {cat}
                          </Link>
                        ))}
                      </div>
                    ) : null}
                  </div>
                );
              }
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileNav(false)}
                  className={`flex items-center gap-2.5 border-b border-line py-3.5 text-[13px] font-medium ${
                    isActive(item.href) ? "text-terracotta" : "text-ink hover:text-terracotta"
                  }`}
                >
                  <Icon />
                  {item.label}
                </Link>
              );
            })}
            <div className="border-t border-line pt-1">
              <Link
                href="/wishlist"
                onClick={() => setMobileNav(false)}
                className="flex items-center gap-2.5 py-3.5 text-[13px] font-medium text-ink hover:text-terracotta"
              >
                <span className="relative">
                  <IconHeart />
                  <CountBadge count={wishHydrated ? wishCount : 0} />
                </span>
                Wishlist
              </Link>
              <Link
                href="/cart"
                onClick={() => setMobileNav(false)}
                className="flex items-center gap-2.5 border-b border-line py-3.5 text-[13px] font-medium text-ink hover:text-terracotta"
              >
                <span className="relative">
                  <IconBag />
                  <CountBadge count={cartHydrated ? itemCount : 0} />
                </span>
                Bag
              </Link>
              <button
                type="button"
                onClick={() => {
                  setMobileNav(false);
                  if (loggedIn) {
                    router.push("/account?tab=orders");
                  } else {
                    openLogin();
                  }
                }}
                className={`flex w-full items-center gap-2.5 py-3.5 text-[13px] font-medium ${
                  loggedIn ? "text-ink" : "text-ink/60"
                }`}
              >
                <IconAccount className={loggedIn ? "text-terracotta" : "opacity-70"} />
                {loggedIn ? `${accountLabel} · Account` : "Sign in"}
              </button>
              {loggedIn ? (
                <button
                  type="button"
                  onClick={() => {
                    setMobileNav(false);
                    logout();
                    toast("Signed out");
                    router.push("/shop");
                  }}
                  className="w-full border-t border-line py-3.5 text-left text-[13px] font-medium text-terracotta"
                >
                  Sign out
                </button>
              ) : null}
            </div>
          </div>
        </nav>
      </div>
    </header>
  );
}
