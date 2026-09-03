import { create } from "zustand";

type PendingAfterLogin = (() => void) | null;

interface UiStore {
  loginOpen: boolean;
  bagOpen: boolean;
  searchOpen: boolean;
  mobileNav: boolean;
  coupon: string | null;
  pendingAfterLogin: PendingAfterLogin;
  openLogin: () => void;
  closeLogin: () => void;
  openBag: () => void;
  closeBag: () => void;
  toggleBag: () => void;
  openSearch: () => void;
  closeSearch: () => void;
  setPendingAfterLogin: (fn: PendingAfterLogin) => void;
  /** Close login and run any queued action from before sign-in. */
  completeLogin: () => void;
  setSearchOpen: (v: boolean) => void;
  setMobileNav: (v: boolean) => void;
  applyCoupon: (code: string | null) => void;
}

export const useUiStore = create<UiStore>((set, get) => ({
  loginOpen: false,
  bagOpen: false,
  searchOpen: false,
  mobileNav: false,
  coupon: null,
  pendingAfterLogin: null,
  openLogin: () => set({ loginOpen: true, mobileNav: false }),
  closeLogin: () => set({ loginOpen: false, pendingAfterLogin: null }),
  openBag: () => set({ bagOpen: true, mobileNav: false }),
  closeBag: () => set({ bagOpen: false }),
  toggleBag: () =>
    set((s) => ({
      bagOpen: !s.bagOpen,
      mobileNav: s.bagOpen ? s.mobileNav : false,
    })),
  openSearch: () => set({ searchOpen: true, mobileNav: false }),
  closeSearch: () => set({ searchOpen: false }),
  setPendingAfterLogin: (pendingAfterLogin) => set({ pendingAfterLogin }),
  completeLogin: () => {
    const action = get().pendingAfterLogin;
    set({ loginOpen: false, pendingAfterLogin: null });
    // Let login drawer exit, then run queued nav (checkout, etc.).
    if (action) {
      window.setTimeout(() => action(), 320);
    }
  },
  setSearchOpen: (searchOpen) => set({ searchOpen }),
  setMobileNav: (mobileNav) => set({ mobileNav }),
  applyCoupon: (code) =>
    set({ coupon: code ? code.toUpperCase() : null }),
}));
