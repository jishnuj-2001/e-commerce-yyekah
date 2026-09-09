export type OrderActionKind =
  | "cancel_requested"
  | "return_requested"
  | "review_submitted"
  | "support_ticket";

export type OrderActionRecord = {
  kind: OrderActionKind;
  orderNumber: string;
  at: string;
  note?: string;
  productId?: string;
  rating?: number;
  ticketId?: string;
};

const KEY = "yyekah-order-actions";

function readAll(): OrderActionRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as OrderActionRecord[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeAll(records: OrderActionRecord[]) {
  if (typeof window === "undefined") return;
  localStorage.setItem(KEY, JSON.stringify(records));
}

export function listOrderActions(orderNumber: string) {
  return readAll().filter((r) => r.orderNumber === orderNumber);
}

export function hasOrderAction(
  orderNumber: string,
  kind: OrderActionKind,
  productId?: string,
) {
  return readAll().some(
    (r) =>
      r.orderNumber === orderNumber &&
      r.kind === kind &&
      (productId == null || r.productId === productId),
  );
}

export function addOrderAction(record: Omit<OrderActionRecord, "at">) {
  const next: OrderActionRecord = { ...record, at: new Date().toISOString() };
  writeAll([next, ...readAll()]);
  return next;
}

export function makeTicketId(orderNumber: string) {
  const tail = orderNumber.replace(/\W/g, "").slice(-4).toUpperCase();
  return `YK-${tail}-${Date.now().toString(36).slice(-4).toUpperCase()}`;
}

/** Cancel only before packing (matches backend). */
export function canCancelOrder(status: string) {
  return (
    status === "PENDING_PAYMENT" ||
    status === "PAID" ||
    status === "CONFIRMED"
  );
}

const TRACKABLE_ORDER = new Set([
  "SHIPPED",
  "PARTIALLY_SHIPPED",
  "DELIVERED",
]);
const TRACKABLE_PACK = new Set(["SHIPPED", "DELIVERED"]);

function packAwb(pack: {
  awbCode?: string | null;
  shipment?: { awbCode?: string | null } | null;
}) {
  return (pack.awbCode || pack.shipment?.awbCode || "").trim();
}

/** Track only once a parcel is moving and an AWB exists — not while packing. */
export function canTrackOrder(order: {
  status: string;
  trackingNumber?: string | null;
  packs?: {
    status?: string;
    awbCode?: string | null;
    shipment?: { awbCode?: string | null } | null;
  }[];
}) {
  const packs = order.packs ?? [];
  const hasAwb =
    Boolean(order.trackingNumber?.trim()) || packs.some((p) => packAwb(p));
  if (!hasAwb) return false;
  if (TRACKABLE_ORDER.has(order.status)) return true;
  return packs.some(
    (p) => TRACKABLE_PACK.has(p.status ?? "") && packAwb(p),
  );
}

export function canReturnOrder(status: string) {
  return status === "DELIVERED";
}

export function canReviewOrder(status: string) {
  return status === "DELIVERED";
}
