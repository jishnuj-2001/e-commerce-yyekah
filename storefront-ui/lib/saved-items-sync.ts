"use client";

import {
  fetchMyCart,
  syncMyCart,
} from "@/lib/customer-api";
import { useAuthStore } from "@/store/auth";
import { useCartStore } from "@/store/cart";
import type { CartItem, Product } from "@/types";

let skipSync = false;
let cartTimer: ReturnType<typeof setTimeout> | null = null;

const LEGACY_CART_KEY = "yyekah-cart";
const LEGACY_WISHLIST_KEY = "yyekah-wishlist";

function loggedIn() {
  return Boolean(useAuthStore.getState().user);
}

export function scheduleCartSync() {
  if (skipSync || typeof window === "undefined" || !loggedIn()) return;
  if (cartTimer) clearTimeout(cartTimer);
  cartTimer = setTimeout(() => {
    const items = useCartStore.getState().items;
    void syncMyCart(
      items.map((i) => ({
        productId: i.productId,
        size: i.size,
        quantity: i.quantity,
      })),
    ).catch(() => {});
  }, 450);
}

export async function loadSavedItemsForUser() {
  if (!loggedIn()) {
    useCartStore.getState().setHasHydrated(true);
    return;
  }
  skipSync = true;
  useCartStore.getState().setHasHydrated(false);
  try {
    const cart = await fetchMyCart();
    useCartStore.getState().replaceFromServer(cart.items);
  } catch {
    useCartStore.getState().setHasHydrated(true);
  } finally {
    skipSync = false;
  }
}

export function clearLocalSavedItems() {
  skipSync = true;
  useCartStore.getState().clearLocal();
  if (typeof window !== "undefined") {
    localStorage.removeItem(LEGACY_CART_KEY);
    localStorage.removeItem(LEGACY_WISHLIST_KEY);
  }
  skipSync = false;
}

export type ServerCartLine = {
  productId: string;
  size: string;
  quantity: number;
  product: Product;
};

export function mapServerCartLines(lines: ServerCartLine[]): CartItem[] {
  return lines.map((line) => ({
    productId: line.productId,
    product: line.product,
    size: line.size,
    quantity: line.quantity,
  }));
}
