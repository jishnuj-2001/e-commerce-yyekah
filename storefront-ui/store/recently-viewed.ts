"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { Product } from "@/types";

const MAX = 8;

type RecentItem = Pick<
  Product,
  "id" | "name" | "price" | "images" | "compareAtPrice" | "badge"
>;

interface RecentlyViewedStore {
  items: RecentItem[];
  _hasHydrated: boolean;
  setHasHydrated: (v: boolean) => void;
  track: (product: Product) => void;
}

export const useRecentlyViewedStore = create<RecentlyViewedStore>()(
  persist(
    (set, get) => ({
      items: [],
      _hasHydrated: false,
      setHasHydrated: (v) => set({ _hasHydrated: v }),
      track: (product) => {
        const entry: RecentItem = {
          id: product.id,
          name: product.name,
          price: product.price,
          images: product.images.slice(0, 1),
          compareAtPrice: product.compareAtPrice,
          badge: product.badge,
        };
        const rest = get().items.filter((i) => i.id !== product.id);
        set({ items: [entry, ...rest].slice(0, MAX) });
      },
    }),
    {
      name: "yyekah-recently-viewed",
      skipHydration: true,
      partialize: (s) => ({ items: s.items }),
      onRehydrateStorage: () => (state) => {
        state?.setHasHydrated(true);
      },
    },
  ),
);
