"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { AccountSidebarSkeleton } from "@/components/skeletons";
import { useAuthStore } from "@/store/auth";

const ITEMS = [
  { id: "orders", label: "Orders" },
  { id: "profile", label: "Profile" },
  { id: "support", label: "Tickets" },
] as const;

export default function AccountSidebar() {
  const pathname = usePathname();
  const params = useSearchParams();
  const rawTab = params.get("tab") || "orders";
  const tab = rawTab === "addresses" ? "profile" : rawTab;
  const { user, isLoggedIn, ready } = useAuthStore();

  const onOrderDetail = pathname.includes("/account/orders/");
  const first =
    user?.name?.trim().split(/\s+/)[0] ||
    user?.email?.split("@")[0] ||
    "there";

  if (!ready) return <AccountSidebarSkeleton />;
  if (!isLoggedIn() || !user) return null;

  return (
    <div className="lg:sticky lg:top-28">
      {/* Desktop identity */}
      <div className="mb-8 hidden lg:block">
        <p className="text-[10px] font-medium uppercase tracking-[0.22em] text-ink/40">
          Account
        </p>
        <p className="mt-3 font-serif text-3xl tracking-tight text-ink">
          Hello, {first}
        </p>
        {user.email || user.phone ? (
          <p className="mt-2 truncate text-sm text-ink/45">
            {user.email || user.phone}
          </p>
        ) : null}
      </div>

      {/* Mobile: sticky text tabs */}
      <nav
        className="sticky top-16 z-30 -mx-4 mb-8 border-b border-ink/10 bg-paper/95 px-4 backdrop-blur-sm lg:static lg:mx-0 lg:mb-0 lg:border-0 lg:bg-transparent lg:px-0 lg:backdrop-blur-none"
        aria-label="Account"
      >
        <ul className="flex gap-0 overflow-x-auto lg:flex-col lg:gap-1">
          {ITEMS.map((item) => {
            const href = `/account?tab=${item.id}`;
            const active =
              !onOrderDetail && pathname === "/account" && tab === item.id;
            return (
              <li key={item.id} className="shrink-0 lg:w-full">
                <Link
                  href={href}
                  className={`relative block px-3 py-3.5 text-[11px] font-medium uppercase tracking-[0.18em] transition lg:px-0 lg:py-2.5 lg:text-[12px] ${
                    active ? "text-ink" : "text-ink/40 hover:text-ink/70"
                  }`}
                >
                  {item.label}
                  {active ? (
                    <span
                      className="absolute inset-x-3 bottom-0 h-px bg-ink lg:inset-x-auto lg:bottom-auto lg:left-0 lg:top-1/2 lg:h-3 lg:w-px lg:-translate-y-1/2"
                      aria-hidden
                    />
                  ) : null}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
