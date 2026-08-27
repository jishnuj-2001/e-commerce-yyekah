"use client";

import { Suspense, useEffect } from "react";
import { usePathname } from "next/navigation";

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

  useEffect(() => {
    if ("scrollRestoration" in history) {
      history.scrollRestoration = "manual";
    }
    scrollWindowToTop();
  }, [pathname]);

  return (
    <div key={pathname} className="page-shell page-enter">
      {children}
    </div>
  );
}

/** Soft enter animation when the route changes; always land at top of page. */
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
