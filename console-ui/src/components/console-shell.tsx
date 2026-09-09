"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/components/auth-provider";
import { BrandLogo } from "@/components/brand-logo";
import { BrandLoader } from "@/components/loader";
import { useConfirm } from "@/components/confirm-dialog";
import {
  IconBell,
  IconCatalog,
  IconCollapse,
  IconCustomers,
  IconDashboard,
  IconExpand,
  IconFinance,
  IconOrders,
  IconSearch,
  IconSettings,
} from "@/components/icons";
import { canPermission, canSeeSettings, displayStaffRole, logoutConsoleSession } from "@/lib/auth";
import { consoleApi } from "@/lib/api";
import { ROUTES } from "@/lib/routes";
import { Tooltip } from "@/components/tooltip";
import { useToast } from "@/components/toast";
import { useNavLoading } from "@/components/navigation-loading";
import { Spinner } from "@/components/loader";
import { SETTINGS_SECTIONS } from "@/app/settings/settings-config";

type NavItem = {
  href: string;
  label: string;
  permission?: string;
  /** Only used for top-level category links; group children are text-only when expanded. */
  icon?: React.ComponentType<{ className?: string }>;
};

type NavGroup = {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  items: NavItem[];
};

type NavEntry =
  | { kind: "link"; item: NavItem }
  | { kind: "group"; group: NavGroup }
  | { kind: "divider"; id: string };

const NAV: NavEntry[] = [
  {
    kind: "link",
    item: {
      href: "/",
      label: "Home",
      permission: "dashboard",
      icon: IconDashboard,
    },
  },
  {
    kind: "group",
    group: {
      id: "orders",
      label: "Orders",
      icon: IconOrders,
      items: [
        {
          href: ROUTES.orders,
          label: "Orders",
          permission: "orders.read",
        },
        {
          href: ROUTES.pickPack,
          label: "Pick & pack",
          permission: "pick_pack",
        },
        {
          href: ROUTES.shipping,
          label: "Shipping",
          permission: "pick_pack",
        },
      ],
    },
  },
  {
    kind: "group",
    group: {
      id: "catalog",
      label: "Catalog",
      icon: IconCatalog,
      items: [
        {
          href: ROUTES.catalog,
          label: "All products",
          permission: "catalog",
        },
        {
          href: ROUTES.collections,
          label: "Collections",
          permission: "catalog",
        },
        {
          href: ROUTES.models,
          label: "Models",
          permission: "catalog",
        },
        {
          href: ROUTES.inventory,
          label: "Inventory",
          permission: "inventory",
        },
        {
          href: ROUTES.demand,
          label: "Demand",
          permission: "catalog",
        },
        {
          href: ROUTES.media,
          label: "Media",
          permission: "media",
        },
        {
          href: ROUTES.reviews,
          label: "Reviews",
          permission: "reviews",
        },
      ],
    },
  },
  {
    kind: "group",
    group: {
      id: "experience",
      label: "Experience",
      icon: IconCustomers,
      items: [
        {
          href: "/experience/customers",
          label: "Customers",
          permission: "customers",
        },
        {
          href: "/experience/offers",
          label: "Offers",
          permission: "promotions",
        },
        {
          href: "/experience/campaigns",
          label: "Campaigns",
          permission: "announcements",
        },
        {
          href: "/experience/announcements",
          label: "Announcements",
          permission: "announcements",
        },
        {
          href: ROUTES.support,
          label: "Support",
          permission: "support",
        },
        {
          href: "/experience/product-questions",
          label: "Product Q&A",
          permission: "catalog",
        },
      ],
    },
  },
  {
    kind: "group",
    group: {
      id: "finance",
      label: "Finance",
      icon: IconFinance,
      items: [
        {
          href: "/finance",
          label: "Overview",
          permission: "finance",
        },
        {
          href: "/finance/refunds",
          label: "Refunds",
          permission: "finance",
        },
        {
          href: "/finance/payments",
          label: "Payments",
          permission: "finance",
        },
        {
          href: "/finance/settlements",
          label: "Settlements",
          permission: "finance",
        },
        {
          href: "/finance/tax",
          label: "Tax",
          permission: "finance",
        },
        {
          href: "/finance/expenses",
          label: "Expenses",
          permission: "finance",
        },
        {
          href: "/finance/ledger",
          label: "Ledger",
          permission: "finance",
        },
      ],
    },
  },
  {
    kind: "group",
    group: {
      id: "settings",
      label: "Settings",
      icon: IconSettings,
      items: [
        {
          href: ROUTES.settingsGeneral,
          label: "General",
          permission: "settings.store",
        },
        {
          href: ROUTES.settingsStorefront,
          label: "Storefront",
          permission: "settings.store",
        },
        {
          href: ROUTES.settingsContent,
          label: "Content",
          permission: "settings.store",
        },
        {
          href: ROUTES.markets,
          label: "Markets",
          permission: "settings.store",
        },
        {
          href: ROUTES.settingsPayments,
          label: "Payments",
          permission: "settings.store",
        },
        {
          href: ROUTES.settingsShipping,
          label: "Shipping",
          permission: "settings.store",
        },
        {
          href: ROUTES.settingsTaxes,
          label: "Taxes",
          permission: "settings.store",
        },
        {
          href: ROUTES.warehouses,
          label: "Locations",
          permission: "settings.store",
        },
        {
          href: ROUTES.settingsPolicies,
          label: "Policies",
          permission: "settings.store",
        },
        {
          href: ROUTES.access,
          label: "Users",
          permission: "iam",
        },
        {
          href: ROUTES.settingsInfrastructure,
          label: "Infrastructure",
          permission: "settings.store",
        },
      ],
    },
  },
];

