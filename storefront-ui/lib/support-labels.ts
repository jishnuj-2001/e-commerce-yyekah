import type { SupportTicket } from "@/lib/customer-api";

export const CANCEL_RETURN_CONFIRM =
  "You can cancel until pickup. After the courier collects the parcel, we inspect it and then process the refund.";

export const CANCEL_CONFIRM_UNPAID =
  "The unpaid order ends now. Nothing is charged.";

export const CANCEL_CONFIRM_PAID = [
  "We confirm the order has not left yet, then refund to your original payment method. This is not instant.",
  "If it has already gone to the courier, this request may not go through — return after delivery.",
] as const;

export function returnConfirmLines(opts: {
  reverseMode: string;
  returnShipBackDays?: number;
  returnFeeLabel?: string | null;
}): string[] {
  const collect = opts.reverseMode !== "SELF_SHIP";
  return [
    "Unused, tags on, not washed or altered. Pack as delivered.",
    collect
      ? "After we approve, we collect from the delivery address. Keep the parcel ready there."
      : `After we approve, ship it back within ${opts.returnShipBackDays ?? 7} days and add tracking from your account.`,
    ...(collect
      ? [
          "The courier may open it and check unused + tags before taking it. If they do not take it, there is no refund.",
        ]
      : []),
    "Refund only after we receive and inspect, to the original payment method. No exchange.",
    "If inspection does not pass: no refund. We do not send the piece back unless you email within 7 days and pay postage.",
    opts.returnFeeLabel
      ? `A return fee of ${opts.returnFeeLabel} applies for this reason.`
      : "",
  ].filter(Boolean);
}

export function ticketKindLabel(t: {
  type?: string | null;
  category?: string | null;
}): string {
  if (t.type === "RETURN") return "Return";
  if (t.type === "REFUND_REQUEST") return "Refund";
  if (t.category === "CANCEL_ORDER") return "Cancel";
  return "Support";
}

export function ticketStatusLabel(status: string): string {
  switch (status) {
    case "OPEN":
    case "IN_PROGRESS":
      return "Open";
    case "AWAITING_SHIPMENT":
      return "Awaiting pickup";
    case "RECEIVED":
      return "Received";
    case "RESOLVED":
      return "Resolved";
    case "CLOSED":
      return "Closed";
    case "REJECTED":
      return "Rejected";
    default:
      return status.replace(/_/g, " ");
  }
}

/** One-line refund stage for the order Money back card. */
export function refundStageLabel(status: string): string {
  switch (status) {
    case "OPEN":
    case "IN_PROGRESS":
      return "Requested";
    case "AWAITING_SHIPMENT":
    case "RECEIVED":
      return "Approved";
    case "RESOLVED":
    case "CLOSED":
      return "Paid";
    case "REJECTED":
      return "Declined";
    default:
      return ticketStatusLabel(status);
  }
}

export function customerTicketAuthor(kind: string): string {
  if (kind === "CUSTOMER") return "You";
  if (kind === "STAFF") return "YYEKAH";
  return "Update";
}

/** Strip warehouse / finance jargon from customer-facing ticket threads. */
export function customerTicketBody(kind: string, body: string): string {
  const text = body.trim();
  if (!text) return text;
  const jargon =
    /awaiting finance|\bfinance\b|\binward\b|warehouse code|\bpaise\b|\brvp\b|\bawb\b/i.test(
      text,
    );
  const s = text.toLowerCase();
  const qaFail =
    s.includes("qa fail") ||
    s.includes("could not approve") ||
    s.includes("not approve") ||
    s.includes("no refund");
  if (qaFail) {
    if (!jargon && s.includes("we could not approve")) return text;
    return "We could not approve this return. There is no refund.";
  }
  if (kind === "SYSTEM" && !jargon) return text;
  const ops = kind === "SYSTEM" || jargon;
  if (!ops) return text;
  if (s.includes("reject") || s.includes("declin")) {
    return "We could not proceed with this request. See the note on your order.";
  }
  if (s.includes("refund") && (s.includes("paid") || s.includes("complete"))) {
    return "A refund was paid to your original payment method.";
  }
  if (s.includes("refund")) {
    return "Your refund is in progress. Follow status on your order page.";
  }
  if (s.includes("return") || s.includes("inward") || s.includes("inspect")) {
    return "We have an update on your return. Follow progress on your order page.";
  }
  if (s.includes("awb") || s.includes("rvp") || s.includes("pickup")) {
    return "Return shipping is arranged. Follow progress on your order page.";
  }
  if (kind === "SYSTEM") {
    return "There is an update on your request. Follow status on your order page.";
  }
  return text;
}

export function isReturnNotApproved(t: SupportTicket): boolean {
  if (t.type !== "RETURN") return false;
  if (t.status === "REJECTED") return true;
  const last = [...(t.messages ?? [])]
    .reverse()
    .find((m) => m.authorKind === "SYSTEM" || m.authorKind === "STAFF");
  const body = (last?.body || t.message || "").toLowerCase();
  return /could not approve|qa fail|no refund/.test(body);
}

export function returnNotApprovedNote(t: SupportTicket): string {
  const last = [...(t.messages ?? [])]
    .reverse()
    .find((m) => m.authorKind === "SYSTEM" || m.authorKind === "STAFF");
  if (last?.body) return customerTicketBody(last.authorKind, last.body);
  return "We could not approve this return. There is no refund.";
}

export function customerCanCancelReturn(t: SupportTicket): boolean {
  if (typeof t.canCancelReturn === "boolean") return t.canCancelReturn;
  if (t.type !== "RETURN") return false;
  if (!["OPEN", "IN_PROGRESS", "AWAITING_SHIPMENT"].includes(t.status)) {
    return false;
  }
  if (t.receivedAt || t.inspectedAt) return false;
  const rvp = t.rvpStatus;
  if (rvp === "IN_TRANSIT" || rvp === "DELIVERED_TO_WAREHOUSE") return false;
  return true;
}
