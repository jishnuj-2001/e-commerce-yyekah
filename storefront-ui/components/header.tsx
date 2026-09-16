"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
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
import BrandLogo from "@/components/brand-logo";
import AnnouncementBar from "@/components/announcement-bar";
import AccountDrawer from "@/components/account-drawer";
import MarketGeoHint from "@/components/market-geo-hint";
import RouteProgress from "@/components/route-progress";
import { ROUTE_COMMITTED_EVENT } from "@/components/loader";
import {
  lockStickyChromeScroll,
  PANEL_EXIT_MS,
  resetStaleStickyChromeDom,
  unlockStickyChromeScroll,
} from "@/lib/sticky-chrome-lock";
import { IconAccount, IconBag, IconSearch } from "@/components/icons";
import MarketSelector from "@/components/market-selector";
import { fetchBootstrap } from "@/lib/customer-api";
import {
  DEFAULT_PRIMARY_NAV,
  parseStoreNav,
  type StoreNavLink,
} from "@/lib/store-nav";

function displayFirstName(user: { name?: string | null }) {
  if (user.name?.trim()) return user.name.trim().split(/\s+/)[0];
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
  const itemCount = useCartStore((s) => s.getItemCount());
  const cartHydrated = useCartStore((s) => s._hasHydrated);
  const {
    mobileNav,
    setMobileNav,
    openLogin,
    openBag,
    openSearch,
    closeSearch,
  } = useUiStore();
  const { user, isLoggedIn } = useAuthStore();
  const {
    announcement: bootAnnouncement,
    loading: taxonomyLoading,
  } = useNavTaxonomy();
  const [accountOpen, setAccountOpen] = useState(false);
  const [mobileNavVisible, setMobileNavVisible] = useState(false);
  const [mobileNavLeaving, setMobileNavLeaving] = useState(false);
  const [nav, setNav] = useState<StoreNavLink[]>(DEFAULT_PRIMARY_NAV);
  const loggedIn = isLoggedIn();
  const accountLabel = loggedIn && user ? displayFirstName(user) : "Sign in";
  const [announcement, setAnnouncement] = useState<string | null>(
    bootAnnouncement,
  );

  useEffect(() => {
    let cancelled = false;
    void fetchBootstrap()
      .then((boot) => {
        if (cancelled) return;
        setNav(parseStoreNav(boot?.navJson).primary);
      })
      .catch(() => {
        /* keep default nav */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (taxonomyLoading) return;
    setAnnouncement(bootAnnouncement);
  }, [bootAnnouncement, taxonomyLoading]);

  useEffect(() => {
    function closeChrome() {
      setAccountOpen(false);
    }
    window.addEventListener("yyekah-close-chrome", closeChrome);
    return () => {
      window.removeEventListener("yyekah-close-chrome", closeChrome);
    };
  }, []);

  useEffect(() => {
    const el = document.querySelector<HTMLElement>("[data-sticky-chrome]");
    if (!el) return;
    let last = "";
    const apply = () => {
      const h = Math.round(el.getBoundingClientRect().height);
      if (h <= 0) return;
      const next = `${h}px`;
      if (next === last) return;
      last = next;
      document.documentElement.style.setProperty("--storefront-chrome-h", next);
    };
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(el);
    window.addEventListener("resize", apply);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", apply);
    };
  }, [announcement, taxonomyLoading]);

  useEffect(() => {
    setAccountOpen(false);
    closeSearch();
    resetStaleStickyChromeDom();
  }, [pathname, closeSearch]);

  useEffect(() => {
    if (!mobileNav) return;
    const closeOnLoad = () => setMobileNav(false);
    window.addEventListener(ROUTE_COMMITTED_EVENT, closeOnLoad);
    return () => {
      window.removeEventListener(ROUTE_COMMITTED_EVENT, closeOnLoad);
    };
  }, [mobileNav, setMobileNav]);

  useEffect(() => {
    if (mobileNav) {
      setMobileNavVisible(true);
      setMobileNavLeaving(false);
      return;
    }
    if (!mobileNavVisible) return;
    setMobileNavLeaving(true);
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

  const isActive = (href: string) => {
    if (href === "/") return pathname === "/";
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  return (
    <>
      <header
        className="fixed inset-x-0 top-0 z-[100] isolate"
        data-sticky-chrome
      >
        <MarketGeoHint />
        <div className="chrome-stack">
          <div className="chrome-stack-inner">
          <AnnouncementBar
            announcement={announcement}
            loading={taxonomyLoading}
          />
          <div className="route-progress-anchor">
            <RouteProgress />
          </div>

          <div className="site-chrome-bar nav-liquid-glass relative">
          <div className="relative mx-auto flex h-16 w-full max-w-[1400px] items-center px-4 sm:px-6 lg:px-8 xl:px-10">
            <div className="flex min-w-0 items-center gap-2 lg:hidden">
              <IconBtn
                className="relative z-20 shrink-0"
                onClick={() => setMobileNav(!mobileNav)}
                aria-label="Menu"
                aria-expanded={mobileNavVisible && !mobileNavLeaving}
              >
                <svg
                  className="h-5 w-5"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={1.5}
                >
                  {mobileNavVisible && !mobileNavLeaving ? (
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M6 18L18 6M6 6l12 12"
                    />
                  ) : (
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M4 7h16M4 12h16M4 17h16"
                    />
                  )}
                </svg>
              </IconBtn>
              <BrandLogo href="/" tone="ink" className="shrink-0 [&_img]:!h-7" />
            </div>

            <nav className="hidden items-center gap-8 lg:flex">
              {nav.map((item) => {
                const active = isActive(item.href);
                return (
                  <Link
                    key={`${item.href}-${item.label}`}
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

            <div className="pointer-events-none absolute left-1/2 top-1/2 hidden -translate-x-1/2 -translate-y-1/2 lg:block">
              <BrandLogo
                href="/"
                tone="ink"
                className="pointer-events-auto shrink-0"
              />
            </div>

            <div className="relative z-20 ml-auto flex items-center justify-end gap-0 sm:gap-0.5 md:gap-1">
              <MarketSelector />
              <IconBtn aria-label="Search" onClick={() => openSearch()}>
                <IconSearch />
              </IconBtn>

              <button
                type="button"
                onClick={() => openBag()}
                className="relative inline-flex items-center px-2 py-2 text-ink/60 transition hover:text-ink"
                aria-label={
                  itemCount > 0 ? `Bag, ${itemCount} items` : "Bag"
                }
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
          </div>
          </div>
        </div>
      </header>
      <div className="storefront-chrome-spacer" aria-hidden />

      {mobileNavVisible ? (
        <div
          className="fixed inset-0 z-[120] lg:hidden"
          aria-hidden={!mobileNavVisible}
        >
          <button
            type="button"
            tabIndex={mobileNavVisible ? 0 : -1}
            className={`absolute inset-0 bg-ink/55 backdrop-blur-[4px] ${
              mobileNavLeaving
                ? "mobile-nav-backdrop-out"
                : "mobile-nav-backdrop-in"
            }`}
            aria-label="Close menu"
            onClick={() => setMobileNav(false)}
          />
          <nav
            className={`nav-liquid-glass-panel fixed inset-y-0 left-0 z-[111] flex h-[100dvh] min-h-[100svh] w-[min(100%,19rem)] flex-col shadow-card ${
              mobileNavLeaving
                ? "mobile-nav-panel-out"
                : "mobile-nav-panel-in"
            }`}
            aria-label="Mobile menu"
          >
            <div className="flex shrink-0 items-center justify-between border-b border-ink/10 px-5 py-5">
              <h2 className="font-serif text-2xl tracking-tight text-ink">
                Menu
              </h2>
              <IconBtn
                onClick={() => setMobileNav(false)}
                aria-label="Close menu"
              >
                <svg
                  className="h-5 w-5"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={1.5}
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M6 18L18 6M6 6l12 12"
                  />
                </svg>
              </IconBtn>
            </div>
            <div className="flex-1 overflow-y-auto px-2 py-2">
              {nav.map((item) => {
                const active = isActive(item.href);
                return (
                  <Link
                    key={`${item.href}-${item.label}`}
                    href={item.href}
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
