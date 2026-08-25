"use client";

import { useAuthStore } from "@/store/auth";
import { useUiStore } from "@/store/ui";
import { toast } from "@/components/toast-host";

/**
 * Returns a helper: if logged in, runs `action` (when provided) and returns true.
 * If signed out, queues `action` for after OTP success, opens login, returns false.
 */
export function useRequireAuth() {
  const isLoggedIn = useAuthStore((s) => s.isLoggedIn);
  const ready = useAuthStore((s) => s.ready);
  const openLogin = useUiStore((s) => s.openLogin);
  const setPendingAfterLogin = useUiStore((s) => s.setPendingAfterLogin);

  return (action?: () => void) => {
    if (!ready) {
      toast("One moment…");
      return false;
    }
    if (isLoggedIn()) {
      action?.();
      return true;
    }
    if (action) setPendingAfterLogin(action);
    openLogin();
    toast("Sign in to save your bag and wishlist");
    return false;
  };
}
