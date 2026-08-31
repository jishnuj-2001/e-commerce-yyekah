"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/components/auth-provider";
import { BrandLogo } from "@/components/brand-logo";
import { BrandLoader } from "@/components/loader";
import { useConfirm } from "@/components/confirm-dialog";
import {
  IconAccess,
  IconAnnounce,
  IconAudit,
  IconBell,
  IconCatalog,
  IconCollapse,
  IconCustomers,
  IconDashboard,
  IconEmail,
  IconExpand,
  IconFinance,
  IconInventory,
  IconMasterData,
  IconMedia,
  IconOrders,
  IconPickPack,
  IconProfile,
  IconPromos,
  IconReviews,
  IconSearch,
  IconSettings,
  IconSignOut,
  IconStorefront,
  IconSupport,
} from "@/components/icons";
import { StaffRole, canAccess, canPermission } from "@/lib/auth";
import { consoleApi } from "@/lib/api";
import { Tooltip } from "@/components/tooltip";
import { useToast } from "@/components/toast";
import { useNavLoading } from "@/components/navigation-loading";
import { Spinner } from "@/components/loader";

type NavItem = {
  href: string;
  label: string;
  roles: StaffRole[] | "staff";
  permission?: string;
  icon: React.ComponentType<{ className?: string }>;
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
      roles: "staff",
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
          href: "/orders",
          label: "All orders",
          roles: ["OWNER", "ADMIN", "OPS", "VIEWER"],
          permission: "orders.read",
          icon: IconOrders,
        },
        {
          href: "/pick-pack",
          label: "Pick & pack",
          roles: ["OWNER", "ADMIN", "OPS"],
          permission: "pick_pack",
          icon: IconPickPack,
        },
        {
          href: "/shipping/sim",
          label: "Delivery sim",
          roles: ["OWNER", "ADMIN", "OPS"],
          permission: "pick_pack",
          icon: IconPickPack,
        },
      ],
    },
  },
  {
    kind: "group",
    group: {
      id: "products",
      label: "Products",
      icon: IconCatalog,
      items: [
        {
          href: "/catalog",
          label: "All products",
          roles: ["OWNER", "ADMIN"],
          permission: "catalog",
          icon: IconCatalog,
        },
        {
          href: "/collections",
          label: "Collections",
          roles: ["OWNER", "ADMIN"],
          permission: "catalog",
          icon: IconStorefront,
        },
        {
          href: "/models",
          label: "Models",
          roles: ["OWNER", "ADMIN"],
          permission: "catalog",
          icon: IconProfile,
        },
        {
          href: "/metaobjects",
          label: "Metaobjects",
          roles: ["OWNER", "ADMIN"],
          permission: "catalog",
          icon: IconMasterData,
        },
        {
          href: "/badges",
          label: "Badges",
          roles: ["OWNER", "ADMIN"],
          permission: "catalog",
          icon: IconAnnounce,
        },
        {
          href: "/demand",
          label: "Demand",
          roles: ["OWNER", "ADMIN", "OPS"],
          permission: "customers",
          icon: IconBell,
        },
        {
          href: "/inventory",
          label: "Inventory",
          roles: ["OWNER", "ADMIN", "OPS"],
          permission: "inventory",
          icon: IconInventory,
        },
        {
          href: "/media",
          label: "Media",
          roles: ["OWNER", "ADMIN"],
          permission: "media",
          icon: IconMedia,
        },
        {
          href: "/master-data?tab=size-charts",
          label: "Size charts",
          roles: ["OWNER", "ADMIN"],
          permission: "master_data",
          icon: IconMasterData,
        },
        {
          href: "/master-data",
          label: "Taxonomy",
          roles: ["OWNER", "ADMIN"],
          permission: "master_data",
          icon: IconMasterData,
        },
        {
          href: "/reviews",
          label: "Reviews",
          roles: ["OWNER", "ADMIN", "OPS", "VIEWER"],
          permission: "reviews",
          icon: IconReviews,
        },
      ],
    },
  },
  {
    kind: "link",
    item: {
      href: "/customers",
      label: "Customers",
      roles: ["OWNER", "ADMIN", "OPS", "VIEWER"],
      permission: "customers",
      icon: IconCustomers,
    },
  },
  {
    kind: "group",
    group: {
      id: "discounts",
      label: "Discounts",
      icon: IconPromos,
      items: [
        {
          href: "/promotions",
          label: "Coupons & sales",
          roles: ["OWNER", "ADMIN"],
          permission: "promotions",
          icon: IconPromos,
        },
        {
          href: "/announcements",
          label: "Announcements",
          roles: ["OWNER", "ADMIN"],
          permission: "announcements",
          icon: IconAnnounce,
        },
      ],
    },
  },
  {
    kind: "group",
    group: {
      id: "content",
      label: "Content",
      icon: IconStorefront,
      items: [
        {
          href: "/content",
          label: "About & banners",
          roles: ["OWNER", "ADMIN"],
          permission: "content",
          icon: IconStorefront,
        },
      ],
    },
  },
  {
    kind: "group",
    group: {
      id: "support",
      label: "Support",
      icon: IconSupport,
      items: [
        {
          href: "/support",
          label: "Tickets",
          roles: ["OWNER", "ADMIN", "OPS", "VIEWER"],
          permission: "support",
          icon: IconSupport,
        },
        {
          href: "/playbooks",
          label: "Playbooks",
          roles: ["OWNER", "ADMIN", "OPS"],
          permission: "support",
          icon: IconBell,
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
          label: "Books",
          roles: ["OWNER"],
          permission: "finance",
          icon: IconFinance,
        },
        {
          href: "/finance/refunds",
          label: "Refunds",
          roles: ["OWNER"],
          permission: "finance",
          icon: IconFinance,
        },
      ],
    },
  },
  { kind: "divider", id: "admin-footer" },
  {
    kind: "link",
    item: {
      href: "/providers",
      label: "Providers",
      roles: ["OWNER", "ADMIN", "OPS", "VIEWER"],
      permission: "email",
      icon: IconEmail,
    },
  },
  {
    kind: "link",
    item: {
      href: "/access",
      label: "Access",
      roles: ["OWNER", "ADMIN"],
      permission: "iam",
      icon: IconAccess,
    },
  },
  {
    kind: "link",
    item: {
      href: "/audit",
      label: "Audit",
      roles: ["OWNER", "ADMIN"],
      permission: "audit",
      icon: IconAudit,
    },
  },
  {
    kind: "link",
    item: {
      href: "/settings",
      label: "Settings",
      roles: ["OWNER", "ADMIN"],
      permission: "settings.store",
      icon: IconSettings,
    },
  },
];

