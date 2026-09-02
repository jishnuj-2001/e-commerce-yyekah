import { OrderStatus, RefundStatus } from '@prisma/client';

export type TimelineEvent = {
  status:
    | OrderStatus
    | 'PLACED'
    | 'REFUND_PENDING'
    | 'REFUND_COMPLETED'
    | 'REFUND_FAILED'
    | 'RETURN_REQUESTED'
    | 'RVP_SCHEDULED'
    | 'RETURN_RECEIVED';
  label: string;
  detail: string;
  at: string;
};

const STATUS_LABEL: Record<OrderStatus, string> = {
  PENDING_PAYMENT: 'Awaiting payment',
  PAID: 'Paid',
  CONFIRMED: 'Confirmed',
  CANCEL_REQUESTED: 'Cancel requested',
  PACKED: 'Packed',
  PARTIALLY_SHIPPED: 'Partially shipped',
  SHIPPED: 'Shipped',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
  FAILED_PAYMENT: 'Payment failed',
};

export function orderStatusLabel(status: OrderStatus): string {
  return STATUS_LABEL[status] ?? status;
}

const REFUND_LABEL: Record<RefundStatus, string> = {
  NONE: '',
  PENDING: 'Refund initiated',
  PROCESSING: 'Refund processing',
  COMPLETED: 'Refund completed',
  FAILED: 'Refund failed',
};

export function formatPaymentMethod(
  method?: string | null,
  status?: OrderStatus,
): string {
  if (
    status === OrderStatus.PENDING_PAYMENT ||
    status === OrderStatus.CANCELLED ||
    status === OrderStatus.FAILED_PAYMENT
  ) {
    if (!method) return status === OrderStatus.CANCELLED ? 'Not charged' : 'Pending';
  }
  if (!method) return 'Prepaid';
  const m = method.toLowerCase();
  if (m === 'mock') return 'Test payment';
  if (m === 'razorpay') return 'Razorpay';
  if (m === 'cod') return 'Cash on delivery';
  return method.charAt(0).toUpperCase() + method.slice(1);
}

export function buildOrderTimeline(order: {
  status: OrderStatus;
  createdAt: Date;
  paidAt: Date | null;
  updatedAt: Date;
  refundStatus?: RefundStatus;
  refundAmountPaise?: number | null;
  refundedAt?: Date | null;
  refundDetail?: string | null;
  trackingNumber?: string | null;
  courier?: string | null;
  statusEvents?: { status: OrderStatus; note: string | null; createdAt: Date }[];
}): TimelineEvent[] {
  const events: TimelineEvent[] = [];

  if (order.statusEvents?.length) {
    const placed: TimelineEvent = {
      status: 'PLACED',
      label: 'Order placed',
      detail: 'We received your order.',
      at: order.createdAt.toISOString(),
    };
    const fromEvents = order.statusEvents.map((e) => ({
      status: e.status,
      label: STATUS_LABEL[e.status] ?? e.status,
      detail: e.note || defaultDetail(e.status, order),
      at: e.createdAt.toISOString(),
    }));
    events.push(placed, ...fromEvents);
  } else {
    events.push({
      status: 'PLACED',
      label: 'Order placed',
      detail: 'We received your order.',
      at: order.createdAt.toISOString(),
    });

    if (order.paidAt && order.status !== OrderStatus.PENDING_PAYMENT) {
      events.push({
        status: OrderStatus.PAID,
        label: STATUS_LABEL.PAID,
        detail: 'Payment captured successfully.',
        at: order.paidAt.toISOString(),
      });
    }

    const flow: OrderStatus[] = [
      OrderStatus.CONFIRMED,
      OrderStatus.PACKED,
      OrderStatus.SHIPPED,
      OrderStatus.DELIVERED,
    ];
    const idx = flow.indexOf(order.status);
    for (let i = 0; i <= idx; i++) {
      const st = flow[i];
      events.push({
        status: st,
        label: STATUS_LABEL[st],
        detail: defaultDetail(st, order),
        at: order.updatedAt.toISOString(),
      });
    }
  }

  const hasCancelledEvent = events.some((e) => e.status === OrderStatus.CANCELLED);
  const hasFailedEvent = events.some(
    (e) => e.status === OrderStatus.FAILED_PAYMENT,
  );

  if (order.status === OrderStatus.CANCELLED && !hasCancelledEvent) {
    events.push({
      status: OrderStatus.CANCELLED,
      label: STATUS_LABEL.CANCELLED,
      detail: order.refundStatus && order.refundStatus !== RefundStatus.NONE
        ? 'Order cancelled. Refund is being processed.'
        : 'Payment was cancelled. No charge was made.',
      at: order.updatedAt.toISOString(),
    });
  }

  if (order.status === OrderStatus.FAILED_PAYMENT && !hasFailedEvent) {
    events.push({
      status: OrderStatus.FAILED_PAYMENT,
      label: STATUS_LABEL.FAILED_PAYMENT,
      detail: 'Payment failed. No charge was made.',
      at: order.updatedAt.toISOString(),
    });
  }

  appendRefundEvents(events, order);

  return events;
}

