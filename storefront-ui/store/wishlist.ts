"use client";

import { create } from "zustand";
import { scheduleWishlistSync } from "@/lib/saved-items-sync";
import { Product } from "@/types";

interface WishlistStore {
  ids: string[];
  products: Product[];
  _hasHydrated: boolean;
  setHasHydrated: (v: boolean) => void;
  replaceFromServer: (products: Product[]) => void;
  toggle: (product: Product) => void;
  remove: (id: string) => void;
  has: (id: string) => boolean;
  count: () => number;
  clear: () => void;
  clearLocal: () => void;
}

export const useWishlistStore = create<WishlistStore>()((set, get) => ({
  ids: [],
  products: [],
  /** False until guest clear or server wishlist load finishes — avoids empty-flash. */
  _hasHydrated: false,
  setHasHydrated: (v) => set({ _hasHydrated: v }),

  replaceFromServer: (products) =>
    set({
      ids: products.map((p) => p.id),
      products,
      _hasHydrated: true,
    }),

  toggle: (product) => {
    const has = get().ids.includes(product.id);
    if (has) {
      set({
        ids: get().ids.filter((id) => id !== product.id),
        products: get().products.filter((p) => p.id !== product.id),
      });
    } else {
      set({
        ids: [...get().ids, product.id],
        products: [...get().products.filter((p) => p.id !== product.id), product],
      });
    }
    scheduleWishlistSync();
  },

  remove: (id) => {
    set({
      ids: get().ids.filter((x) => x !== id),
      products: get().products.filter((p) => p.id !== id),
    });
    scheduleWishlistSync();
  },

  has: (id) => get().ids.includes(id),
  count: () => get().ids.length,

  clear: () => {
    set({ ids: [], products: [] });
    scheduleWishlistSync();
  },

  clearLocal: () => set({ ids: [], products: [], _hasHydrated: true }),
}));
