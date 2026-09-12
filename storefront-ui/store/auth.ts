"use client";

import { create } from "zustand";
import {
  clearStoredAuth,
  completeCognitoLogin,
  fetchMe,
  notifyAuthSessionExpired,
  type CustomerProfile,
  verifyOtp,
} from "@/lib/customer-api";
import {
  clearLocalSavedItems,
  loadSavedItemsForUser,
} from "@/lib/saved-items-sync";

const PROFILE_CACHE_KEY = "yyekah_customer_profile";

function readCachedProfile(): CustomerProfile | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(PROFILE_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CustomerProfile;
    if (!parsed?.id) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeCachedProfile(user: CustomerProfile | null) {
  if (typeof window === "undefined") return;
  try {
    if (!user) sessionStorage.removeItem(PROFILE_CACHE_KEY);
    else sessionStorage.setItem(PROFILE_CACHE_KEY, JSON.stringify(user));
  } catch {
    /* ignore quota */
  }
}

interface AuthStore {
  ready: boolean;
  user: CustomerProfile | null;
  hydrate: () => Promise<void>;
  loginWithOtp: (input: {
    email?: string;
    phone?: string;
    code: string;
  }) => Promise<{ isNewUser: boolean }>;
  loginWithCognito: (input: {
    idToken: string;
    refreshToken?: string;
  }) => Promise<{ isNewUser: boolean }>;
  refresh: () => Promise<void>;
  logout: () => void;
  isLoggedIn: () => boolean;
}

async function profileAfterLogin(
  user: {
    id: string;
    email: string | null;
    phone: string | null;
    name: string | null;
  },
): Promise<CustomerProfile> {
  const fallback = {
    id: user.id,
    email: user.email,
    phone: user.phone,
    name: user.name,
    emailVerified: Boolean(user.email),
    addresses: [],
  } satisfies CustomerProfile;
  try {
    return await fetchMe();
  } catch {
    await new Promise((r) => setTimeout(r, 80));
    return fetchMe().catch(() => fallback);
  }
}

export const useAuthStore = create<AuthStore>((set, get) => ({
  ready: false,
  user: null,

  hydrate: async () => {
    try {
      const user = await fetchMe();
      writeCachedProfile(user);
      set({ ready: true, user });
      await loadSavedItemsForUser().catch(() => {});
    } catch (e) {
      const status = (e as { status?: number; sessionExpired?: boolean }).status;
      const sessionExpired = Boolean(
        (e as { sessionExpired?: boolean }).sessionExpired,
      );
      // Only drop the session when refresh confirmed expiry. 403 is CSRF, not logout.
      if (status === 401 && sessionExpired) {
        const hadSession = Boolean(get().user || readCachedProfile());
        writeCachedProfile(null);
        set({ ready: true, user: null });
        if (hadSession) notifyAuthSessionExpired();
        return;
      }
      const cached = readCachedProfile();
      set({ ready: true, user: cached ?? get().user });
    }
  },

  loginWithOtp: async (input) => {
    const { user, isNewUser } = await verifyOtp(input);
    const profile = await profileAfterLogin(user);
    writeCachedProfile(profile);
    set({ user: profile, ready: true });
    await loadSavedItemsForUser().catch(() => {});
    return { isNewUser: Boolean(isNewUser) };
  },

  loginWithCognito: async (input) => {
    const { user, isNewUser } = await completeCognitoLogin(input);
    const profile = await profileAfterLogin(user);
    writeCachedProfile(profile);
    set({ user: profile, ready: true });
    await loadSavedItemsForUser().catch(() => {});
    return { isNewUser: Boolean(isNewUser) };
  },

  refresh: async () => {
    if (!get().user) return;
    try {
      const user = await fetchMe();
      writeCachedProfile(user);
      set({ user });
    } catch (e) {
      const status = (e as { status?: number; sessionExpired?: boolean }).status;
      const sessionExpired = Boolean(
        (e as { sessionExpired?: boolean }).sessionExpired,
      );
      if (status === 401 && sessionExpired) {
        writeCachedProfile(null);
        set({ user: null });
        notifyAuthSessionExpired();
        return;
      }
      /* keep last known user on CSRF / network / 5xx */
    }
  },

  logout: () => {
    clearStoredAuth();
    writeCachedProfile(null);
    clearLocalSavedItems();
    set({ user: null });
  },

  isLoggedIn: () => Boolean(get().user),
}));
