import { ROUTES } from "@/lib/routes";

export type InboxNowChip = {
  id: string;
  href: string;
  label: string;
  detail: string;
};

export function inboxNowChips(
  dash: {
    toPack?: number;
    lowStock?: number;
    openReturns?: number;
  } | null,
  counts: Record<string, number> | null,
): InboxNowChip[] {
  const next: InboxNowChip[] = [];
  if (dash?.toPack) {
    next.push({
      id: "live-to-pack",
      href: ROUTES.pickPack,
      label: `${dash.toPack} to pack`,
      detail: "Pick & pack desk",
    });
  }
  if (dash?.lowStock) {
    next.push({
      id: "live-low-stock",
      href: ROUTES.inventory,
      label: `${dash.lowStock} low SKUs`,
      detail: "Inventory",
    });
  }
  if (typeof dash?.openReturns === "number" && dash.openReturns > 0) {
    next.push({
      id: "live-returns",
      href: ROUTES.support,
      label: `${dash.openReturns} open returns`,
      detail: "Support",
    });
  }
  if (
    counts &&
    typeof counts.pendingStuck === "number" &&
    counts.pendingStuck > 0
  ) {
    next.push({
      id: "live-stuck",
      href: `${ROUTES.orders}?view=payment`,
      label: `${counts.pendingStuck} stuck payments`,
      detail: "Orders",
    });
  }
  return next;
}
