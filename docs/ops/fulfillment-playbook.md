# Fulfillment playbook — one warehouse, one waybill

Last updated: 2026-09-08

## Policy

- One commercial **order** / one payment.
- New orders always create **exactly one** `FulfillmentPack` at the **primary warehouse**, then one Delhivery AWB.
- `FulfillmentPack` / `PackLine` stay in the schema so legacy multi-pack orders and a future second warehouse do not need a rewrite.
- Old orders with Pack A/B still render when `packs.length > 1`.
- Creating a second warehouse is locked until a real second stock location exists.

## Customer journey

1. Bag / checkout calls `POST /api/checkout/fulfillment-plan` with items + PIN.
2. Summary shows **one delivery** (items, arrive-by date, fee) and a **Cannot deliver** block when needed.
3. `POST /api/checkout/session` allocates from the primary warehouse, reserves stock, creates one `FulfillmentPack` + `PackLine` rows.
4. After pay, ops pick/pack that pack; one waybill.

## Ops

| Situation | Action |
|-----------|--------|
| Waybill / lane fails, or nothing in the box should ship | Pick & pack → **Can't deliver** / **Fail this pack** → pack `EXCEPTION`, stock restocked at primary, customer emailed, refund ticket (`PACK_FAIL`) for remaining units on that pack |
| Stock short at pick (other SKUs still pickable) | **Can't pick this line** → short pick: drop qty on that `PackLine`, refund those units (`SHORT_PICK`), rest stays on the **same pack / same AWB** |
| Last remaining units short-picked | Pack goes `EXCEPTION` (nothing left to ship); shipping refunded on that ticket; couldn’t-ship email |
| Legacy multi-AWB order | Each pack still has its own AWB; `PARTIALLY_SHIPPED` only when `packs.length > 1` |
| RTO | Restock pack warehouse (remaining shippable); coupon-aware pack refund; order status rollup from packs |
| Return | Partial qty/SKU; shipping refund when all arrived (non-EXCEPTION, non-shorted) units come back; inward to primary |

## APIs

- `POST /checkout/fulfillment-plan` — preview (no reserve); `packCount: 1` for new plans
- `POST /checkout/session` — create order + one pack + reserve
- `POST /admin/shipping/orders/:id/waybill` — body may include `packId`
- `POST /admin/orders/:id/packs/:packId/fail` — body `{ reason?, restock? }` → restock remaining + notify + refund ticket for remaining shippable units
- `POST /admin/orders/:id/packs/:packId/short-pick` — body `{ orderItemId, quantity?, reason?, restockQty? }` → drop line qty, refund those units, same pack/AWB
- `POST /admin/warehouses` — blocked with “A second warehouse is not enabled yet”

## Codes

`FULFILLMENT_UNAVAILABLE`, `PLAN_STALE`, `OOS`, `UNSERVICEABLE`, `NO_ELIGIBLE_WAREHOUSE`, `INSUFFICIENT_STOCK`
