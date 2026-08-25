# Phase 4 — Razorpay test + stock integrity smoke

Automated (no Razorpay keys):

```bash
cd backend
npx ts-node -r dotenv/config scripts/phase4-stock-smoke.ts
```

Covers: `POST /payments/cancel` release + idempotency, and TTL sweep on next checkout.

## A. Stock race (works with mock pay)

1. Console → Inventory: pick a SKU, note **Available**.
2. Adjust so **Available = 1** (or seed a one-off variant).
3. Two browsers (or two customer accounts): both add that size to bag.
4. Both click Place order quickly.
5. Expect: one succeeds (`PAID` / confirmation); the other gets **Insufficient stock**.
6. Inventory: Available = 0, Reserved = 0 after success (committed).

## B. Dismiss releases hold (needs Razorpay Test Mode)

1. Paste `rzp_test_*` into `backend/.env`, set `PAYMENTS_DISABLED=false`, restart API.
2. Checkout → Razorpay modal opens → **close / dismiss** without paying.
3. Expect toast “Payment cancelled — your bag is unchanged”.
4. Inventory: Available restored (reserve released); order `CANCELLED`.
5. Bag still has items.

## C. Test card success

1. Same env as B.
2. Checkout → pay with Mastercard `5267 3181 8797 5449` (or UPI `success@razorpay`), any CVV / future expiry → mock **Success**.
   If you see “International cards are not supported”, do not use Visa `4111…` — use Mastercard / UPI / Netbanking above.
3. Expect `/order-confirmation`, console order `PAID`, stock committed.
4. Failure card `4000 0000 0000 0002` → hold released, bag kept.

## D. TTL (optional wait)

1. With Razorpay test, create a session and leave modal open or kill the tab after reserve.
2. Wait > 30 minutes **or** temporarily lower TTL in `releaseExpiredPending(30)` for a local test.
3. Next `POST /checkout/session` should cancel the stale `PENDING_PAYMENT` and free stock.

## Out of scope checks

- No Resend / SMS required.
- No courier API — mock tracking only.
- No `rzp_live_*` keys.