const COLLAPSE_KEY = "yyekah-console-sidebar-collapsed";
const GROUPS_KEY = "yyekah-console-sidebar-groups";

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
  if (pathname.startsWith("/orders/")) return "Order";
  if (pathname.startsWith("/settings/")) return "Settings";
  if (pathname.startsWith("/collections")) return "Collections";
  if (pathname.startsWith("/models")) return "Models";
  if (pathname.startsWith("/badges")) return "Badges";
  if (pathname.startsWith("/demand")) return "Demand";
  return "Console";
}

function filterItem(user: NonNullable<ReturnType<typeof useAuth>["user"]>, item: NavItem) {
  return (
    canAccess(user.role, item.roles) &&
    (!item.permission || canPermission(user, item.permission))
  );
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
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  const [userMenuOpen, setUserMenuOpen] = useState(false);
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
      const raw = localStorage.getItem(GROUPS_KEY);
      if (raw) setOpenGroups(JSON.parse(raw) as Record<string, boolean>);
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
            href: "/pick-pack",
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
            href: "/support",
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
            href: "/orders?status=PENDING_PAYMENT",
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
    if (groupHasActive(items)) return true;
    const stored = openGroups[groupId];
    if (typeof stored === "boolean") return stored;
    return false;
  }

  function toggleGroup(groupId: string, items: NavItem[]) {
    setOpenGroups((prev) => {
      const hasActive = groupHasActive(items);
      const stored = prev[groupId];
      const currently =
        hasActive || (typeof stored === "boolean" ? stored : false);
      const next = { ...prev, [groupId]: !currently };
      try {
        localStorage.setItem(GROUPS_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  }

  async function onSignOut() {
    const ok = await confirm({
      title: "Sign out?",
      description: "You’ll need to sign in again to use the console.",
      confirmLabel: "Sign out",
      tone: "danger",
    });
    if (!ok) return;
    router.replace("/login");
    logout();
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
    if (pathname !== "/login") {
      return (
        <div className="login-shell">
          <div className="login-shell-bg" aria-hidden />
          <BrandLoader label="Signing out" compact />
        </div>
      );
    }
    return <>{children}</>;
  }

  if (pathname === "/login") {
    return <>{children}</>;
  }

  const title = pageTitle(pathname, searchParams, flatNav);

  function renderNavLink(item: NavItem, opts?: { child?: boolean; delay?: number }) {
    const active = item.href === activeNavHref;
    const Icon = item.icon;
    const navBusy = isPendingHref(hrefPath(item.href));
    const child = opts?.child;
    return (
      <li
        key={item.href}
        className="sidebar-nav-li"
        style={{
          transitionDelay: collapsed ? "0ms" : `${40 + (opts?.delay ?? 0) * 28}ms`,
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
              : child
                ? "gap-2.5 px-2.5 pl-9"
                : "gap-2.5 px-2.5 pl-3"
          } ${
            active || navBusy
              ? "nav-item-active"
              : "text-ink-soft hover:bg-black/[0.05] hover:text-ink"
          }`}
        >
          <span
            className={`nav-active-bar absolute left-0 top-1/2 h-4 w-[2px] -translate-y-1/2 rounded-full bg-terracotta transition-opacity duration-200 ${
              (active || navBusy) && !collapsed ? "opacity-100" : "opacity-0"
            }`}
          />
          {navBusy ? (
            <Spinner size="sm" className="relative z-[1] !text-terracotta" />
          ) : (
            <Icon
              className={`relative z-[1] transition-colors duration-200 ${
                active
                  ? "text-terracotta"
                  : "text-muted group-hover:text-ink-soft"
              } ${child && !collapsed ? "!h-3.5 !w-3.5" : ""}`}
            />
          )}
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
          className={`relative flex w-full shrink-0 items-center px-3 transition-all duration-300 ${
            collapsed ? "h-12 justify-center" : "h-[4.75rem] justify-center"
          }`}
        >
          {!collapsed ? (
            <>
              <div className="sidebar-brand-link flex min-w-0 flex-1 items-center justify-start pl-1 pr-8">
                <BrandLogo href="/" variant="sidebar" className="max-w-[11.5rem]" />
              </div>
              <button
                type="button"
                onClick={toggleCollapsed}
                className="interactive pressable absolute right-2 top-1/2 hidden h-8 w-8 -translate-y-1/2 items-center justify-center rounded-xl text-ink-soft hover:bg-black/[0.05] hover:text-ink lg:inline-flex"
                title="Collapse sidebar"
                aria-label="Collapse sidebar"
              >
                <IconCollapse className="!h-4 !w-4" />
              </button>
            </>
          ) : (
            <div className="flex flex-col items-center gap-2">
              <BrandLogo href="/" variant="mark" className="h-8 w-8" />
              <button
                type="button"
                onClick={toggleCollapsed}
                className="interactive pressable hidden h-8 w-8 items-center justify-center rounded-xl text-ink-soft hover:bg-black/[0.05] hover:text-ink lg:inline-flex"
                title="Expand sidebar"
                aria-label="Expand sidebar"
              >
                <span className="inline-flex rotate-180">
                  <IconCollapse className="!h-3.5 !w-3.5" />
                </span>
              </button>
            </div>
          )}
        </div>

        <nav className="sidebar-nav min-h-0 w-full flex-1 overflow-x-hidden overflow-y-auto overscroll-contain px-2 pb-4 pt-1">
          {visibleEntries.map((entry) => {
            if (entry.kind === "divider") {
              return collapsed ? (
                <div
                  key={entry.id}
                  className="mx-auto my-2 h-px w-5 bg-[var(--line)]"
                />
              ) : (
                <div
                  key={entry.id}
                  className="my-3 border-t border-[var(--line)]"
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
                    className={`nav-item group relative mb-0.5 flex h-9 w-full items-center gap-2.5 rounded-xl px-2.5 pl-3 text-[13px] font-medium ${
                      groupActive
                        ? "text-ink"
                        : "text-ink-soft hover:bg-black/[0.05] hover:text-ink"
                    }`}
                    onClick={() => toggleGroup(group.id, group.items)}
                    aria-expanded={groupOpen}
                  >
                    <GroupIcon
                      className={`relative z-[1] ${
                        groupActive ? "text-terracotta" : "text-muted"
                      }`}
                    />
                    <span className="nav-item-label relative z-[1] flex-1 overflow-hidden whitespace-nowrap text-left">
                      {group.label}
                    </span>
                    <IconExpand
                      className={`!h-3 !w-3 shrink-0 text-muted transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] ${
                        groupOpen ? "rotate-90" : ""
                      }`}
                    />
                  </button>
                ) : (
                  <div className="mx-auto mb-1 mt-1 h-px w-5 bg-[var(--line)] first:mt-0" />
                )}
                <div
                  className={`sidebar-group-body ${
                    collapsed || groupOpen ? "is-open" : ""
                  }`}
                >
                  <ul className="space-y-0.5">
                    {group.items.map((item, ii) =>
                      renderNavLink(item, { child: !collapsed, delay: ii }),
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
              className="interactive pressable inline-flex items-center gap-1.5 rounded-xl bg-[rgba(148,163,184,0.16)] px-2.5 py-1.5 text-xs font-medium text-ink-soft shadow-sm backdrop-blur-md transition hover:text-ink lg:hidden"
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
                          <Spinner size="sm" className="!text-terracotta" />
                        ) : (
                          <hit.icon className="!h-4 !w-4 text-muted" />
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
                  className="interactive pressable relative inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[rgba(148,163,184,0.16)] text-ink-soft shadow-sm backdrop-blur-md hover:text-ink"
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
                className="interactive pressable inline-flex h-9 items-center gap-2 rounded-xl bg-[rgba(148,163,184,0.16)] pl-1.5 pr-2.5 text-left shadow-sm backdrop-blur-md"
                onClick={() => {
                  setUserMenuOpen((v) => !v);
                  setNotifyOpen(false);
                }}
                aria-expanded={userMenuOpen}
                aria-haspopup="menu"
              >
                <span className="avatar-chip h-6 w-6">
                  <IconProfile className="!h-3.5 !w-3.5" />
                </span>
                <span className="hidden max-w-[7rem] truncate text-xs font-medium text-ink md:inline">
                  {user.name}
                </span>
              </button>
              {userMenuOpen ? (
                <div className="user-menu" role="menu">
                  <div className="border-b border-line px-2.5 py-2">
                    <p className="truncate text-xs font-medium text-ink">
                      {user.name}
                    </p>
                    <p className="truncate text-[11px] text-muted">
                      {user.email}
                    </p>
                    <p className="mt-0.5 text-[10px] font-medium uppercase tracking-wider text-terracotta">
                      {user.role}
                    </p>
                  </div>
                  <Link href="/profile" role="menuitem">
                    <IconProfile className="!h-4 !w-4" />
                    Profile
                  </Link>
                  {canAccess(user.role, ["OWNER", "ADMIN"]) ? (
                    <Link href="/settings" role="menuitem">
                      <IconSettings className="!h-4 !w-4" />
                      Settings
                    </Link>
                  ) : null}
                  <button type="button" role="menuitem" onClick={() => void onSignOut()}>
                    <IconSignOut className="!h-4 !w-4" />
                    Sign out
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        </header>

        <main className="console-scroll relative min-h-0 flex-1 overflow-y-auto overscroll-contain p-3 sm:p-5 lg:p-6 xl:p-8">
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
