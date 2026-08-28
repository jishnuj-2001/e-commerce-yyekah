import type { ConfigService } from '@nestjs/config';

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

/** Fallback when env From not set (use verified SES identity in sandbox). */
export const DEFAULT_FROM_FALLBACK = 'YYEKAH <hello@yyekah.com>';

/** Absolute HTTPS logo for email clients (CloudFront brand assets). */
export const DEFAULT_EMAIL_LOGO_URL =
  'https://d3dkk5ij56181z.cloudfront.net/brand/logo-ink.png';

/** Default per-category From addresses (verify in SES before prod). */
export const DEFAULT_FROM_ADDRESSES: Record<EmailCategory, string> = {
  ORDERS: 'orders@yyekah.com',
  SUPPORT: 'support@yyekah.com',
  AUTH: 'hello@yyekah.com',
  ANNOUNCEMENTS: 'hello@yyekah.com',
};

/** SES template names (deploy via scripts/deploy-ses-templates.ts). */
export const SES_TEMPLATES = {
  ORDER_CONFIRMED: 'yyekah-order-confirmed',
  ORDER_CANCELLED: 'yyekah-order-cancelled',
  EMAIL_OTP: 'yyekah-email-otp',
  SUPPORT_REPLY: 'yyekah-support-reply',
  SUPPORT_STATUS: 'yyekah-support-status',
} as const;

/** Events that always send when outbound is not paused (no Console toggles). */
export const ALWAYS_ENABLED_EVENTS: Set<EmailEvent> = new Set([
  'ORDER_CONFIRMED',
  'ORDER_CANCELLED',
  'EMAIL_OTP',
  'SUPPORT_REPLY',
  'SUPPORT_TICKET_OPENED',
  'SUPPORT_APPROVED',
  'SUPPORT_RETURN_LABEL',
  'SUPPORT_REJECTED',
  'SUPPORT_RECEIVED',
  'SUPPORT_REFUND_PENDING',
  'SUPPORT_REFUND_PAID',
  'SUPPORT_RESOLVED',
  'SUPPORT_CLOSED',
  'ANNOUNCEMENT_SEND',
]);

export function defaultFromAddresses(): Record<EmailCategory, string> {
  return fromAddressesFromEnv();
}

const ENV_FROM_KEYS: Record<EmailCategory, string> = {
  ORDERS: 'EMAIL_FROM_ORDERS',
  AUTH: 'EMAIL_FROM_AUTH',
  SUPPORT: 'EMAIL_FROM_SUPPORT',
  ANNOUNCEMENTS: 'EMAIL_FROM_ANNOUNCEMENTS',
};

/** Merge DEFAULT_FROM_ADDRESSES with optional per-category env overrides. */
export function fromAddressesFromEnv(
  config?: ConfigService,
): Record<EmailCategory, string> {
  const out = { ...DEFAULT_FROM_ADDRESSES };
  if (!config) return out;
  for (const cat of EMAIL_CATEGORIES) {
    const raw = (config.get<string>(ENV_FROM_KEYS[cat]) || '').trim();
    if (raw) out[cat] = raw;
  }
  return out;
}

/** Dev SES sandbox — overrides all category From addresses when set. */
export function sandboxFromAddress(config?: ConfigService): string | null {
  if (!config) return null;
  const raw = (config.get<string>('EMAIL_SANDBOX_FROM') || '').trim();
  if (!raw) return null;
  if (raw.includes('<')) return raw;
  return `YYEKAH <${raw}>`;
}

/** Apply sandbox From to every category (plain email or formatted header). */
export function applySandboxFromOverride(
  map: Record<EmailCategory, string>,
  config?: ConfigService,
): Record<EmailCategory, string> {
  const sandbox = sandboxFromAddress(config);
  if (!sandbox) return map;
  const plain = sandbox.includes('<')
    ? sandbox.replace(/^[^<]*<([^>]+)>$/, '$1').trim()
    : sandbox;
  const next = { ...map };
  for (const cat of EMAIL_CATEGORIES) {
    next[cat] = plain;
  }
  return next;
}
