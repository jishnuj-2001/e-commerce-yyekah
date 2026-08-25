import { create } from "zustand";

type PendingAfterLogin = (() => void) | null;

interface UiStore {
  loginOpen: boolean;
  searchOpen: boolean;
  mobileNav: boolean;
  coupon: string | null;
  pendingAfterLogin: PendingAfterLogin;
  openLogin: () => void;
  closeLogin: () => void;
  setPendingAfterLogin: (fn: PendingAfterLogin) => void;
  /** Close login and run any queued action from before sign-in. */
  completeLogin: () => void;
  setSearchOpen: (v: boolean) => void;
  setMobileNav: (v: boolean) => void;
  applyCoupon: (code: string | null) => void;
}

export const useUiStore = create<UiStore>((set, get) => ({
  loginOpen: false,
  searchOpen: false,
  mobileNav: false,
  coupon: null,
  pendingAfterLogin: null,
  openLogin: () => set({ loginOpen: true }),
  closeLogin: () => set({ loginOpen: false, pendingAfterLogin: null }),
  setPendingAfterLogin: (pendingAfterLogin) => set({ pendingAfterLogin }),
  completeLogin: () => {
    const action = get().pendingAfterLogin;
    set({ loginOpen: false, pendingAfterLogin: null });
    // Defer so auth store is settled and modal unmount side-effects finish.
    if (action) queueMicrotask(() => action());
  },
  setSearchOpen: (searchOpen) => set({ searchOpen }),
  setMobileNav: (mobileNav) => set({ mobileNav }),
  applyCoupon: (code) =>
    set({ coupon: code ? code.toUpperCase() : null }),
}));
