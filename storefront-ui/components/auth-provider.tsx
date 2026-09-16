"use client";

import { useEffect } from "react";
import { useAuthStore } from "@/store/auth";
import { useRecentlyViewedStore } from "@/store/recently-viewed";
import { useUiStore, consumeLoginNotice, stashLoginNotice } from "@/store/ui";
import { isAccountPath } from "@/lib/customer-api";

/** Hydrate customer session + client-only persisted stores once. */
export default function AuthProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const hydrate = useAuthStore((s) => s.hydrate);

  useEffect(() => {
    void hydrate();
    void useRecentlyViewedStore.persist.rehydrate();
  }, [hydrate]);

  useEffect(() => {
    const notice = consumeLoginNotice();
    if (notice) useUiStore.getState().openLogin(notice);
  }, []);

  useEffect(() => {
    function onUnauthorized() {
      const onAccount = isAccountPath(window.location.pathname);
      if (onAccount) {
        stashLoginNotice("session");
        useAuthStore.getState().logout();
        window.location.replace("/");
        return;
      }
      useAuthStore.getState().logout();
      window.dispatchEvent(new CustomEvent("yyekah-close-chrome"));
      useUiStore.getState().openLogin("session");
    }
    window.addEventListener("yyekah-auth-unauthorized", onUnauthorized);
    return () => {
      window.removeEventListener("yyekah-auth-unauthorized", onUnauthorized);
    };
  }, []);

  return <>{children}</>;
}
