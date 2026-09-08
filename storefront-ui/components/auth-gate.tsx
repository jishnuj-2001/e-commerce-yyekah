"use client";

import { useEffect } from "react";
import { useAuthStore } from "@/store/auth";
import { useUiStore } from "@/store/ui";

export default function AuthGate({
  title = "Sign in",
  description,
}: {
  title?: string;
  description: string;
}) {
  const ready = useAuthStore((s) => s.ready);
  const isLoggedIn = useAuthStore((s) => s.isLoggedIn);
  const openLogin = useUiStore((s) => s.openLogin);

  useEffect(() => {
    if (!ready) return;
    if (isLoggedIn()) return;
    openLogin();
  }, [ready, isLoggedIn, openLogin]);

  return (
    <div className="flex min-h-[70vh] w-full items-center justify-center px-4 py-16 text-center">
      <div className="max-w-md">
        <h1 className="font-serif text-3xl tracking-tight text-ink">{title}</h1>
        <p className="mx-auto mt-3 max-w-sm text-sm leading-relaxed text-ink/50">
          {description}
        </p>
        <button type="button" className="cta-link mt-8" onClick={openLogin}>
          Continue
        </button>
      </div>
    </div>
  );
}
