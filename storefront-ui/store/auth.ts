"use client";

import { create } from "zustand";
import {
  clearStoredAuth,
  fetchMe,
  type CustomerProfile,
  verifyOtp,
} from "@/lib/customer-api";
import {
  clearLocalSavedItems,
  loadSavedItemsForUser,
} from "@/lib/saved-items-sync";

interface AuthStore {
  ready: boolean;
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
  user: null,

  hydrate: async () => {
    try {
      const user = await fetchMe();
      set({ ready: true, user });
      await loadSavedItemsForUser().catch(() => {});
    } catch {
      clearStoredAuth();
      clearLocalSavedItems();
      set({ ready: true, user: null });
    }
  },

  loginWithOtp: async (input) => {
    const { user, isNewUser } = await verifyOtp(input);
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
    set({ user: profile, ready: true });
    await loadSavedItemsForUser().catch(() => {});
    return { isNewUser: Boolean(isNewUser) };
  },

  refresh: async () => {
    if (!get().user) return;
    const user = await fetchMe();
    set({ user });
  },

  logout: () => {
    clearStoredAuth();
    clearLocalSavedItems();
    set({ user: null });
  },

  isLoggedIn: () => Boolean(get().user),
}));
