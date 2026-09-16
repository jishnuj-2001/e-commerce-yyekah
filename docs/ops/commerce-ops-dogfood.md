# Commerce ops dogfood checklist

Run with Razorpay **test**, Delhivery **sim true**, Resend configured.

## Money paths

- [ ] Checkout → order PAID → Finance ledger shows IN; Overview money-mesh GMV increases
- [ ] Customer cancel paid order → Razorpay refund + ledger OUT + credit note
- [ ] Admin cancel paid order → same refund path (not orphan cash)
- [ ] Pack EXCEPTION → REFUND_REQUEST with coupon-aware amount ≤ remaining
- [ ] Second refund ticket cannot exceed remaining
- [ ] Approve refund twice → second is no-op / blocked (idempotent)

## Pick / pack

- [ ] Waybill → Ready for pickup (sim) → Cancel pickup clears schedule
- [ ] Sim after-pickup scans still run when started

## Returns

- [ ] Delivered order → Request return → Approve → RVP AWB (sim) created
- [ ] Customer Cancel return while AWAITING_SHIPMENT
- [ ] Mark received → Inspect RESTOCK → REFUND_REQUEST → Finance approve → tickets resolved

## Finance / CA

- [ ] Money mesh: GMV ≠ cash ≠ bank tiles
- [ ] Submit expense with GST/ITC fields → approve → purchase register in GST export
- [ ] Manual settlement row + match UTR
- [ ] Export invoice / CN / purchase CSVs

## Email

- [ ] Support / return / refund emails render in light and dark phone preview
