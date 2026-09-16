"use client";



import { toast } from "@/components/toast-host";

import type { BagStockSyncResult } from "@/lib/revalidate-bag-stock";



function formatRemovedItems(

  items: { name: string; size: string }[],

): string {

  if (!items.length) {

    return "Some items sold out and were removed from your bag";

  }

  if (items.length === 1) {

    const i = items[0];

    return `${i.name} (size ${i.size}) sold out — removed from your bag`;

  }

  const names = items

    .slice(0, 3)

    .map((i) => `${i.name} (${i.size})`)

    .join(", ");

  const extra = items.length > 3 ? ` and ${items.length - 3} more` : "";

  return `${names}${extra} sold out — removed from your bag`;

}



function formatClampedItems(

  items: { name: string; size: string; available: number }[],

): string {

  if (!items.length) {

    return "Quantities updated to match available stock";

  }

  if (items.length === 1) {

    const i = items[0];

    return `${i.name} (size ${i.size}): only ${i.available} left — quantity updated`;

  }

  return `${items.length} items had limited stock — quantities updated`;

}



export function bagStockDetailMessage(result: BagStockSyncResult): string | null {

  if (result.skipped) return null;

  if (result.removed) {

    return formatRemovedItems(result.removedItems ?? []);

  }

  if (result.clamped) {

    return formatClampedItems(result.clampedItems ?? []);

  }

  return null;

}



export function notifyBagStockSync(result: BagStockSyncResult) {

  if (result.skipped) return;

  if (result.removed) {

    toast(formatRemovedItems(result.removedItems ?? []), "error");

  } else if (result.clamped) {

    toast(formatClampedItems(result.clampedItems ?? []), "error");

  } else if (result.priceChanged) {

    toast("Bag prices were updated to match the catalog", "success");

  }

}