/** Append return / RVP milestones from open return tickets. */
export function appendReturnCareEvents(
  events: TimelineEvent[],
  tickets: {
    type: string;
    status: string;
    createdAt: Date;
    approvedAt?: Date | null;
    receivedAt?: Date | null;
    returnLabelAwb?: string | null;
    rvpStatus?: string | null;
  }[],
): TimelineEvent[] {
  for (const t of tickets) {
    if (t.type !== 'RETURN') continue;
    events.push({
      status: 'RETURN_REQUESTED',
      label: 'Return requested',
      detail: 'We received your return request.',
      at: t.createdAt.toISOString(),
    });
    if (t.approvedAt) {
      const self = t.returnLabelAwb?.startsWith('SELF-');
      events.push({
        status: 'RVP_SCHEDULED',
        label: self ? 'Self-ship approved' : 'Reverse pickup scheduled',
        detail: self
          ? 'Ship the parcel back and share tracking on your ticket.'
          : t.returnLabelAwb
            ? `Courier pickup AWB ${t.returnLabelAwb}.`
            : 'Courier will collect your return.',
        at: t.approvedAt.toISOString(),
      });
    }
    if (t.receivedAt || t.status === 'RECEIVED' || t.rvpStatus === 'DELIVERED_TO_WAREHOUSE') {
      events.push({
        status: 'RETURN_RECEIVED',
        label: 'Return received',
        detail: 'Parcel received at warehouse — inspection pending.',
        at: (t.receivedAt ?? t.approvedAt ?? t.createdAt).toISOString(),
      });
    }
  }
  return events;
}

function appendRefundEvents(
  events: TimelineEvent[],
  order: {
    refundStatus?: RefundStatus;
    refundAmountPaise?: number | null;
    refundedAt?: Date | null;
    updatedAt: Date;
    /** Optional coupon-aware detail line(s) for the customer timeline. */
    refundDetail?: string | null;
  },
) {
  const rs = order.refundStatus ?? RefundStatus.NONE;
  if (rs === RefundStatus.NONE) return;

  const amt =
    order.refundAmountPaise != null
      ? `₹${(order.refundAmountPaise / 100).toLocaleString('en-IN', {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })}`
      : '';
  const at = (order.refundedAt ?? order.updatedAt).toISOString();
  const extra = order.refundDetail?.trim();

  if (rs === RefundStatus.PENDING || rs === RefundStatus.PROCESSING) {
    events.push({
      status: 'REFUND_PENDING',
      label: REFUND_LABEL[rs],
      detail: extra
        ? extra
        : amt
          ? `We're processing your ${amt} refund to the original payment method.`
          : 'Refund initiated to your original payment method.',
      at,
    });
  } else if (rs === RefundStatus.COMPLETED) {
    events.push({
      status: 'REFUND_COMPLETED',
      label: REFUND_LABEL.COMPLETED,
      detail: extra
        ? extra
        : amt
          ? `${amt} refunded to your original payment method.`
          : 'Refund completed to your original payment method.',
      at,
    });
  } else if (rs === RefundStatus.FAILED) {
    events.push({
      status: 'REFUND_FAILED',
      label: REFUND_LABEL.FAILED,
      detail: 'Refund could not be processed. Our team will contact you.',
      at,
    });
  }
}

function defaultDetail(
  status: OrderStatus,
  order: { trackingNumber?: string | null; courier?: string | null },
): string {
  if (status === OrderStatus.SHIPPED && order.trackingNumber) {
    return `Tracking no. ${order.trackingNumber}. On the way to you.`;
  }
  if (status === OrderStatus.PACKED) return 'Packed and ready to ship.';
  if (status === OrderStatus.CONFIRMED)
    return 'We’re preparing your order for dispatch.';
  if (status === OrderStatus.PARTIALLY_SHIPPED)
    return 'Some packs have shipped; others are still preparing.';
  if (status === OrderStatus.DELIVERED) return 'Handed over successfully.';
  return STATUS_LABEL[status] ?? status;
}
