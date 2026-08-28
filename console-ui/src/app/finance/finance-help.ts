/** Tooltip copy for Finance → Books and Refunds. */

export const FINANCE_BOOKS_INFO =
  "Period books for the owner: commerce totals, Razorpay settlements, GST CA exports, expenses, and the internal ledger. Date range filters every tab. Open refunds queue is separate (live tickets, no date filter).";

export const FINANCE_TAB_INFO: Record<
  "overview" | "payments" | "settlements" | "tax" | "expenses" | "ledger",
  string
> = {
  overview:
    "Snapshot of commerce (what customers paid) vs bank (what Razorpay settled). GMV ≠ bank balance. Ledger IN/OUT detail is on the Ledger tab.",
  payments:
    "Commerce book: orders marked paid in this range. Capture at Razorpay does not mean money is in your bank yet — settlement is T+N.",
  settlements:
    "Gateway book: Razorpay payouts to your bank. Net = credit after fees. Fees + Tax = Razorpay charges (not your sales GST). Matched = UTR recorded.",
  tax:
    "GST CA handoff for the range: invoice register, HSN Table 12 rollup, credit notes, and purchase ITC. Export CSVs for your CA — do not file GSTR from here.",
  expenses:
    "Staff-submitted costs with optional vendor bill for ITC. Approved expenses post as Ledger OUT and ITC rows appear in the purchase CSV.",
  ledger:
    "Internal cash journal (IN/OUT). IN should match paid orders; OUT = refunds + approved expenses. Not the same as a bank statement.",
};

export const FINANCE_OVERVIEW_STATS = {
  gmv:
    "Gross merchandise value — sum of paid order totals in the range (before refunds). Commerce book.",
  netSales:
    "GMV minus refunds paid out in the range. What you effectively sold after returns.",
  refunds:
    "Cash returned to customers via Razorpay in the range (from resolved refund tickets).",
  expenses:
    "Approved business expenses in the range. Posts as Ledger OUT.",
  bankMatched:
    "Sum of matched settlement net amounts whose settled date falls in the range — actual bank inflow from Razorpay.",
  rzpFeesGst:
    "Razorpay processing fees plus GST on those fees (from matched settlements). Not sales GST.",
  unmatchedSett:
    "Settlement rows still missing a bank match (no UTR / matchedAt). Global count, not filtered by date.",
};

export const FINANCE_GST_STATS = {
  taxable:
    "Total taxable value on paid invoices in the range (before tax).",
  cgst: "Central GST on intra-state sales (seller and buyer same state).",
  sgst: "State GST on intra-state sales — paired with CGST at half the rate each.",
  igst: "Integrated GST on inter-state sales (buyer in a different state than you).",
  invoices: "Count of paid tax invoices issued in the range.",
};

export const FINANCE_GST_CONTEXT =
  "Uses GSTIN/PAN from Settings. Intra vs inter-state split drives CGST+SGST vs IGST. CSV exports open in Excel and suit most CA/Tally/GST tools.";

export const FINANCE_LEDGER_STATS = {
  in: "Ledger IN — money recognized when orders are paid (should match GMV unless backfill gaps).",
  out: "Ledger OUT — refunds paid and approved expenses leaving the books.",
  net: "IN minus OUT for the range. Internal books, not bank balance.",
};

export const FINANCE_REFUNDS_PAGE_INFO =
  "Live payout queue plus refund history. Pay or reject on Queue; History shows paid, rejected, and closed tickets for audit. Period totals live under Books.";

export const FINANCE_REFUNDS_QUEUE_INFO =
  "Tickets needing Finance action. Select one to review breakup, packs, and timeline before paying via Razorpay.";

export const FINANCE_REFUNDS_HISTORY_INFO =
  "Paid, rejected, and closed refund tickets. Read-only — use for reconciliation and audit. Period totals live under Books.";

export const FINANCE_REFUND_BREAKUP_INFO =
  "Amount Finance will pay if approved. Items + pack delivery − coupon share. Compare to what the customer originally paid on the order.";

export const FINANCE_REFUND_ACTIONS_INFO =
  "Approve triggers Razorpay refund and closes the ticket. Reject notifies the customer — use for wrong amounts or duplicates. Type REFUND / REJECT to confirm.";

export const FINANCE_REFUND_FAILED_BANNER_INFO =
  "Last approve attempt failed. Check Razorpay dashboard and the ticket timeline. Retry approve when the issue is fixed — if Razorpay already paid, retry only completes books (ledger + credit note).";

export const REFUND_ERROR_HINTS: Record<string, string> = {
  REFUND_RAZORPAY_FAILED:
    "Razorpay rejected the refund — check capture balance, refund amount, and test vs live keys. No money moved; safe to retry after fixing.",
  REFUND_BOOKS_FAILED:
    "Customer may already have been refunded on Razorpay. Retry approve to post ledger OUT and credit note only — do not refund again on Razorpay.",
  REFUND_RAZORPAY_NOT_CONFIGURED:
    "Set RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET on the API, or PAYMENTS_DISABLED=true for mock refunds in dev.",
  REFUND_NO_PAYMENT_ID:
    "Order has no gateway payment id. Reject the ticket or handle payout manually outside Razorpay.",
  REFUND_NOTHING_LEFT:
    "Order is already fully refunded. Ticket was rejected automatically.",
  REFUND_IN_PROGRESS:
    "Another approve may be in flight — refresh, then retry if status is still failed.",
};
