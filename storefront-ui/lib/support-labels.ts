import type { SupportTicket } from "@/lib/customer-api";

export const CANCEL_RETURN_CONFIRM =
  "You can cancel until pickup. After the courier collects the parcel, we inspect it and then process the refund.";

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
