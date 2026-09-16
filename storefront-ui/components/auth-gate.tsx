"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuthStore } from "@/store/auth";
import { peekLoginNotice, useUiStore, type LoginNotice } from "@/store/ui";

export default function AuthGate({
  title = "Sign in",
  description,
  notice = null,
}: {
  title?: string;
  description: string;
  notice?: LoginNotice;
}) {
  const ready = useAuthStore((s) => s.ready);
  const userId = useAuthStore((s) => s.user?.id);
  const openLogin = useUiStore((s) => s.openLogin);
  const setPendingAfterLogin = useUiStore((s) => s.setPendingAfterLogin);
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (!ready) return;
    if (userId) return;
    if (peekLoginNotice()) return;
    const search = typeof window !== "undefined" ? window.location.search : "";
    const next = `${pathname}${search}`;
    if (!useUiStore.getState().pendingAfterLogin) {
      setPendingAfterLogin(() => {
        router.replace(next);
      });
    }
    openLogin(notice);
  }, [
    ready,
    userId,
    openLogin,
    notice,
    pathname,
    router,
    setPendingAfterLogin,
  ]);

  return (
    <div className="flex min-h-[70vh] w-full items-center justify-center px-4 py-16 text-center">
      <div className="max-w-md">
        <h1 className="font-serif text-3xl tracking-tight text-ink">{title}</h1>
        <p className="mx-auto mt-3 max-w-sm text-sm leading-relaxed text-ink/50">
          {description}
        </p>
        <button
          type="button"
          className="cta-link mt-8"
          onClick={() => openLogin(notice)}
        >
          Continue
        </button>
      </div>
    </div>
  );
}
