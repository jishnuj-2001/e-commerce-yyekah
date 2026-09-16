"use client";

import { create } from "zustand";
import { productAvailableFor } from "@/lib/product-stock";
import { scheduleCartSync } from "@/lib/saved-items-sync";
import { CartItem, Product } from "@/types";

function availableFor(product: Product, size: string): number {
  return productAvailableFor(product, size);
}

function clampQty(desired: number, max: number): number {
  const q = Math.max(0, Math.floor(desired));
  if (!Number.isFinite(max)) return Math.max(1, q);
  return Math.min(Math.max(1, q), Math.max(0, max));
}

interface CartStore {
  items: CartItem[];
  _hasHydrated: boolean;
  setHasHydrated: (v: boolean) => void;
  replaceFromServer: (items: CartItem[]) => void;
  addItem: (
    product: Product,
    size: string,
    quantity?: number,
  ) => { ok: boolean; reason?: string };
  removeItem: (productId: string, size: string) => void;
  updateQuantity: (
    productId: string,
    size: string,
    quantity: number,
  ) => { ok: boolean; clamped?: boolean };
  syncStockFromProducts: (
    products: Product[],
    opts?: { removeMissing?: boolean },
  ) => {
    clamped: boolean;
    removed: boolean;
    priceChanged: boolean;
    removedItems: { name: string; size: string }[];
    clampedItems: { name: string; size: string; available: number }[];
  };
  clearCart: () => void;
  clearLocal: () => void;
  getTotal: () => number;
  getItemCount: () => number;
  getLineAvailable: (productId: string, size: string) => number;
}

export const useCartStore = create<CartStore>()((set, get) => ({
  items: [],
  /** False until guest clear or server cart load finishes — avoids empty-flash. */
  _hasHydrated: false,
  setHasHydrated: (v) => set({ _hasHydrated: v }),

  replaceFromServer: (items) => set({ items, _hasHydrated: true }),

  getLineAvailable: (productId, size) => {
    const item = get().items.find(
      (i) => i.productId === productId && i.size === size,
    );
    if (!item) return 0;
    return availableFor(item.product, size);
  },

  addItem: (product, size, quantity = 1) => {
    const max = availableFor(product, size);
    if (max <= 0) {
      return { ok: false, reason: "out_of_stock" };
    }
    const items = get().items;
    const existingItem = items.find(
      (item) => item.productId === product.id && item.size === size,
    );
    const current = existingItem?.quantity ?? 0;
    const room = max - current;
    if (room <= 0) {
      return { ok: false, reason: "at_max" };
    }
    const add = Math.min(Math.max(1, Math.floor(quantity)), room);

    if (existingItem) {
      set({
        items: items.map((item) =>
          item.productId === product.id && item.size === size
            ? {
                ...item,
                product: { ...product, stock: product.stock },
                quantity: item.quantity + add,
              }
            : item,
        ),
      });
    } else {
      set({
        items: [
          ...items,
          {
            productId: product.id,
            product,
            size,
            quantity: add,
          },
        ],
      });
    }
    scheduleCartSync();
    return { ok: true };
  },

  removeItem: (productId, size) => {
    set({
      items: get().items.filter(
        (item) => !(item.productId === productId && item.size === size),
      ),
    });
    scheduleCartSync();
  },

  updateQuantity: (productId, size, quantity) => {
    if (quantity <= 0) {
      get().removeItem(productId, size);
      return { ok: true };
    }
    const item = get().items.find(
      (i) => i.productId === productId && i.size === size,
    );
    if (!item) return { ok: false };
    const max = availableFor(item.product, size);
    if (max <= 0) {
      get().removeItem(productId, size);
      return { ok: true, clamped: true };
    }
    const next = clampQty(quantity, max);
    const clamped = next !== quantity && next === max;
    set({
      items: get().items.map((i) =>
        i.productId === productId && i.size === size
          ? { ...i, quantity: next }
          : i,
      ),
    });
    scheduleCartSync();
    return { ok: true, clamped };
  },

  syncStockFromProducts: (products, opts) => {
    const byId = new Map(products.map((p) => [p.id, p]));
    let clamped = false;
    let removed = false;
    let priceChanged = false;
    const removedItems: { name: string; size: string }[] = [];
    const clampedItems: { name: string; size: string; available: number }[] =
      [];
    const next: CartItem[] = [];

    for (const item of get().items) {
      const fresh = byId.get(item.productId);
      if (!fresh) {
        if (opts?.removeMissing) {
          removed = true;
          removedItems.push({
            name: item.product.name,
            size: item.size,
          });
          continue;
        }
        next.push(item);
        continue;
      }
      const stock = fresh.stock ?? {};
      const available = availableFor(fresh, item.size);
      if (available <= 0) {
        removed = true;
        removedItems.push({
          name: fresh.name || item.product.name,
          size: item.size,
        });
        continue;
      }
      const qty = Math.min(item.quantity, available);
      if (qty < item.quantity) {
        clamped = true;
        clampedItems.push({
          name: fresh.name || item.product.name,
          size: item.size,
          available,
        });
      }
      if (
        typeof fresh.price === "number" &&
        fresh.price !== item.product.price
      ) {
        priceChanged = true;
      }
      if (
        (fresh.currencyCode || "").toUpperCase() !==
        (item.product.currencyCode || "").toUpperCase()
      ) {
        priceChanged = true;
      }
      next.push({
        ...item,
        quantity: qty,
        product: {
          ...item.product,
          ...fresh,
          stock,
          images: fresh.images?.length ? fresh.images : item.product.images,
        },
      });
    }

    set({ items: next });
    if (clamped || removed || priceChanged) scheduleCartSync();
    return { clamped, removed, priceChanged, removedItems, clampedItems };
  },

  clearCart: () => {
    set({ items: [] });
    scheduleCartSync();
  },
  clearLocal: () => set({ items: [], _hasHydrated: true }),

  getTotal: () => {
    return get().items.reduce(
      (total, item) => total + item.product.price * item.quantity,
      0,
    );
  },

  getItemCount: () => {
    return get().items.reduce((count, item) => count + item.quantity, 0);
  },
}));
