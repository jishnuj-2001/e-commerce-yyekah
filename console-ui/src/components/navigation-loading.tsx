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

type NavLoadingCtx = {
  pending: boolean;
  start: (label?: string) => void;
};

const Ctx = createContext<NavLoadingCtx>({ pending: false, start: () => {} });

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

function NavLoadingInner({ children }: { children: React.ReactNode }) {
  const toast = useToast();
  const [pending, setPending] = useState(false);
  const startedAtRef = useRef(0);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastIdRef = useRef<number | null>(null);
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const routeKey = `${pathname}?${searchParams?.toString() ?? ""}`;

  const clearHideTimer = useCallback(() => {
    if (hideTimerRef.current) {
      clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  }, []);

  const show = useCallback(
    (label = "Loading…") => {
      clearHideTimer();
      startedAtRef.current = Date.now();
      setPending(true);
      if (toastIdRef.current != null) toast.dismiss(toastIdRef.current);
      toastIdRef.current = toast.loading(label);
    },
    [clearHideTimer, toast],
  );

  const hideAfterMinimum = useCallback(() => {
    clearHideTimer();
    const elapsed = Date.now() - startedAtRef.current;
    const remaining = Math.max(0, 320 - elapsed);
    hideTimerRef.current = setTimeout(() => {
      setPending(false);
      if (toastIdRef.current != null) {
        toast.dismiss(toastIdRef.current);
        toastIdRef.current = null;
      }
      hideTimerRef.current = null;
    }, remaining);
  }, [clearHideTimer, toast]);

  const start = useCallback(
    (label?: string) => show(label || "Loading…"),
    [show],
  );

  useEffect(() => {
    if (!pending) return;
    hideAfterMinimum();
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

      show("Opening…");
    };

    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [show]);

  const value = useMemo(() => ({ pending, start }), [pending, start]);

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
