"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { AccountSidebarSkeleton } from "@/components/skeletons";
import { useAuthStore } from "@/store/auth";

const ITEMS: {
  id: string;
  label: string;
  /** Shorter label for the mobile icon strip. */
  shortLabel?: string;
  icon: (props: { className?: string }) => ReactNode;
}[] = [
  {
    id: "profile",
    label: "Profile",
    icon: ({ className = "" }) => (
      <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
        <path strokeLinecap="round" strokeLinejoin="round" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM4 20a8 8 0 0116 0" />
      </svg>
    ),
  },
  {
    id: "addresses",
    label: "Addresses",
    icon: ({ className = "" }) => (
      <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 21s7-4.5 7-11a7 7 0 10-14 0c0 6.5 7 11 7 11z" />
        <circle cx="12" cy="10" r="2.25" />
      </svg>
    ),
  },
  {
    id: "orders",
    label: "Order history",
    shortLabel: "Orders",
    icon: ({ className = "" }) => (
      <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
        <path strokeLinecap="round" strokeLinejoin="round" d="M9 5h6M7 8h10v11a1 1 0 01-1 1H8a1 1 0 01-1-1V8z" />
        <path strokeLinecap="round" strokeLinejoin="round" d="M9 11h6M9 14h4" />
      </svg>
    ),
  },
  {
    id: "support",
    label: "Tickets",
    icon: ({ className = "" }) => (
      <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M4 7.5A1.5 1.5 0 015.5 6h13A1.5 1.5 0 0120 7.5v2a1.75 1.75 0 100 3.5v2A1.5 1.5 0 0118.5 16.5h-13A1.5 1.5 0 014 15v-2a1.75 1.75 0 100-3.5v-2z"
        />
        <path strokeLinecap="round" strokeLinejoin="round" d="M9 9.5h4M9 12.5h6" />
      </svg>
    ),
  },
];

function patronId(userId?: string) {
  if (!userId) return "—";
  const tail = userId.replace(/\W/g, "").slice(-4).toUpperCase();
  return `#YK-${tail || "0000"}`;
}

export default function AccountSidebar() {
  const pathname = usePathname();
  const params = useSearchParams();
  const tab = params.get("tab") || "orders";
  const { user, isLoggedIn, ready } = useAuthStore();

  const onOrderDetail = pathname.includes("/account/orders/");
  const displayName = user?.name || user?.email || user?.phone || "Patron";

  if (!ready) return <AccountSidebarSkeleton />;
  if (!isLoggedIn() || !user) return null;

  return (
    <aside className="mb-6 h-fit border border-line bg-white lg:mb-0 lg:sticky lg:top-36">
      <div className="border-b border-line px-4 py-4 sm:px-5 sm:py-5">
        <p className="font-serif text-lg text-ink sm:text-xl">{displayName}</p>
        <p className="mt-1 truncate text-xs text-muted">
          Patron {patronId(user.id)}
          {user.email ? ` · ${user.email}` : user.phone ? ` · ${user.phone}` : ""}
        </p>
      </div>

      {/* Mobile: icon tabs only — sign out lives in the header menu */}
      <nav
        className="grid grid-cols-4 border-b border-line lg:hidden"
        aria-label="Account navigation"
      >
        {ITEMS.map((item) => {
          const href = `/account?tab=${item.id}`;
          const active =
            !onOrderDetail && pathname === "/account" && tab === item.id;
          const Icon = item.icon;
          return (
            <Link
              key={item.id}
              href={href}
              aria-label={item.label}
              className={`flex flex-col items-center gap-1 px-1 py-2.5 text-[10px] uppercase tracking-[0.08em] transition ${
                active
                  ? "bg-ink text-cream"
                  : "text-ink/70 hover:bg-cream-muted hover:text-ink"
              }`}
            >
              <Icon className="h-5 w-5" />
              <span className="truncate">{item.shortLabel || item.label}</span>
            </Link>
          );
        })}
      </nav>

      {/* Desktop: vertical nav — sign out lives in the account dropdown */}
      <nav className="hidden p-2 lg:block" aria-label="Account navigation">
        {ITEMS.map((item) => {
          const href = `/account?tab=${item.id}`;
          const active =
            !onOrderDetail && pathname === "/account" && tab === item.id;
          const Icon = item.icon;

          return (
            <Link
              key={item.id}
              href={href}
              className={`relative flex items-center gap-2.5 px-4 py-3 text-sm transition duration-200 ${
                active
                  ? "bg-ink text-cream"
                  : "text-ink/80 hover:bg-cream-muted hover:text-ink"
              }`}
            >
              {active && (
                <span
                  className="absolute left-0 top-0 h-full w-[3px] bg-terracotta"
                  aria-hidden
                />
              )}
              <Icon className="h-4 w-4 shrink-0 opacity-80" />
              {item.label}
            </Link>
          );
        })}
      </nav>
    </aside>
  );
}
