"use client";

import { useAuthStore } from "@/store/auth";
import { useUiStore } from "@/store/ui";
import { toast } from "@/components/toast-host";

/**
 * If logged in, runs `action` and returns true.
 * If auth is still hydrating, waits then continues (no dead toast).
 * If signed out, closes bag, opens login, queues `action` for after OTP.
 */
export function useRequireAuth() {
  const openLogin = useUiStore((s) => s.openLogin);
  const closeBag = useUiStore((s) => s.closeBag);
  const setPendingAfterLogin = useUiStore((s) => s.setPendingAfterLogin);

  return (action?: () => void) => {
    const proceed = () => {
      const { ready, isLoggedIn } = useAuthStore.getState();
      if (!ready) return false;
      if (isLoggedIn()) {
        action?.();
        return true;
      }
      if (action) setPendingAfterLogin(action);
      closeBag();
      openLogin();
      toast("Sign in to continue");
      return false;
    };

    if (!useAuthStore.getState().ready) {
      const unsub = useAuthStore.subscribe((s) => {
        if (!s.ready) return;
        unsub();
        proceed();
      });
      return false;
    }

    return proceed();
  };
}
