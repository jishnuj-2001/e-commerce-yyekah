export const EMAIL_CATEGORIES = [
  'ORDERS',
  'SUPPORT',
  'AUTH',
  'ANNOUNCEMENTS',
] as const;

export type EmailCategory = (typeof EMAIL_CATEGORIES)[number];

export const EMAIL_EVENTS = [
  'ORDER_CONFIRMED',
  'ORDER_PACKED',
  'ORDER_SHIPPED',
  'ORDER_DELIVERED',
  'ORDER_CANCELLED',
  'ORDER_PACK_FAILED',
  'SUPPORT_TICKET_OPENED',
  'SUPPORT_REPLY',
  'SUPPORT_APPROVED',
  'SUPPORT_RETURN_LABEL',
  'SUPPORT_REJECTED',
  'SUPPORT_RECEIVED',
  'SUPPORT_REFUND_PENDING',
  'SUPPORT_REFUND_PAID',
  'SUPPORT_RESOLVED',
  'SUPPORT_CLOSED',
  'EMAIL_OTP',
  'SMS_OTP',
  'ANNOUNCEMENT_SEND',
] as const;

export type EmailEvent = (typeof EMAIL_EVENTS)[number];

export const EMAIL_EVENT_META: Record<
  EmailEvent,
  { category: EmailCategory; label: string }
> = {
  ORDER_CONFIRMED: { category: 'ORDERS', label: 'Order confirmed' },
  ORDER_PACKED: { category: 'ORDERS', label: 'Order packed' },
  ORDER_SHIPPED: { category: 'ORDERS', label: 'Order shipped' },
  ORDER_DELIVERED: { category: 'ORDERS', label: 'Order delivered' },
  ORDER_CANCELLED: { category: 'ORDERS', label: 'Order cancelled' },
  ORDER_PACK_FAILED: { category: 'ORDERS', label: 'Pack undeliverable' },
  SUPPORT_TICKET_OPENED: { category: 'SUPPORT', label: 'Ticket opened' },
  SUPPORT_REPLY: { category: 'SUPPORT', label: 'Staff reply' },
  SUPPORT_APPROVED: { category: 'SUPPORT', label: 'Return approved' },
  SUPPORT_RETURN_LABEL: { category: 'SUPPORT', label: 'Return label' },
  SUPPORT_REJECTED: { category: 'SUPPORT', label: 'Ticket rejected' },
  SUPPORT_RECEIVED: { category: 'SUPPORT', label: 'Return received' },
  SUPPORT_REFUND_PENDING: { category: 'SUPPORT', label: 'Refund pending finance' },
  SUPPORT_REFUND_PAID: { category: 'SUPPORT', label: 'Refund paid' },
  SUPPORT_RESOLVED: { category: 'SUPPORT', label: 'Ticket resolved' },
  SUPPORT_CLOSED: { category: 'SUPPORT', label: 'Ticket closed' },
  EMAIL_OTP: { category: 'AUTH', label: 'Email OTP' },
  SMS_OTP: { category: 'AUTH', label: 'SMS OTP' },
  ANNOUNCEMENT_SEND: { category: 'ANNOUNCEMENTS', label: 'Announcement' },
};

export const EMAIL_CATEGORY_LABELS: Record<EmailCategory, string> = {
  ORDERS: 'Orders',
  SUPPORT: 'Support',
  AUTH: 'Auth',
  ANNOUNCEMENTS: 'Announcements',
};

export function defaultCategoryEnabled(): Record<EmailCategory, boolean> {
  return {
    ORDERS: true,
    SUPPORT: true,
    AUTH: true,
    ANNOUNCEMENTS: true,
  };
}

export function defaultEventEnabled(): Record<EmailEvent, boolean> {
  return Object.fromEntries(
    EMAIL_EVENTS.map((e) => [e, true]),
  ) as Record<EmailEvent, boolean>;
}

export const PILOT_FROM = 'YYEKAH <onboarding@resend.dev>';

/** Absolute HTTPS logo for email clients (CloudFront brand assets). */
export const DEFAULT_EMAIL_LOGO_URL =
  'https://d3dkk5ij56181z.cloudfront.net/brand/logo-ink.png';
