"use client";

import { create } from "zustand";
import {
  clearStoredAuth,
  fetchMe,
  getStoredToken,
  type CustomerProfile,
  verifyOtp,
} from "@/lib/customer-api";
import {
  clearLocalSavedItems,
  loadSavedItemsForUser,
} from "@/lib/saved-items-sync";

interface AuthStore {
  ready: boolean;
  token: string | null;
  user: CustomerProfile | null;
  hydrate: () => Promise<void>;
  loginWithOtp: (input: {
    email?: string;
    phone?: string;
    code: string;
  }) => Promise<{ isNewUser: boolean }>;
  refresh: () => Promise<void>;
  logout: () => void;
  isLoggedIn: () => boolean;
}

export const useAuthStore = create<AuthStore>((set, get) => ({
  ready: false,
  token: null,
  user: null,

  hydrate: async () => {
    const token = getStoredToken();
    if (!token) {
      clearLocalSavedItems();
      set({ ready: true, token: null, user: null });
      return;
    }
    try {
      const user = await fetchMe();
      set({ ready: true, token: getStoredToken(), user });
      await loadSavedItemsForUser().catch(() => {});
    } catch {
      clearStoredAuth();
      clearLocalSavedItems();
      set({ ready: true, token: null, user: null });
    }
  },

  loginWithOtp: async (input) => {
    const { accessToken, user, isNewUser } = await verifyOtp(input);
    const profile = await fetchMe().catch(
      () =>
        ({
          id: user.id,
          email: user.email,
          phone: user.phone,
          name: user.name,
          emailVerified: Boolean(user.email),
          phoneVerified: Boolean(user.phone),
          addresses: [],
        }) satisfies CustomerProfile,
    );
    set({ token: accessToken, user: profile, ready: true });
    await loadSavedItemsForUser().catch(() => {});
    return { isNewUser: Boolean(isNewUser) };
  },

  refresh: async () => {
    if (!get().token && !getStoredToken()) return;
    const user = await fetchMe();
    set({ token: getStoredToken(), user });
  },

  logout: () => {
    clearStoredAuth();
    clearLocalSavedItems();
    set({ token: null, user: null });
  },

  isLoggedIn: () => Boolean(get().token && get().user),
}));
