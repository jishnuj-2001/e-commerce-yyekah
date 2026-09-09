"use client";

import { useCallback } from "react";
import { useAuthStore } from "@/store/auth";
import { peekLoginNotice, useUiStore } from "@/store/ui";

/**
 * Account routes are sensitive, so when signed out we should open the login modal
 * and avoid running any user-data API calls.
 */
export function useRequireAccount() {
  const ready = useAuthStore((s) => s.ready);
  const isLoggedIn = useAuthStore((s) => s.isLoggedIn);
  const openLogin = useUiStore((s) => s.openLogin);

  return useCallback(() => {
    if (!ready) return false;
    if (isLoggedIn()) return true;
    if (peekLoginNotice()) return false;
    openLogin("account");
    return false;
  }, [ready, isLoggedIn, openLogin]);
}

