"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  Suspense,
} from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { useToast } from "@/components/toast";

type StartOpts = {
  /** Destination path (+ search) — drives sidebar button spinner. */
  href?: string;
  /** Optional toast (login / rare full-screen waits). */
  label?: string;
  toast?: boolean;
};

type NavLoadingCtx = {
  pending: boolean;
  pendingHref: string | null;
  /** Monotonic id — bumps on each start so page-enter can skip superseded navs. */
  navSeq: number;
  start: (opts?: string | StartOpts) => void;
  isPendingHref: (href: string) => boolean;
};

const Ctx = createContext<NavLoadingCtx>({
  pending: false,
  pendingHref: null,
  navSeq: 0,
  start: () => {},
  isPendingHref: () => false,
});

export function useNavLoading() {
  return useContext(Ctx);
}

function isInternalHref(href: string) {
  if (
    !href ||
    href.startsWith("#") ||
    href.startsWith("mailto:") ||
    href.startsWith("tel:")
  ) {
    return false;
  }
  if (href.startsWith("http://") || href.startsWith("https://")) {
    try {
      return new URL(href).origin === window.location.origin;
    } catch {
      return false;
    }
  }
  return href.startsWith("/");
}

function pathFromHref(href: string) {
  try {
    const url = href.startsWith("http")
      ? new URL(href)
      : new URL(href, window.location.origin);
    return `${url.pathname}${url.search}`;
  } catch {
    return href;
  }
}

function hrefMatchesPending(itemHref: string, pendingHref: string | null) {
  if (!pendingHref) return false;
  try {
    const pending = new URL(pendingHref, "http://local");
    const item = new URL(itemHref, "http://local");
    if (item.pathname === "/") {
      return pending.pathname === "/";
    }
    return (
      pending.pathname === item.pathname ||
      pending.pathname.startsWith(`${item.pathname}/`)
    );
  } catch {
    return pendingHref === itemHref;
  }
}

function NavLoadingInner({ children }: { children: React.ReactNode }) {
  const toast = useToast();
  const [pending, setPending] = useState(false);
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const [navSeq, setNavSeq] = useState(0);
  const startedAtRef = useRef(0);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastIdRef = useRef<number | null>(null);
  const pendingHrefRef = useRef<string | null>(null);
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const routeKey = `${pathname}?${searchParams?.toString() ?? ""}`;

  const clearHideTimer = useCallback(() => {
    if (hideTimerRef.current) {
      clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  }, []);

  const dismissToast = useCallback(() => {
    if (toastIdRef.current != null) {
      toast.dismiss(toastIdRef.current);
      toastIdRef.current = null;
    }
  }, [toast]);

  const clearPending = useCallback(() => {
    setPending(false);
    setPendingHref(null);
    pendingHrefRef.current = null;
    dismissToast();
  }, [dismissToast]);

  const start = useCallback(
    (opts?: string | StartOpts) => {
      clearHideTimer();
      startedAtRef.current = Date.now();
      setNavSeq((n) => n + 1);
      setPending(true);

      // Legacy: start("Opening…") → toast only (login)
      if (typeof opts === "string") {
        setPendingHref(null);
        pendingHrefRef.current = null;
        dismissToast();
        toastIdRef.current = toast.loading(opts);
        return;
      }

      const href = opts?.href ? pathFromHref(opts.href) : null;
      setPendingHref(href);
      pendingHrefRef.current = href;

      // New click cancels any prior toast / supersedes previous destination
      dismissToast();
      if (opts?.toast) {
        toastIdRef.current = toast.loading(opts.label || "Loading…");
      }
    },
    [clearHideTimer, dismissToast, toast],
  );

  const hideAfterMinimum = useCallback(() => {
    clearHideTimer();
    const elapsed = Date.now() - startedAtRef.current;
    const remaining = Math.max(0, 220 - elapsed);
    hideTimerRef.current = setTimeout(() => {
      clearPending();
      hideTimerRef.current = null;
    }, remaining);
  }, [clearHideTimer, clearPending]);

  // Route settled — clear when we land on the pending destination (or toast-only wait)
  useEffect(() => {
    if (!pending) return;
    const waiting = pendingHrefRef.current;
    if (!waiting) {
      hideAfterMinimum();
      return;
    }
    try {
      const w = new URL(waiting, "http://local");
      if (w.pathname === pathname) {
        hideAfterMinimum();
      }
      // Still waiting on a different href (user clicked another nav item) — keep spinner there
    } catch {
      hideAfterMinimum();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeKey]);

  useEffect(() => () => clearHideTimer(), [clearHideTimer]);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented) return;
      if (event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
        return;

      const anchor = (event.target as Element | null)?.closest?.("a");
      if (!anchor) return;
      if (anchor.hasAttribute("download")) return;
      if (anchor.getAttribute("target") === "_blank") return;

      const href = anchor.getAttribute("href");
      if (!href || !isInternalHref(href)) return;

      const next = pathFromHref(href);
      const current = `${window.location.pathname}${window.location.search}`;
      if (next === current) return;

      // Sidebar / in-app links: button spinner only — no top toast
      start({ href: next });
    };

    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [start]);

  const isPendingHref = useCallback(
    (href: string) => hrefMatchesPending(href, pendingHref),
    [pendingHref],
  );

  const value = useMemo(
    () => ({ pending, pendingHref, navSeq, start, isPendingHref }),
    [pending, pendingHref, navSeq, start, isPendingHref],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function NavigationLoadingProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Suspense fallback={children}>
      <NavLoadingInner>{children}</NavLoadingInner>
    </Suspense>
  );
}
