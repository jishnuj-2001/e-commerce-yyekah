/** Tooltip copy for Finance pages. */

export const FINANCE_OVERVIEW_INFO =
  "Per-currency commerce totals and recon issues. Select a market to sum ledger safely. GST and Razorpay settlements are India / INR only.";

export const FINANCE_TAB_INFO = {
  overview:
    "Snapshot of commerce (what customers paid) vs bank (what Razorpay settled). GMV ≠ bank balance.",
  payments:
    "Commerce book: orders marked paid in this range. Capture at Razorpay does not mean money is in your bank yet — settlement is T+N.",
  settlements:
    "Gateway book: Razorpay payouts to your bank. India / INR only. Net = credit after fees.",
  tax: "GST CA handoff for India / INR invoices. Export CSVs for your CA — do not file GSTR from here.",
  expenses:
    "Staff-submitted INR costs. Approved expenses post as Ledger OUT and ITC rows appear in the purchase CSV.",
  ledger:
    "Internal cash journal (IN/OUT). Amounts are in the order presentment currency. Not a bank statement.",
};

export const FINANCE_OVERVIEW_STATS = {
  gmv: "Gross merchandise value — sum of paid order totals in the range (before refunds). Commerce book.",
  netSales: "GMV minus refunds paid out in the range.",
  refunds: "Completed refund amounts on paid orders.",
  expenses: "Approved business expenses in the range. India / INR ops book.",
  bankMatched:
    "Sum of matched settlement net amounts whose settled date falls in the range — actual bank inflow from Razorpay.",
  rzpFeesGst:
    "Razorpay processing fees plus GST on those fees. Not sales GST.",
  unmatchedSett:
    "Settlement rows still missing a bank match (no UTR / matchedAt).",
};

export const FINANCE_GST_STATS = {
  taxable: "Total taxable value on paid invoices in the range (before tax).",
  cgst: "Central GST on intra-state sales (seller and buyer same state).",
  sgst: "State GST on intra-state sales — paired with CGST at half the rate each.",
  igst: "Integrated GST on inter-state sales.",
  invoices: "Count of paid tax invoices issued in the range.",
};

export const FINANCE_GST_CONTEXT =
  "Uses GSTIN/PAN from Settings. Intra vs inter-state split drives CGST+SGST vs IGST. India / INR only.";

export const FINANCE_LEDGER_STATS = {
  in: "Ledger IN — money recognized when orders are paid.",
  out: "Ledger OUT — refunds paid and approved expenses leaving the books.",
  net: "IN minus OUT for the range. Internal books, not bank balance.",
};

export const FINANCE_REFUNDS_PAGE_INFO =
  "Live payout queue plus refund history. Return refunds appear only after Inward QA pass.";

export const FINANCE_REFUNDS_QUEUE_INFO =
  "Tickets needing Finance action. Select one to review breakup, packs, and timeline before paying via Razorpay.";

export const FINANCE_REFUNDS_HISTORY_INFO =
  "Paid, rejected, and closed refund tickets. Read-only — use for reconciliation and audit.";

export const FINANCE_REFUND_BREAKUP_INFO =
  "Amount Finance will pay if approved. Items + pack delivery − coupon share. Shown in the order presentment currency.";

export const FINANCE_REFUND_ACTIONS_INFO =
  "Approve pays via Razorpay (or mock_refund_* when payments are disabled) and closes the ticket — no customer email. Reject emails the customer.";

export const FINANCE_REFUND_FAILED_BANNER_INFO =
  "Last approve attempt failed. Check Razorpay dashboard and the ticket timeline. Retry approve when the issue is fixed — if Razorpay already paid, retry only completes books.";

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
