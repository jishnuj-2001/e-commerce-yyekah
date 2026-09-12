"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { ROUTE_PROGRESS_BAR_ONLY_ATTR } from "@/components/loader";
import { PolicyDataProvider } from "@/components/policy-data";
import PolicyView from "@/app/policies/[slug]/policy-view";
import { POLICY_NAV } from "@/lib/policy-nav";

function pathPolicySlug(pathname: string) {
  const last = pathname.split("/").filter(Boolean).pop() || "returns";
  return last === "policies" ? "returns" : last;
}

function PolicySidebar() {
  const pathname = usePathname();
  const pathSlug = pathPolicySlug(pathname);
  const [clickedSlug, setClickedSlug] = useState<string | null>(null);

  useEffect(() => {
    setClickedSlug(null);
  }, [pathSlug]);

  const activeSlug = clickedSlug ?? pathSlug;

  return (
    <div className="lg:sticky lg:top-28">
      <div className="mb-5 hidden account-glass-rail p-5 lg:mb-6 lg:block">
        <p className="text-[10px] font-medium uppercase tracking-[0.22em] text-ink/40">
          Legal
        </p>
        <p className="mt-3 font-serif text-3xl tracking-tight text-ink">
          Policies
        </p>
      </div>

      <nav
        className="account-glass-tabs sticky top-16 z-30 -mx-4 mb-6 lg:static lg:mx-0 lg:mb-0 lg:overflow-hidden"
        aria-label="Policies"
      >
        <ul className="grid grid-cols-6 lg:flex lg:flex-col lg:gap-0.5 lg:p-1.5">
          {POLICY_NAV.map((item) => {
            const active = activeSlug === item.slug;
            return (
              <li key={item.slug} className="min-w-0 lg:w-full">
                <Link
                  href={`/policies/${item.slug}`}
                  scroll={false}
                  onClick={() => setClickedSlug(item.slug)}
                  className={`account-tab-link ${active ? "is-active" : ""}`}
                  aria-current={active ? "page" : undefined}
                  aria-label={item.title}
                  {...{ [ROUTE_PROGRESS_BAR_ONLY_ATTR]: "" }}
                >
                  <item.Icon className="lg:hidden" />
                  <span className="hidden lg:inline">{item.tab}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}

export default function PolicyShell({ children }: { children: ReactNode }) {
  return (
    <PolicyDataProvider>
      <div className="account-shell min-h-[70vh]">
        <div className="mx-auto max-w-[1200px] px-4 py-5 sm:px-6 sm:py-10 md:px-10 lg:py-14">
          <div className="lg:grid lg:grid-cols-[minmax(0,15rem)_minmax(0,1fr)] lg:gap-10 xl:grid-cols-[minmax(0,17rem)_minmax(0,1fr)] xl:gap-12">
            <PolicySidebar />
            <div className="min-w-0 space-y-4">
              <PolicyView />
              {children}
            </div>
          </div>
        </div>
      </div>
    </PolicyDataProvider>
  );
}
