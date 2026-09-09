import { create } from "zustand";

type PendingAfterLogin = (() => void) | null;

export type LoginNotice = "session" | "account" | null;

export const LOGIN_NOTICE_STORAGE_KEY = "yyekah-login-notice";

export function peekLoginNotice(): LoginNotice {
  if (typeof window === "undefined") return null;
  try {
    const n = sessionStorage.getItem(LOGIN_NOTICE_STORAGE_KEY);
    if (n === "session" || n === "account") return n;
  } catch {
    /* ignore */
  }
  return null;
}

export function stashLoginNotice(notice: Exclude<LoginNotice, null>) {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.setItem(LOGIN_NOTICE_STORAGE_KEY, notice);
  } catch {
    /* ignore */
  }
}

export function consumeLoginNotice(): LoginNotice {
  const notice = peekLoginNotice();
  if (typeof window === "undefined") return notice;
  try {
    sessionStorage.removeItem(LOGIN_NOTICE_STORAGE_KEY);
  } catch {
    /* ignore */
  }
  return notice;
}

interface UiStore {
  loginOpen: boolean;
  loginNotice: LoginNotice;
  bagOpen: boolean;
  searchOpen: boolean;
  mobileNav: boolean;
  coupon: string | null;
  pendingAfterLogin: PendingAfterLogin;
  openLogin: (notice?: LoginNotice) => void;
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
  loginNotice: null,
  bagOpen: false,
  searchOpen: false,
  mobileNav: false,
  coupon: null,
  pendingAfterLogin: null,
  openLogin: (notice = null) =>
    set({
      loginOpen: true,
      loginNotice: notice,
      mobileNav: false,
      bagOpen: false,
      searchOpen: false,
    }),
  closeLogin: () =>
    set({ loginOpen: false, loginNotice: null, pendingAfterLogin: null }),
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
    set({ loginOpen: false, loginNotice: null, pendingAfterLogin: null });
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
