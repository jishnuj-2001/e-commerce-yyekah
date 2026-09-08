# UI / business self-test scenarios

Manual checklist for single-warehouse fulfillment, stock adjust, and pick & pack.  
Related policy: [Fulfillment playbook](./fulfillment-playbook.md).

Last updated: 2026-09-08

## Setup

| App | URL |
|-----|-----|
| Storefront | http://localhost:3000 |
| Console | http://localhost:3001 |
| API | http://localhost:4000/api |

- **Console:** Cognito staff login (`NEXT_PUBLIC_AUTH_MODE=cognito`), or mock roles for local-only.
- **Shopper:** phone or email OTP.
- **Stock:** Console → Inventory (default warehouse only). Locations has no Add location.

Mark each step **Pass / Fail** and note anything unexpected.

---

## S1 — Stock adjust UI

**Prep:** Console → Inventory → Stock (default warehouse).

| # | Steps | Expected |
|---|--------|----------|
| 1 | Click **+** three times on a row | Draft shows `+3`; on-hand preview `→` increases; **Apply** enabled |
| 2 | Click **Apply** | One API commit; on-hand updates; draft clears; toast success |
| 3 | Click **−** twice, then **Clear** | Draft discarded; **Apply** disabled; on-hand unchanged |
| 4 | Reduce until draft would go below **reserved** | Draft clamps; cannot commit below reserved |

---

## S2 — Checkout bag

**Prep:** Two sizes of the same product both have stock at the primary warehouse.

| # | Steps | Expected |
|---|--------|----------|
| 1 | Sign in on storefront; add both sizes to bag | Bag shows both lines |
| 2 | Enter delivery PIN (e.g. 560001) | Fulfillment plan: **one delivery**, not Pack A / Pack B |
| 3 | Checkout → place order (mock pay or Razorpay test) | Order `PAID`; one fulfillment pack |
| 4 | Console → Pick & pack | Order appears; pick → pack → one waybill |

---

## S3 — Legacy multi-pack (historical orders only)

**Prep:** An existing order that already has `packs.length > 1` (created before the single-warehouse lock). New checkouts cannot create a second pack.

| # | Steps | Expected |
|---|--------|----------|
| 1 | Open the order on storefront / console | Multi-pack UI (Pack A/B, “N packs”) |
| 2 | Pick & pack | Each pack still has its own waybill |
| 3 | Partial ship | Order may be `PARTIALLY_SHIPPED` until remaining packs close |

---

## S4 — Pick & pack (one waybill)

**Prep:** A paid order from S2.

| # | Steps | Expected |
|---|--------|----------|
| 1 | Pick & pack → select order | One origin; no “2 packs” badge |
| 2 | Start pick; tap each line; Complete pick | Complete disabled until all lines picked |
| 3 | Pack → complete | Moves to Label / AWB |
| 4 | Generate waybill | One AWB on the pack |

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

Covers fulfillment-plan, one-pack checkout, pick/pack, waybill attempt, and stock adjust semantics without the browser.
