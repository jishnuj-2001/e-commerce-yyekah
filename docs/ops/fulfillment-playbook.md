# Fulfillment playbook — multi-pack multi-warehouse

Last updated: 2026-08-26

## Policy

- One commercial **order** / one payment.
- Stock + Delhivery **lane serviceability** decide which warehouse can ship each line.
- Lines that share a warehouse are grouped into a **delivery pack** (Pack A, Pack B, …).
- Each pack has its own **EDD** and **shipping charge**.
- Order delivery total = sum of pack charges (free shipping applies to the whole order merchandise threshold, then all pack fees are waived).
- Prefer **one pack** when a single warehouse can cover the full bag; only split when needed.
- Undeliverable lines are shown in bag/checkout — Place Order is blocked until the customer removes them or changes address.

## Customer journey

1. Bag / checkout calls `POST /api/checkout/fulfillment-plan` with items + PIN.
2. Summary shows packs (items, arrive-by date, fee) and a **Cannot deliver** block when needed.
3. `POST /api/checkout/session` re-runs allocation inside a transaction, reserves stock **per pack warehouse**, creates `FulfillmentPack` + `PackLine` rows.
4. After pay, ops pick/pack the order; waybills are generated **per pack**.

## Ops

| Situation | Action |
|-----------|--------|
| Pack waybill / lane fails | Pick & pack → **Can't deliver** on the pack → status `EXCEPTION`, stock restocked at that WH, customer emailed, refund ticket opened for Finance |
| Stock short at pick | Exception queue; cancel lines / refund or reallocate |
| Multi-AWB order | Label each pack; pickup when all packs labelled |
| Partial courier progress | Order may be `PARTIALLY_SHIPPED` until all packs ship/deliver |
| All packs exception | Order → `CANCELLED` with refund(s) pending |

## APIs

- `POST /checkout/fulfillment-plan` — preview (no reserve)
- `POST /checkout/session` — create order + packs + reserve
- `POST /admin/shipping/orders/:id/waybill` — body may include `packId`
- `POST /admin/orders/:id/packs/:packId/fail` — body `{ reason? }` → restock + notify + refund ticket

## Codes

`FULFILLMENT_UNAVAILABLE`, `PLAN_STALE`, `OOS`, `UNSERVICEABLE`, `NO_ELIGIBLE_WAREHOUSE`, `INSUFFICIENT_STOCK`
