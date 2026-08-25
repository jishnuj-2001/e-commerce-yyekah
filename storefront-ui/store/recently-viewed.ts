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
  track: (product: Product) => void;
}

export const useRecentlyViewedStore = create<RecentlyViewedStore>()(
  persist(
    (set, get) => ({
      items: [],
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
    { name: "yyekah-recently-viewed" },
  ),
);
