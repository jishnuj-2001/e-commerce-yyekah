import { SupportTicketStatus, SupportTicketType } from '@prisma/client';

/** Open / in-flight tickets that reserve refund capacity (not yet paid or rejected). */
export const REFUND_OPEN_STATUSES: SupportTicketStatus[] = [
  SupportTicketStatus.OPEN,
  SupportTicketStatus.IN_PROGRESS,
  SupportTicketStatus.AWAITING_SHIPMENT,
  SupportTicketStatus.RECEIVED,
];

export type RefundTicketSlice = {
  id: string;
  type: SupportTicketType;
  status: SupportTicketStatus;
  refundAmountPaise: number | null;
  /** Set only when money actually moved (Razorpay or manual_* id). */
  razorpayRefundId?: string | null;
};

function ticketPaidOut(t: RefundTicketSlice): boolean {
  return Boolean(t.razorpayRefundId);
}

/**
 * Sum of REFUND_REQUEST amounts that count against remaining refundable.
 * - Open/in-flight tickets reserve capacity.
 * - Paid tickets (RESOLVED/CLOSED with razorpayRefundId) consume capacity.
 * - CLOSED/REJECTED without a payout id do not count (voided / rolled back).
 */
export function sumCountableRefundPaise(
  tickets: RefundTicketSlice[],
  excludeTicketId?: string,
): number {
  let sum = 0;
  for (const t of tickets) {
    if (t.type !== SupportTicketType.REFUND_REQUEST) continue;
    if (excludeTicketId && t.id === excludeTicketId) continue;
    const open = REFUND_OPEN_STATUSES.includes(t.status);
    const paid =
      ticketPaidOut(t) &&
      (t.status === SupportTicketStatus.RESOLVED ||
        t.status === SupportTicketStatus.CLOSED);
    if (!open && !paid) continue;
    sum += Math.max(0, t.refundAmountPaise ?? 0);
  }
  return sum;
}

export function remainingRefundablePaise(
  orderTotalPaise: number,
  tickets: RefundTicketSlice[],
  excludeTicketId?: string,
): number {
  return Math.max(
    0,
    orderTotalPaise - sumCountableRefundPaise(tickets, excludeTicketId),
  );
}

/**
 * Completed refunds only — source of truth for order.refundAmountPaise after approve.
 * Requires a payout id so CLOSED-without-pay (ops rollback) is excluded.
 */
export function sumCompletedRefundPaise(tickets: RefundTicketSlice[]): number {
  let sum = 0;
  for (const t of tickets) {
    if (t.type !== SupportTicketType.REFUND_REQUEST) continue;
    if (!ticketPaidOut(t)) continue;
    if (
      t.status !== SupportTicketStatus.RESOLVED &&
      t.status !== SupportTicketStatus.CLOSED
    ) {
      continue;
    }
    sum += Math.max(0, t.refundAmountPaise ?? 0);
  }
  return sum;
}
