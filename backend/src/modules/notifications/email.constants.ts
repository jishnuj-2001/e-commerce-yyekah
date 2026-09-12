import type { ConfigService } from '@nestjs/config';

export const EMAIL_CATEGORIES = [
  'ORDERS',
  'SUPPORT',
  'AUTH',
  'ANNOUNCEMENTS',
  'CATALOG',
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
  'PRODUCT_QUESTION_ANSWERED',
  'PRODUCT_QUESTION_REJECTED',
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
  ORDER_PACK_FAILED: { category: 'ORDERS', label: "Couldn't ship" },
  SUPPORT_TICKET_OPENED: { category: 'SUPPORT', label: 'Ticket opened' },
  SUPPORT_REPLY: { category: 'SUPPORT', label: 'Staff reply' },
  SUPPORT_APPROVED: { category: 'SUPPORT', label: 'Return approved' },
  SUPPORT_RETURN_LABEL: { category: 'SUPPORT', label: 'Return label' },
  SUPPORT_REJECTED: { category: 'SUPPORT', label: 'Refund / ticket rejected' },
  SUPPORT_RECEIVED: { category: 'SUPPORT', label: 'Return received' },
  SUPPORT_REFUND_PENDING: { category: 'SUPPORT', label: 'Refund pending finance' },
  SUPPORT_REFUND_PAID: { category: 'SUPPORT', label: 'Refund paid' },
  SUPPORT_RESOLVED: { category: 'SUPPORT', label: 'Ticket resolved' },
  SUPPORT_CLOSED: { category: 'SUPPORT', label: 'Ticket closed' },
  EMAIL_OTP: { category: 'AUTH', label: 'Email OTP' },
  SMS_OTP: { category: 'AUTH', label: 'SMS OTP' },
  ANNOUNCEMENT_SEND: { category: 'ANNOUNCEMENTS', label: 'Announcement' },
  PRODUCT_QUESTION_ANSWERED: {
    category: 'CATALOG',
    label: 'Product question answered',
  },
  PRODUCT_QUESTION_REJECTED: {
    category: 'CATALOG',
    label: 'Product question not published',
  },
};

export const EMAIL_CATEGORY_LABELS: Record<EmailCategory, string> = {
  ORDERS: 'Orders',
  SUPPORT: 'Support',
  AUTH: 'Auth',
  ANNOUNCEMENTS: 'Announcements',
  CATALOG: 'Catalog',
};

/**
 * Events with a real Nest `sendEmail` caller. Console toggles hide the rest
 * (packed / SMS OTP have no sender; OTP is always on). Refund-paid mail is
 * retired — payout status is on the order page.
 */
export const LIVE_EMAIL_EVENTS: EmailEvent[] = [
  'ORDER_CONFIRMED',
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
  'SUPPORT_RESOLVED',
  'SUPPORT_CLOSED',
  'ANNOUNCEMENT_SEND',
  'PRODUCT_QUESTION_ANSWERED',
  'PRODUCT_QUESTION_REJECTED',
];

export const LIVE_EMAIL_EVENT_SET: Set<EmailEvent> = new Set(LIVE_EMAIL_EVENTS);

/** Categories that still have a live toggleable event (Auth is locked / always-on OTP). */
export const CONSOLE_EMAIL_CATEGORIES: EmailCategory[] = EMAIL_CATEGORIES.filter(
  (c) => c !== 'AUTH',
);

export function defaultCategoryEnabled(): Record<EmailCategory, boolean> {
  return {
    ORDERS: true,
    SUPPORT: true,
    AUTH: true,
    ANNOUNCEMENTS: true,
    CATALOG: true,
  };
}

/** Fallback when env From not set (use verified SES identity in sandbox). */
export const DEFAULT_FROM_FALLBACK = 'YYEKAH <hello@yyekah.com>';

/** Absolute HTTPS logo for email clients (CloudFront brand assets). */
export const DEFAULT_EMAIL_LOGO_URL =
  'https://d3dkk5ij56181z.cloudfront.net/brand/logo-ink.png';

export const DEFAULT_FROM_MAILBOX = 'hello@yyekah.com';

/** All categories send from hello@ — including orders. */
export const DEFAULT_FROM_ADDRESSES: Record<EmailCategory, string> = {
  ORDERS: DEFAULT_FROM_MAILBOX,
  SUPPORT: DEFAULT_FROM_MAILBOX,
  AUTH: DEFAULT_FROM_MAILBOX,
  ANNOUNCEMENTS: DEFAULT_FROM_MAILBOX,
  CATALOG: DEFAULT_FROM_MAILBOX,
};

/** Events that always send even when outbound is paused. */
export const ALWAYS_ENABLED_EVENTS: Set<EmailEvent> = new Set(['EMAIL_OTP']);

/** Default event toggles — confirmed / shipped / delivered / cancelled on. */
export function defaultEventEnabled(): Record<EmailEvent, boolean> {
  const off: EmailEvent[] = [
    'ORDER_PACKED',
    'SUPPORT_TICKET_OPENED',
  ];
  return Object.fromEntries(
    EMAIL_EVENTS.map((e) => [e, !off.includes(e)]),
  ) as Record<EmailEvent, boolean>;
}

export function defaultFromAddresses(): Record<EmailCategory, string> {
  return fromAddressesFromEnv();
}

const ENV_FROM_KEYS: Record<EmailCategory, string> = {
  ORDERS: 'EMAIL_FROM_ORDERS',
  AUTH: 'EMAIL_FROM_AUTH',
  SUPPORT: 'EMAIL_FROM_SUPPORT',
  ANNOUNCEMENTS: 'EMAIL_FROM_ANNOUNCEMENTS',
  CATALOG: 'EMAIL_FROM_CATALOG',
};

const MAILBOX_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Bare mailbox or `Name <user@domain>` — used to validate Console From fields. */
export function parseMailboxAddress(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const angled = /^[^<]*<([^>]+)>$/.exec(trimmed);
  const addr = (angled ? angled[1] : trimmed).trim().toLowerCase();
  return MAILBOX_RE.test(addr) ? addr : null;
}

/** Map leftover orders@ to hello@. */
export function canonicalFromMailbox(raw: string): string {
  const mailbox = parseMailboxAddress(raw);
  if (mailbox === 'orders@yyekah.com') return DEFAULT_FROM_MAILBOX;
  return mailbox || raw.trim();
}

/** Merge DEFAULT_FROM_ADDRESSES with optional per-category env overrides. */
export function fromAddressesFromEnv(
  config?: ConfigService,
): Record<EmailCategory, string> {
  const out = { ...DEFAULT_FROM_ADDRESSES };
  if (!config) return out;
  for (const cat of EMAIL_CATEGORIES) {
    const raw = (config.get<string>(ENV_FROM_KEYS[cat]) || '').trim();
    if (raw) out[cat] = canonicalFromMailbox(raw);
    else out[cat] = canonicalFromMailbox(out[cat]);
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
