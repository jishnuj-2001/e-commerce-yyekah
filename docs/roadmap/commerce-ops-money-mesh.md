# Commerce ops — money mesh & anti-mismatch

Scale-fit handbook for one commerce person + CA handoff. **Not** Tally / GSTR filing.

## Three books (never collapse)

| Book | Meaning | Source |
|------|---------|--------|
| **Commerce** | GMV = Σ paid order totals; Net = GMV − completed refunds | `Order.paidAt`, `refundAmountPaise` |
| **Gateway** | Captures / refunds / fees sitting with Razorpay | Razorpay + Cash ledger |
| **Bank** | Matched settlement NEFTs | `GatewaySettlement` + bank UTR |

**Invariant:** bank credits ≈ settlement nets — **not** ≈ GMV.

## Anti-mismatch rules

1. Refund tickets sum (`prior + this`), never `Math.max`.
2. Cap every refund path to remaining = total − Σ countable `REFUND_REQUEST` tickets.
3. Store `razorpayRefundId` on the **ticket**; unique on ledger OUT.
4. Admin cancel of paid orders uses the same auto-refund path as customer cancel.
5. Return amounts are coupon-aware (`allocateReturnRefundNamed`); shipping only on full return.
6. Every `paidAt` must have Ledger IN (retry + alert if missing).
7. Invoice is immutable; refunds issue **CreditNote**.
8. GST exports = invoices − credit notes; purchase register from expenses with ITC fields.

## Action matrix

| Action | Allowed |
|--------|---------|
| Cancel order | PENDING_PAYMENT / PAID / CONFIRMED |
| Create RETURN | DELIVERED + return window |
| Cancel RETURN | OPEN / IN_PROGRESS / AWAITING_SHIPMENT (pre-receive) |
| Request / cancel pickup | Pack has AWB; cancel before SHIPPED |
| Approve refund | OPEN/IN_PROGRESS refund ticket; amount ≤ remaining |

## Delhivery + sim

- Real waybill / pickup / cancel / RVP code paths exist.
- While `DELHIVERY_SIM_PICKUP` / after-pickup sim are **true**, runtime is **sim only**.

## Weekly recon (15 min)

1. Razorpay payments/refunds vs Finance Payments + Ledger.
2. Enter/match settlements + UTR when live (test often empty).
3. Post gateway fee expense from Razorpay fee invoice.
4. Export GST CSVs for CA.

## CA downloads (Finance → GST)

- Sales invoice register  
- Credit notes  
- Output tax (net of CNs)  
- Purchase / expense register (vendor GSTIN, ITC)  
