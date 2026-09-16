"use client";

import { Suspense, useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { ROUTE_COMMITTED_EVENT } from "@/components/loader";

function scrollWindowToTop() {
  if (typeof window === "undefined") return;
  const html = document.documentElement;
  const prev = html.style.scrollBehavior;
  html.style.scrollBehavior = "auto";
  window.scrollTo(0, 0);
  document.body.scrollTop = 0;
  html.scrollTop = 0;
  html.style.scrollBehavior = prev;
}

/** Same-shell tab routes (Account uses ?tab=; policies use /policies/[slug]). */
function pageFamilyKey(pathname: string) {
  if (pathname === "/policies" || pathname.startsWith("/policies/")) {
    return "/policies";
  }
  return pathname;
}

function PageTransitionInner({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const search = searchParams.toString();
  const familyKey = pageFamilyKey(pathname);
  const [phase, setPhase] = useState<"enter" | "idle">("enter");
  const flushTop =
    pathname === "/" ||
    /^\/collections\/[^/]+$/.test(pathname) ||
    (pathname === "/shop" && Boolean(searchParams.get("collection")));

  // Remount + enter only when leaving a page family (not policy tab slugs)
  useEffect(() => {
    if ("scrollRestoration" in history) {
      history.scrollRestoration = "manual";
    }
    scrollWindowToTop();
    setPhase("enter");
    const t = window.setTimeout(() => setPhase("idle"), 620);
    return () => window.clearTimeout(t);
  }, [familyKey]);

  useEffect(() => {
    if (familyKey !== "/policies") {
      scrollWindowToTop();
    }
    window.dispatchEvent(
      new CustomEvent(ROUTE_COMMITTED_EVENT, {
        detail: { path: pathname, search },
      }),
    );
  }, [pathname, search, familyKey]);

  return (
    <div
      key={familyKey}
      className={`page-shell page-enter min-w-0 ${
        flushTop ? "page-shell--flush-top" : ""
      } ${phase === "enter" ? "page-enter-active" : ""}`}
      data-route={familyKey}
    >
      {children}
    </div>
  );
}

/** Android-style page enter; scrolls to top on route and search changes. */
export default function PageTransition({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Suspense fallback={<div className="page-shell page-enter">{children}</div>}>
      <PageTransitionInner>{children}</PageTransitionInner>
    </Suspense>
  );
}
