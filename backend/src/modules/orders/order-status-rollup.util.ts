import { FulfillmentPackStatus, OrderStatus } from '@prisma/client';

type PackStatusRow = { status: FulfillmentPackStatus };

/**
 * Derive order status from pack statuses after a pack transition.
 * Packs move independently; order is a rollup for lists / shopper UI.
 */
export function rollupOrderStatusFromPacks(
  packs: PackStatusRow[],
  current: OrderStatus,
): OrderStatus {
  if (packs.length === 0) return current;

  const terminalFail = (s: FulfillmentPackStatus) =>
    s === FulfillmentPackStatus.EXCEPTION ||
    s === FulfillmentPackStatus.CANCELLED;

  const active = packs.filter((p) => !terminalFail(p.status));
  if (active.length === 0) return OrderStatus.CANCELLED;

  const isLabelledOrBeyond = (s: FulfillmentPackStatus) =>
    s === FulfillmentPackStatus.LABELLED ||
    s === FulfillmentPackStatus.SHIPPED ||
    s === FulfillmentPackStatus.DELIVERED;

  const isPackedOrBeyond = (s: FulfillmentPackStatus) =>
    s === FulfillmentPackStatus.PACKED || isLabelledOrBeyond(s);

  const anyLabelledOrBeyond = active.some((p) => isLabelledOrBeyond(p.status));
  const allLabelledOrBeyond = active.every((p) => isLabelledOrBeyond(p.status));
  const anyStillOpenForShip = active.some((p) => !isLabelledOrBeyond(p.status));

  if (anyLabelledOrBeyond && anyStillOpenForShip) {
    return OrderStatus.PARTIALLY_SHIPPED;
  }

  if (allLabelledOrBeyond) {
    const allDelivered = active.every(
      (p) => p.status === FulfillmentPackStatus.DELIVERED,
    );
    if (allDelivered) return OrderStatus.DELIVERED;
    const allShippedOrDelivered = active.every(
      (p) =>
        p.status === FulfillmentPackStatus.SHIPPED ||
        p.status === FulfillmentPackStatus.DELIVERED,
    );
    if (allShippedOrDelivered) return OrderStatus.SHIPPED;
    return OrderStatus.PACKED;
  }

  if (active.every((p) => isPackedOrBeyond(p.status))) {
    return OrderStatus.PACKED;
  }

  // Any pack past pick (PACKING+) → CONFIRMED; else stay PAID while picking/planned
  const anyPastPick = active.some(
    (p) =>
      p.status === FulfillmentPackStatus.PACKING || isPackedOrBeyond(p.status),
  );
  if (anyPastPick) return OrderStatus.CONFIRMED;

  if (
    current === OrderStatus.PAID ||
    current === OrderStatus.CONFIRMED ||
    current === OrderStatus.PARTIALLY_SHIPPED ||
    current === OrderStatus.PACKED
  ) {
    return OrderStatus.PAID;
  }

  return current;
}