const COLLAPSE_KEY = "yyekah-console-sidebar-collapsed";

function hrefPath(href: string) {
  return href.split("?")[0] || href;
}

function hrefQuery(href: string) {
  const q = href.split("?")[1];
  return q ? new URLSearchParams(q) : null;
}

/** Longest / most-specific matching nav href wins (query-bearing hrefs beat bare paths). */
function bestMatchingNavHref(
  pathname: string,
  searchParams: URLSearchParams,
  hrefs: string[],
): string | null {
  let best: string | null = null;
  let bestScore = -1;
  for (const href of hrefs) {
    const path = hrefPath(href);
    const match =
      path === "/"
        ? pathname === "/"
        : pathname === path || pathname.startsWith(`${path}/`);
    if (!match) continue;
    const required = hrefQuery(href);
    let score = path.length;
    if (required && [...required.keys()].length > 0) {
      const ok = [...required.entries()].every(
        ([k, v]) => searchParams.get(k) === v,
      );
      if (!ok) continue;
      score += 1000 + [...required.keys()].length;
    } else if (path === "/settings" && pathname.startsWith("/settings/")) {
      score = path.length + 50;
    }
    if (score > bestScore) {
      best = href;
      bestScore = score;
    }
  }
  return best;
}

function allNavItems(entries: NavEntry[]): NavItem[] {
  const out: NavItem[] = [];
  for (const e of entries) {
    if (e.kind === "link") out.push(e.item);
    if (e.kind === "group") out.push(...e.group.items);
  }
  return out;
}

function pageTitle(pathname: string, searchParams: URLSearchParams, items: NavItem[]) {
  const hrefs = items.map((i) => i.href);
  const best = bestMatchingNavHref(pathname, searchParams, hrefs);
  if (best) {
    const hit = items.find((i) => i.href === best);
    if (hit) return hit.label;
  }
  if (pathname.startsWith("/orders/")) {
    if (pathname === ROUTES.ordersCreate) return "Create order";
    return "Order detail";
  }
  if (pathname.startsWith("/experience/customers/")) return "Customer";
  if (pathname.startsWith("/markets/")) return "Market";
  if (pathname === "/markets") return "Markets";
  if (pathname === "/warehouses") return "Locations";
  if (pathname === "/access") return "Users and permissions";
  if (pathname.startsWith("/settings/")) {
    const seg = pathname.split("/")[2];
    const hit = SETTINGS_SECTIONS.find((s) => s.id === seg);
    if (hit) return hit.title;
    return "Settings";
  }
  if (pathname.startsWith("/collections")) return "Collections";
  if (pathname.startsWith("/fit-refs") || pathname.startsWith("/models"))
    return "Models";
  if (pathname.startsWith("/badges")) return "Badges";
  if (pathname.startsWith("/demand")) return "Demand";
  if (pathname.startsWith("/reviews")) return "Reviews";
  return "Console";
}

