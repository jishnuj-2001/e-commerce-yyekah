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

function PageTransitionInner({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const search = searchParams.toString();
  const [phase, setPhase] = useState<"enter" | "idle">("enter");
  const flushTop =
    pathname === "/" ||
    /^\/collections\/[^/]+$/.test(pathname) ||
    (pathname === "/shop" && Boolean(searchParams.get("collection")));

  // Full page remount animation on pathname only (filters keep DOM, soft scroll)
  useEffect(() => {
    if ("scrollRestoration" in history) {
      history.scrollRestoration = "manual";
    }
    scrollWindowToTop();
    setPhase("enter");
    const t = window.setTimeout(() => setPhase("idle"), 620);
    return () => window.clearTimeout(t);
  }, [pathname]);

  useEffect(() => {
    // Soft land at top when query changes (shop filters) without remount thrash
    scrollWindowToTop();
    window.dispatchEvent(
      new CustomEvent(ROUTE_COMMITTED_EVENT, {
        detail: { path: pathname, search },
      }),
    );
  }, [pathname, search]);

  return (
    <div
      key={pathname}
      className={`page-shell page-enter min-w-0 ${
        flushTop ? "page-shell--flush-top" : ""
      } ${phase === "enter" ? "page-enter-active" : ""}`}
      data-route={pathname}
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
