import type { FulfillmentPlanUnavailable } from "@/lib/checkout-api";
import { useCartStore } from "@/store/cart";

export type StockAdjustment = {
  removed: { name: string; size: string }[];
  clamped: { name: string; size: string; available: number }[];
};

export function emptyStockAdjustment(): StockAdjustment {
  return { removed: [], clamped: [] };
}

export function hasStockAdjustment(adj: StockAdjustment | null | undefined) {
  return Boolean(adj && (adj.removed.length || adj.clamped.length));
}

function lineKey(name: string, size: string) {
  return `${name.toLowerCase()}::${size.toLowerCase()}`;
}

export function mergeStockAdjustments(
  prev: StockAdjustment | null | undefined,
  next: StockAdjustment,
): StockAdjustment {
  const removed = [...(prev?.removed ?? [])];
  const clamped = [...(prev?.clamped ?? [])];
  const seenRemoved = new Set(removed.map((i) => lineKey(i.name, i.size)));
  const seenClamped = new Set(clamped.map((i) => lineKey(i.name, i.size)));
  for (const item of next.removed) {
    const k = lineKey(item.name, item.size);
    if (seenRemoved.has(k)) continue;
    seenRemoved.add(k);
    removed.push(item);
  }
  for (const item of next.clamped) {
    const k = lineKey(item.name, item.size);
    if (seenClamped.has(k)) continue;
    seenClamped.add(k);
    clamped.push(item);
  }
  return { removed, clamped };
}

export function isStockUnavailableCode(code?: string) {
  return code === "OOS" || code === "QTY_EXCEEDS_ATP";
}

/** Drop sold-out lines and clamp low stock. Leaves PIN / warehouse blocks in the bag. */
export function applyPlanStockLines(
  unavailable: FulfillmentPlanUnavailable[],
): StockAdjustment | null {
  const cart = useCartStore.getState();
  const removed: StockAdjustment["removed"] = [];
  const clamped: StockAdjustment["clamped"] = [];

  for (const line of unavailable) {
    if (!isStockUnavailableCode(line.code)) continue;
    const available = Number(line.available ?? 0);
    if (line.code === "OOS" || available <= 0) {
      cart.removeItem(line.productId, line.size);
      removed.push({ name: line.productName, size: line.size });
      continue;
    }
    cart.updateQuantity(line.productId, line.size, available);
    clamped.push({
      name: line.productName,
      size: line.size,
      available,
    });
  }

  if (!removed.length && !clamped.length) return null;
  return { removed, clamped };
}

export function adjustmentFromBagSync(result: {
  removed?: boolean;
  clamped?: boolean;
  removedItems?: { name: string; size: string }[];
  clampedItems?: { name: string; size: string; available: number }[];
}): StockAdjustment | null {
  const next: StockAdjustment = {
    removed: result.removed ? result.removedItems ?? [] : [],
    clamped: result.clamped ? result.clampedItems ?? [] : [],
  };
  if (!next.removed.length && !next.clamped.length) return null;
  return next;
}