function filterItem(user: NonNullable<ReturnType<typeof useAuth>["user"]>, item: NavItem) {
  if (!item.permission) return true;
  return canPermission(user, item.permission);
}

function ConsoleShellInner({ children }: { children: React.ReactNode }) {
  const { user, ready, logout, authMode } = useAuth();
  const confirm = useConfirm();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { isPendingHref, pending } = useNavLoading();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  /** undefined = follow the active route; null = all closed; string = that group only. */
  const [manualGroupId, setManualGroupId] = useState<string | null | undefined>(
    undefined,
  );
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [notifyOpen, setNotifyOpen] = useState(false);
  const [navQuery, setNavQuery] = useState("");
  const toast = useToast();
  const isProdEnv = process.env.NODE_ENV === "production";
  const [alerts, setAlerts] = useState<
    {
      id: string;
      href: string;
      label: string;
      detail: string;
      readAt?: string | null;
    }[]
  >([]);
  const seenAlertIds = useRef<Set<string>>(new Set());
  const firstPoll = useRef(true);
  const userMenuRef = useRef<HTMLDivElement>(null);
  const notifyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem(COLLAPSE_KEY) === "1");
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    if (ready && !user && pathname !== "/login") {
      router.replace("/login");
    }
  }, [ready, user, pathname, router]);

  useEffect(() => {
    setMobileOpen(false);
    setUserMenuOpen(false);
    setNotifyOpen(false);
    setNavQuery("");
    setManualGroupId(undefined);
  }, [pathname]);

  useEffect(() => {
    if (!userMenuOpen) return;
    function onDoc(e: MouseEvent) {
      if (!userMenuRef.current?.contains(e.target as Node)) {
        setUserMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [userMenuOpen]);

  useEffect(() => {
    if (!notifyOpen) return;
    function onDoc(e: MouseEvent) {
      if (!notifyRef.current?.contains(e.target as Node)) {
        setNotifyOpen(false);
      }
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [notifyOpen]);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;

    async function refreshAlerts() {
      try {
        const [dash, counts, feed] = await Promise.all([
          consoleApi.dashboard().catch(() => null),
          consoleApi.orderCounts().catch(() => null),
          consoleApi.listAlerts().catch(() => null),
        ]);
        if (cancelled) return;
        const next: {
          id: string;
          href: string;
          label: string;
          detail: string;
          readAt?: string | null;
        }[] = [];
        if (dash?.toPack) {
          next.push({
            id: "live-to-pack",
            href: ROUTES.pickPack,
            label: `${dash.toPack} orders to pack`,
            detail: "Paid + confirmed waiting on the desk",
          });
        }
        if (dash?.lowStock) {
          next.push({
            id: "live-low-stock",
            href: "/inventory",
            label: `${dash.lowStock} low SKUs`,
            detail: "On-hand at or below threshold",
          });
        }
        if (typeof dash?.openReturns === "number" && dash.openReturns > 0) {
          next.push({
            id: "live-returns",
            href: ROUTES.support,
            label: `${dash.openReturns} open returns`,
            detail: "Support queue needs action",
          });
        }
        if (
          counts &&
          typeof counts.pendingStuck === "number" &&
          counts.pendingStuck > 0
        ) {
          next.push({
            id: "live-stuck",
            href: `${ROUTES.orders}?view=payment`,
            label: `${counts.pendingStuck} stuck payments`,
            detail: "PENDING_PAYMENT longer than 30 minutes",
          });
        }
        for (const a of feed?.items || []) {
          next.push({
            id: a.id,
            href: a.href || "/",
            label: a.title,
            detail: a.type,
            readAt: a.readAt,
          });
          if (!a.readAt && !seenAlertIds.current.has(a.id)) {
            seenAlertIds.current.add(a.id);
            if (!firstPoll.current) toast.info(a.title);
          }
        }
        setAlerts(next);
        firstPoll.current = false;
      } catch {
        /* ignore poll errors */
      }
    }

    void refreshAlerts();
    const timer = window.setInterval(() => void refreshAlerts(), 30000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [user, toast]);

  function toggleCollapsed() {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(COLLAPSE_KEY, next ? "1" : "0");
      } catch {
        /* ignore */
      }
      return next;
    });
  }

  const visibleEntries = useMemo(() => {
    if (!user) return [] as NavEntry[];
    const out: NavEntry[] = [];
    for (const entry of NAV) {
      if (entry.kind === "divider") {
        out.push(entry);
        continue;
      }
      if (entry.kind === "link") {
        if (filterItem(user, entry.item)) out.push(entry);
        continue;
      }
      const items = entry.group.items.filter((item) => filterItem(user, item));
      if (items.length) {
        out.push({ kind: "group", group: { ...entry.group, items } });
      }
    }
    // Drop leading/trailing/duplicate dividers
    const cleaned: NavEntry[] = [];
    for (const e of out) {
      if (e.kind === "divider") {
        if (cleaned.length === 0) continue;
        if (cleaned[cleaned.length - 1]?.kind === "divider") continue;
        cleaned.push(e);
        continue;
      }
      cleaned.push(e);
    }
    while (cleaned.length && cleaned[cleaned.length - 1]?.kind === "divider") {
      cleaned.pop();
    }
    return cleaned;
  }, [user]);

  const flatNav = useMemo(() => allNavItems(visibleEntries), [visibleEntries]);

  const navHrefs = useMemo(() => flatNav.map((i) => i.href), [flatNav]);
  const activeNavHref = bestMatchingNavHref(pathname, searchParams, navHrefs);

  function groupHasActive(items: NavItem[]) {
    return items.some((item) => item.href === activeNavHref);
  }

  function isGroupOpen(groupId: string, items: NavItem[]) {
    if (manualGroupId !== undefined) return manualGroupId === groupId;
    return groupHasActive(items);
  }

  function toggleGroup(groupId: string, items: NavItem[]) {
    const currently = isGroupOpen(groupId, items);
    setManualGroupId(currently ? null : groupId);
  }

  async function onSignOut() {
    const ok = await confirm({
      title: "Sign out?",
      description: "You’ll need to sign in again to use the console.",
      confirmLabel: "Sign out",
      tone: "danger",
    });
    if (!ok) return;
    setSigningOut(true);
    try {
      await logoutConsoleSession();
      logout();
    } finally {
      window.location.assign(ROUTES.login);
    }
  }

  const searchHits = useMemo(() => {
    const q = navQuery.trim().toLowerCase();
    if (!q) return [];
    return flatNav.filter((i) => i.label.toLowerCase().includes(q)).slice(0, 8);
  }, [flatNav, navQuery]);

  if (!ready) {
    return (
      <div className="flex h-dvh items-center justify-center">
        <BrandLoader label="Opening console" />
      </div>
    );
  }

  if (!user) {
    if (pathname !== ROUTES.login) {
      return (
        <div className="login-shell">
          <div className="login-shell-bg" aria-hidden />
          <BrandLoader label={signingOut ? "Signing out" : "Opening console"} compact />
        </div>
      );
    }
    return <>{children}</>;
  }

  if (pathname === ROUTES.login) {
    return <>{children}</>;
  }

  /** Full-bleed magazine editor (new tab) — skip console chrome. */
  const isCollectionEditor = /^\/collections\/[^/]+\/editor\/?$/.test(
    pathname,
  );
  if (isCollectionEditor) {
    return <>{children}</>;
  }

  const title = pageTitle(pathname, searchParams, flatNav);

  function renderNavLink(
    item: NavItem,
    opts?: {
      groupChild?: boolean;
      delay?: number;
      groupIcon?: React.ComponentType<{ className?: string }>;
    },
  ) {
    const active = item.href === activeNavHref;
    const Icon = item.icon;
    const navBusy = isPendingHref(hrefPath(item.href));
    const groupChild = opts?.groupChild;
    const indented = Boolean(groupChild && !collapsed);
    const GroupIcon = opts?.groupIcon;
    /** Collapsed rail: group icon for children; top-level links keep their icon. */
    const showGroupIcon = Boolean(groupChild && collapsed && GroupIcon);
    const showIcon = Boolean(Icon) && !groupChild;
    const letter = item.label.trim().charAt(0).toUpperCase() || "·";
    return (
      <li
        key={item.href}
        className="sidebar-nav-li"
        style={{
          transitionDelay: collapsed
            ? "0ms"
            : `${40 + (opts?.delay ?? 0) * 28}ms`,
        }}
      >
        <Link
          href={item.href}
          title={item.label}
          aria-busy={navBusy || undefined}
          onClick={() => setMobileOpen(false)}
          className={`nav-item group relative flex h-9 w-full items-center rounded-xl text-[13px] font-medium ${
            collapsed
              ? "justify-center px-0"
              : indented
                ? "gap-2.5 px-2.5 pl-9"
                : "gap-2.5 px-2.5 pl-3"
          } ${active || navBusy ? "nav-item-active" : ""} ${
            indented ? "nav-item-child" : ""
          }`}
        >
          <span
            className={`nav-active-bar absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-full bg-[var(--accent)] transition-opacity duration-200 ${
              (active || navBusy) && !collapsed ? "opacity-100" : "opacity-0"
            }`}
          />
          {navBusy ? (
            <Spinner
              size="sm"
              className="nav-icon relative z-[1] !text-[var(--sidebar-icon-active)]"
            />
          ) : showGroupIcon && GroupIcon ? (
            <GroupIcon className="nav-icon relative z-[1]" />
          ) : showIcon && Icon ? (
            <Icon className="nav-icon relative z-[1]" />
          ) : groupChild && collapsed ? (
            <span
              className="nav-icon relative z-[1] flex h-5 w-5 items-center justify-center text-[11px] font-semibold tracking-wide"
              aria-hidden
            >
              {letter}
            </span>
          ) : null}
          <span className="nav-item-label relative z-[1] overflow-hidden whitespace-nowrap">
            {item.label}
          </span>
        </Link>
      </li>
    );
  }

  return (
    <div className="h-dvh overflow-hidden text-ink">
      {mobileOpen ? (
        <button
          type="button"
          aria-label="Close menu"
          className="fixed inset-0 z-40 bg-ink/30 backdrop-blur-sm lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      ) : null}

      <aside
        className={`sidebar-shell fixed inset-y-0 left-0 z-50 flex h-dvh flex-col ${
          collapsed
            ? "is-collapsed w-[var(--sidebar-w-collapsed)]"
            : "w-[var(--sidebar-w)]"
        } ${mobileOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"}`}
      >
        <div
          className={`relative flex h-[var(--topbar-h)] w-full shrink-0 items-center border-b border-[var(--sidebar-line)] px-2 transition-all duration-300 ${
            collapsed ? "justify-center" : "justify-between gap-2.5"
          }`}
        >
          {!collapsed ? (
            <BrandLogo
              href="/"
              variant="sidebar"
              className="min-w-0 flex-1 pl-3"
            />
          ) : (
            <Link
              href="/"
              className="sidebar-brand-link interactive flex h-8 w-8 items-center justify-center rounded-lg"
              title="Console home"
              aria-label="Console home"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/brand/logo-monogram-clear.png"
                alt=""
                width={28}
                height={28}
                className="h-7 w-7 object-contain"
              />
            </Link>
          )}
          <button
            type="button"
            onClick={toggleCollapsed}
            className={`sidebar-icon-btn interactive pressable inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
              collapsed ? "lg:inline-flex" : "hidden lg:inline-flex"
            }`}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? (
              <span className="inline-flex rotate-180">
                <IconCollapse className="!h-3.5 !w-3.5" />
              </span>
            ) : (
              <IconCollapse className="!h-4 !w-4" />
            )}
          </button>
        </div>

        <nav className="sidebar-nav min-h-0 w-full flex-1 overflow-x-hidden overflow-y-auto overscroll-contain px-2 pb-4 pt-1">
          {visibleEntries.map((entry) => {
            if (entry.kind === "divider") {
              return collapsed ? (
                <div
                  key={entry.id}
                  className="sidebar-divider mx-auto my-2 h-px w-5"
                />
              ) : (
                <div
                  key={entry.id}
                  className="sidebar-divider my-3 border-t"
                />
              );
            }

            if (entry.kind === "link") {
              return (
                <ul key={entry.item.href} className="mb-0.5 space-y-0.5">
                  {renderNavLink(entry.item)}
                </ul>
              );
            }

            const { group } = entry;
            const GroupIcon = group.icon;
            const groupOpen = collapsed || isGroupOpen(group.id, group.items);
            const groupActive = groupHasActive(group.items);

            return (
              <div key={group.id} className="mb-0.5">
                {!collapsed ? (
                  <button
                    type="button"
                    className={`sidebar-group-header nav-item group relative mb-0.5 flex h-9 w-full items-center gap-2.5 rounded-xl px-2.5 pl-3 text-[13px] font-medium ${
                      groupActive ? "is-active" : ""
                    }`}
                    onClick={() => toggleGroup(group.id, group.items)}
                    aria-expanded={groupOpen}
                  >
                    <GroupIcon className="nav-icon relative z-[1]" />
                    <span className="nav-item-label relative z-[1] flex-1 overflow-hidden whitespace-nowrap text-left">
                      {group.label}
                    </span>
                    <IconExpand
                      className={`nav-chevron !h-3 !w-3 shrink-0 transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] ${
                        groupOpen ? "rotate-90" : ""
                      }`}
                    />
                  </button>
                ) : (
                  <div className="sidebar-divider mx-auto mb-1 mt-1 h-px w-5 first:mt-0" />
                )}
                <div
                  className={`sidebar-group-body ${
                    collapsed || groupOpen ? "is-open" : ""
                  }`}
                >
                  <ul className="space-y-0.5">
                    {group.items.map((item, ii) =>
                      renderNavLink(item, {
                        groupChild: true,
                        delay: ii,
                        groupIcon: GroupIcon,
                      }),
                    )}
                  </ul>
                </div>
              </div>
            );
          })}
        </nav>
      </aside>

      <div
        className={`relative z-0 flex h-dvh min-w-0 flex-col ${
          collapsed
            ? "lg:pl-[var(--sidebar-w-collapsed)]"
            : "lg:pl-[var(--sidebar-w)]"
        } transition-[padding] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]`}
      >
        <header className="console-topbar flex shrink-0 items-center justify-between gap-3 px-3 sm:px-5">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <button
              type="button"
              className="interactive pressable inline-flex items-center gap-1.5 rounded-[8px] border border-line bg-surface-solid px-2.5 py-1.5 text-xs font-medium text-ink-soft transition hover:bg-paper-deep hover:text-ink lg:hidden"
              onClick={() => setMobileOpen(true)}
            >
              Menu
            </button>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-ink">{title}</p>
              <p className="hidden truncate text-[11px] text-muted sm:block">
                Staff console
              </p>
            </div>
          </div>

          <div className="relative hidden min-w-[12rem] max-w-xs flex-1 md:block lg:max-w-sm">
            <div className="search-field !max-w-none">
              <IconSearch className="search-field-icon !left-2.5 !h-3.5 !w-3.5" />
              <input
                className="search-field-input"
                placeholder="Jump to…"
                value={navQuery}
                onChange={(e) => setNavQuery(e.target.value)}
                aria-label="Jump to page"
              />
              {navQuery ? (
                <button
                  type="button"
                  className="search-field-clear"
                  onClick={() => setNavQuery("")}
                  aria-label="Clear"
                >
                  ×
                </button>
              ) : null}
            </div>
            {searchHits.length > 0 ? (
              <ul className="user-menu !absolute !left-0 !right-0 !top-[calc(100%+6px)] !min-w-0 p-1">
                {searchHits.map((hit) => {
                  const busy = isPendingHref(hrefPath(hit.href));
                  return (
                    <li key={hit.href}>
                      <Link
                        href={hit.href}
                        className="flex items-center gap-2"
                        aria-busy={busy || undefined}
                        onClick={() => setNavQuery("")}
                      >
                        {busy ? (
                          <Spinner size="sm" className="!text-[var(--accent)]" />
                        ) : hit.icon ? (
                          <hit.icon className="!h-4 !w-4 text-muted" />
                        ) : (
                          <span className="inline-flex h-4 w-4 items-center justify-center text-[10px] font-semibold text-muted">
                            {hit.label.charAt(0)}
                          </span>
                        )}
                        {hit.label}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <span className="glass-chip hidden items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium text-ink-soft sm:inline-flex">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  isProdEnv ? "bg-olive" : "bg-gold"
                }`}
              />
              {isProdEnv ? "Production" : "Development"}
              {authMode === "cognito" ? (
                <span className="text-muted">· Cognito</span>
              ) : (
                <span className="text-muted">· Mock</span>
              )}
            </span>

            <div className="relative" ref={notifyRef}>
              <Tooltip content="Notifications">
                <button
                  type="button"
                  className="interactive pressable relative inline-flex h-9 w-9 items-center justify-center rounded-[8px] border border-line bg-surface-solid text-ink-soft hover:bg-paper-deep hover:text-ink"
                  aria-label="Notifications"
                  aria-expanded={notifyOpen}
                  onClick={() => {
                    setNotifyOpen((v) => !v);
                    setUserMenuOpen(false);
                  }}
                >
                  <IconBell className="!h-4 !w-4" />
                  {alerts.some((a) =>
                    !a.id.startsWith("live-") ? !a.readAt : true,
                  ) ? (
                    <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-[var(--danger)]" />
                  ) : null}
                </button>
              </Tooltip>
              {notifyOpen ? (
                <div className="user-menu !min-w-[18rem]" role="menu">
                  <p className="px-2.5 py-2 text-[11px] font-medium uppercase tracking-wider text-muted">
                    Needs attention
                  </p>
                  {alerts.length === 0 ? (
                    <p className="px-2.5 pb-3 text-xs text-muted">
                      No operational alerts right now.
                    </p>
                  ) : (
                    alerts.map((a) => (
                      <Link
                        key={a.id}
                        href={a.href}
                        role="menuitem"
                        onClick={() => setNotifyOpen(false)}
                        className="!items-start !flex-col !gap-0.5"
                      >
                        <span className="font-medium text-ink">{a.label}</span>
                        <span className="text-[11px] font-normal text-muted">
                          {a.detail}
                        </span>
                      </Link>
                    ))
                  )}
                </div>
              ) : null}
            </div>

            <div className="relative" ref={userMenuRef}>
              <button
                type="button"
                className="interactive pressable inline-flex h-9 items-center gap-2 rounded-[8px] border border-line bg-surface-solid pl-1.5 pr-2.5 text-left hover:bg-paper-deep"
                onClick={() => {
                  setUserMenuOpen((v) => !v);
                  setNotifyOpen(false);
                }}
                aria-expanded={userMenuOpen}
                aria-haspopup="menu"
              >
                <span className="avatar-chip h-6 w-6 text-[10px] font-semibold uppercase">
                  {(user.name || user.email || "?").trim().charAt(0)}
                </span>
                <span className="hidden max-w-[7rem] truncate text-xs font-medium text-ink md:inline">
                  {user.name}
                </span>
              </button>
              {userMenuOpen ? (
                <div className="user-menu" role="menu">
                  <div className="border-b border-line px-2.5 py-2.5">
                    <p className="truncate text-xs font-medium text-ink">
                      {user.name}
                    </p>
                    <p className="truncate text-[11px] text-muted">
                      {user.email}
                    </p>
                    <p className="mt-0.5 text-[10px] font-medium uppercase tracking-wider text-[var(--accent)]">
                      {displayStaffRole(user)}
                    </p>
                  </div>
                  <Link href="/profile" role="menuitem" className="!gap-0">
                    Profile
                  </Link>
                  {canSeeSettings(user) ? (
                    <Link
                      href={
                        canPermission(user, "settings.store")
                          ? ROUTES.settingsGeneral
                          : ROUTES.access
                      }
                      role="menuitem"
                      className="!gap-0"
                    >
                      Settings
                    </Link>
                  ) : null}
                  <button type="button" role="menuitem" className="!gap-0" onClick={() => void onSignOut()}>
                    Sign out
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        </header>

        <main className="console-scroll relative min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5 lg:p-6">
          <div
            className={`console-page ${
              !pending || isPendingHref(pathname) ? "page-enter" : ""
            }`}
            key={pathname}
          >
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}

export function ConsoleShell({ children }: { children: React.ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="flex h-dvh items-center justify-center">
          <BrandLoader label="Opening console" />
        </div>
      }
    >
      <ConsoleShellInner>{children}</ConsoleShellInner>
    </Suspense>
  );
}
