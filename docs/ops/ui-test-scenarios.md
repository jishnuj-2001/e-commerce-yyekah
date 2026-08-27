# UI / business self-test scenarios

Manual checklist for multi-warehouse fulfillment, stock adjust, and pick & pack.  
Related policy: [Fulfillment playbook](./fulfillment-playbook.md).

Last updated: 2026-08-26

## Setup

| App | URL |
|-----|-----|
| Storefront | http://localhost:3000 |
| Console | http://localhost:3001 |
| API | http://localhost:4000/api |

- **Console:** Cognito staff login (`NEXT_PUBLIC_AUTH_MODE=cognito`), or mock roles for local-only.
- **Shopper:** phone or email OTP.
- **Stock:** Console → Inventory → select warehouse (e.g. BLR-01 / DEL-01) before adjusting.

Mark each step **Pass / Fail** and note anything unexpected.

---

## S1 — Stock adjust UI

**Prep:** Console → Inventory → Stock → warehouse BLR-01.

| # | Steps | Expected |
|---|--------|----------|
| 1 | Click **+** three times on a row | Draft shows `+3`; on-hand preview `→` increases; **Apply** enabled |
| 2 | Click **Apply** | One API commit; on-hand updates; draft clears; toast success |
| 3 | Click **−** twice, then **Clear** | Draft discarded; **Apply** disabled; on-hand unchanged |
| 4 | Reduce until draft would go below **reserved** | Draft clamps; cannot commit below reserved |
| 5 | Start a draft, switch warehouse | Draft cleared for the previous WH |

---

## S2 — Same warehouse bag

**Prep:** Two sizes of the same product both have stock **only** at BLR-01 (zero elsewhere).

| # | Steps | Expected |
|---|--------|----------|
| 1 | Sign in on storefront; add both sizes to bag | Bag shows both lines |
| 2 | Enter delivery PIN (e.g. 560001) | Fulfillment plan: **1 pack**, one warehouse |
| 3 | Checkout → place order (mock pay or Razorpay test) | Order `PAID`; one fulfillment pack |
| 4 | Console → Pick & pack | Order appears; pick → pack → label |

---

## S3 — Multi warehouse bag

**Prep:** Size **XS** stock only at BLR-01; size **S** stock only at DEL-01 (same product OK).

| # | Steps | Expected |
|---|--------|----------|
| 1 | Add XS + S to bag; set PIN | Plan: **2 packs** / “ships from different warehouses” |
| 2 | Pack blocks show warehouses / ETA / fees | Both packs visible; totals sensible |
| 3 | Place order | Order has **2** `FulfillmentPack` rows; stock reserved per WH |
| 4 | Open order in console | “2 packs” (or equivalent) visible |

**Note:** Free shipping may waive **all** pack freights once merchandise clears the threshold — confirm that matches policy.

---

## S4 — Pick & pack (multi-pack)

**Prep:** A paid multi-pack order from S3.

| # | Steps | Expected |
|---|--------|----------|
| 1 | Pick & pack → select order | Warehouse assigned (or assign); “2 packs” badge |
| 2 | Start pick; tap each line; Complete pick | Complete disabled until all lines picked |
| 3 | Pack → complete | Moves to Label / AWB |
| 4 | Generate waybill per pack (if UI exposes pack) | Each pack gets AWB; partial → `PARTIALLY_SHIPPED` |

**Known gap:** Pick/pack lines may **not** show Pack A/B or per-line warehouse. Record whether ops can tell BLR vs DEL shelf from the UI alone.

---

## S5 — Oversell / unavailable

| # | Steps | Expected |
|---|--------|----------|
| 1 | Bag qty higher than available at any serviceable WH | `canCheckout` false; unavailable / OOS messaging |
| 2 | Place Order | Blocked until qty/address fixed |

---

## S6 — Stock mismatch during pick

**Prep:** Paid order with a line fulfilled from a known WH.

| # | Steps | Expected |
|---|--------|----------|
| 1 | After pay, set that WH’s on-hand for the SKU to **0** in Inventory | Stock UI accepts Apply (unless reserved blocks) |
| 2 | Continue pick / complete pack / waybill | Note failure mode: no short-pick UX today — error may only appear at waybill or later |

---

## G1 — Guest bag (verify only)

No guest-bag code was changed for this checklist; this verifies current behaviour.

| # | Steps | Expected / observe |
|---|--------|-------------------|
| 1 | Signed **out** → PDP → Add to bag → `/cart` | Items in bag **or** empty — document actual result |
| 2 | If empty | Note whether sign-in modal intercepted or cart never persisted |

---

## Optional API smoke

From `backend/` (admin steps need `AUTH_DISABLED=true` and preferably `PAYMENTS_DISABLED=true` on the API process):

```bash
npx tsx -r dotenv/config scripts/flow-e2e-bag-to-delivery.ts
```

Covers fulfillment-plan, multi-pack checkout, pick/pack, waybill attempt, and stock adjust semantics without the browser.
