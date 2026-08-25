import { create } from "zustand";

interface UiStore {
  loginOpen: boolean;
  searchOpen: boolean;
  mobileNav: boolean;
  coupon: string | null;
  openLogin: () => void;
  closeLogin: () => void;
  setSearchOpen: (v: boolean) => void;
  setMobileNav: (v: boolean) => void;
  applyCoupon: (code: string | null) => void;
}

export const useUiStore = create<UiStore>((set) => ({
  loginOpen: false,
  searchOpen: false,
  mobileNav: false,
  coupon: null,
  openLogin: () => set({ loginOpen: true }),
  closeLogin: () => set({ loginOpen: false }),
  setSearchOpen: (searchOpen) => set({ searchOpen }),
  setMobileNav: (mobileNav) => set({ mobileNav }),
  applyCoupon: (code) =>
    set({ coupon: code ? code.toUpperCase() : null }),
}));
