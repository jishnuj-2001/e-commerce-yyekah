"use client";

import { useAuthStore } from "@/store/auth";
import { useUiStore } from "@/store/ui";
import { toast } from "@/components/toast-host";

/** Returns true if logged in; otherwise opens login and returns false. */
export function useRequireAuth() {
  const isLoggedIn = useAuthStore((s) => s.isLoggedIn);
  const ready = useAuthStore((s) => s.ready);
  const openLogin = useUiStore((s) => s.openLogin);

  return () => {
    if (!ready) {
      toast("One moment…");
      return false;
    }
    if (isLoggedIn()) return true;
    openLogin();
    toast("Sign in to save your bag and wishlist");
    return false;
  };
}
