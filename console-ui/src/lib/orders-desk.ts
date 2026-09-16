import type { ApiOrder } from "@/lib/api";
import { ROUTES } from "@/lib/routes";
import type { OrderStatus } from "@/lib/mock-data";

export type DeskStage =
  | "to_pick"
  | "packing"
  | "waybill"
  | "ready"
  | "out"
  | "failed";

/** Pure pack → desk stage mapping (mirrored in smoke script). */
export function deskStageForPack(
  status: string,
  awbCode?: string | null,
): DeskStage {
  switch (status) {
    case "PLANNED":
    case "PICKING":
      return "to_pick";
    case "PACKING":
      return "packing";
    case "PACKED":
      return awbCode ? "ready" : "waybill";
    case "LABELLED":
      return "ready";
    case "SHIPPED":
    case "DELIVERED":
      return "out";
    case "EXCEPTION":
    case "CANCELLED":
      return "failed";
    default:
      return "to_pick";
  }
}

function deskStageForOrderStatus(status: OrderStatus): DeskStage | null {
  if (status === "PAID" || status === "CONFIRMED") return "to_pick";
  if (status === "PACKED") return "waybill";
  if (status === "PARTIALLY_SHIPPED" || status === "SHIPPED") return "out";
  return null;
}

const ACTIONABLE_PACK = new Set([
  "PLANNED",
  "PICKING",
  "PACKING",
  "PACKED",
  "LABELLED",
  "EXCEPTION",
]);

function resolvePack(
  order: ApiOrder,
  packId?: string,
): { id: string; status: string; awbCode: string | null } | null {
  const packs = order.packs ?? [];
  if (packId) {
    const hit = packs.find((p) => p.id === packId);
    if (hit) {
      return { id: hit.id, status: hit.status, awbCode: hit.awbCode };
    }
  }
  const actionable = packs.find((p) => ACTIONABLE_PACK.has(p.status));
  if (actionable) {
    return {
      id: actionable.id,
      status: actionable.status,
      awbCode: actionable.awbCode,
    };
  }
  if (packs[0]) {
    return {
      id: packs[0].id,
      status: packs[0].status,
      awbCode: packs[0].awbCode,
    };
  }
  return null;
}

/** Deep-link into Pick & pack at the right pipeline stage for an order (or pack). */
export function pickPackDeskHref(order: ApiOrder, packId?: string): string {
  const qs = new URLSearchParams();
  qs.set("order", order.id);
  const pack = resolvePack(order, packId);
  if (pack) {
    qs.set("pack", pack.id);
    qs.set("stage", deskStageForPack(pack.status, pack.awbCode));
  } else {
    const stage = deskStageForOrderStatus(order.status as OrderStatus);
    if (stage) qs.set("stage", stage);
  }
  return `${ROUTES.pickPack}?${qs.toString()}`;
}

/** Order statuses that should expose a Pick & pack desk shortcut. */
export const DESK_ELIGIBLE_STATUSES = new Set<OrderStatus>([
  "PAID",
  "CONFIRMED",
  "PACKED",
  "PARTIALLY_SHIPPED",
]);
