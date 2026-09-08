"use client";

import { useEffect } from "react";
import { useAuthStore } from "@/store/auth";
import { useRecentlyViewedStore } from "@/store/recently-viewed";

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
    function onUnauthorized() {
      useAuthStore.getState().logout();
    }
    window.addEventListener("yyekah-auth-unauthorized", onUnauthorized);
    return () => {
      window.removeEventListener("yyekah-auth-unauthorized", onUnauthorized);
    };
  }, []);

  return <>{children}</>;
}
