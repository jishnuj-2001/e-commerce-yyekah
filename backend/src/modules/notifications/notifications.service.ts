import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EmailSendOutcome, Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import {
  defaultCategoryEnabled,
  defaultEventEnabled,
  DEFAULT_EMAIL_LOGO_URL,
  EMAIL_EVENT_META,
  EmailCategory,
  EmailEvent,
  PILOT_FROM,
} from './email.constants';
import { escapeEmailText, wrapBrandedEmail } from './email-layout';

export type SendEmailResult = {
  ok: boolean;
  mock: boolean;
  skipped?: boolean;
  error?: string;
  providerId?: string;
};

type EmailSettingsRow = {
  categoryEnabled: unknown;
  eventEnabled: unknown;
  outboundPaused: boolean;
  fromName: string | null;
  fromAddress: string | null;
  logoUrl: string | null;
  requireTrackingForShipped: boolean;
  supportReplyEmailDefault: boolean;
  dailySoftCap: number;
};

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);
  private settingsCache: { at: number; row: EmailSettingsRow } | null = null;

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  async getOrCreateSettings() {
    const existing = await this.prisma.emailSettings.findUnique({
      where: { id: 'default' },
    });
    if (existing) return existing;
    return this.prisma.emailSettings.create({
      data: {
        id: 'default',
        categoryEnabled: defaultCategoryEnabled(),
        eventEnabled: defaultEventEnabled(),
        logoUrl: DEFAULT_EMAIL_LOGO_URL,
      },
    });
  }

  invalidateSettingsCache() {
    this.settingsCache = null;
  }

  private async loadSettings(): Promise<EmailSettingsRow> {
    const now = Date.now();
    if (this.settingsCache && now - this.settingsCache.at < 15_000) {
      return this.settingsCache.row;
    }
    const row = await this.getOrCreateSettings();
    this.settingsCache = { at: now, row };
    return row;
  }

  private asBoolMap(raw: unknown): Record<string, boolean> {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    const out: Record<string, boolean> = {};
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      if (typeof v === 'boolean') out[k] = v;
    }
    return out;
  }

  async isEventEnabled(event: EmailEvent): Promise<boolean> {
    const settings = await this.loadSettings();
    const meta = EMAIL_EVENT_META[event];
    if (settings.outboundPaused && event !== 'EMAIL_OTP' && event !== 'SMS_OTP') {
      return false;
    }
    const cats = {
      ...defaultCategoryEnabled(),
      ...this.asBoolMap(settings.categoryEnabled),
    };
    const events = {
      ...defaultEventEnabled(),
      ...this.asBoolMap(settings.eventEnabled),
    };
    if (cats[meta.category] === false) return false;
    if (events[event] === false) return false;
    return true;
  }

  async getSupportReplyEmailDefault(): Promise<boolean> {
    const s = await this.loadSettings();
    return s.supportReplyEmailDefault !== false;
  }

  async getRequireTrackingForShipped(): Promise<boolean> {
    const s = await this.loadSettings();
    return s.requireTrackingForShipped !== false;
  }

  resolveTransport(): 'mock' | 'resend' {
    return this.resolveResendApiKey() ? 'resend' : 'mock';
  }

  resolveFromAddress(settings?: EmailSettingsRow): string {
    const envFrom = (this.config.get<string>('EMAIL_FROM') || '').trim();
    if (settings?.fromAddress?.trim()) {
      const name = settings.fromName?.trim() || 'YYEKAH';
      const addr = settings.fromAddress.trim();
      if (addr.includes('<')) return addr;
      return `${name} <${addr}>`;
    }
    return envFrom || PILOT_FROM;
  }

  usingTestDomain(from?: string): boolean {
    const f = from || this.resolveFromAddress();
    return /resend\.dev|resend\.app/i.test(f);
  }

  async sendEmail(params: {
    to: string;
    subject: string;
    html: string;
    text?: string;
    category: EmailCategory;
    event: EmailEvent;
    meta?: Record<string, unknown>;
    /** Pre-wrapped branded HTML; if false, wrap body */
    branded?: boolean;
    attachments?: { name: string; contentType: string; dataUrl: string }[];
  }): Promise<SendEmailResult> {
    const email = params.to?.trim().toLowerCase();
    if (!email || !email.includes('@')) {
      return { ok: false, mock: true, error: 'Invalid email address' };
    }

    const enabled = await this.isEventEnabled(params.event);
    if (!enabled) {
      this.logger.log(
        `[email:skipped] event=${params.event} To=${email} Subject=${params.subject}`,
      );
      await this.logSend({
        category: params.category,
        event: params.event,
        outcome: EmailSendOutcome.SKIPPED,
        toEmail: email,
        subject: params.subject,
        meta: params.meta,
      });
      return { ok: true, mock: false, skipped: true };
    }

    const settings = await this.loadSettings();
    const apiKey = this.resolveResendApiKey();
    const from = this.resolveFromAddress(settings);
    const logoUrl =
      settings.logoUrl?.trim() ||
      (this.config.get<string>('EMAIL_LOGO_URL') || '').trim() ||
      DEFAULT_EMAIL_LOGO_URL;
    const html =
      params.branded === false
        ? params.html
        : wrapBrandedEmail({ bodyHtml: params.html, logoUrl });

    const resendAttachments = (params.attachments ?? [])
      .slice(0, 3)
      .map((a) => {
        const match = /^data:([^;]+);base64,(.+)$/i.exec(a.dataUrl || '');
        if (!match) return null;
        return {
          filename: a.name?.slice(0, 120) || 'attachment',
          content: match[2],
          content_type: a.contentType || match[1],
        };
      })
      .filter((a): a is NonNullable<typeof a> => Boolean(a));

    if (!apiKey) {
      this.logger.log(
        `[email:mock] event=${params.event} To=${email} Subject=${params.subject}` +
          (resendAttachments.length
            ? ` attachments=${resendAttachments.length}`
            : ''),
      );
      await this.logSend({
        category: params.category,
        event: params.event,
        outcome: EmailSendOutcome.MOCK,
        toEmail: email,
        subject: params.subject,
        meta: params.meta,
      });
      return { ok: true, mock: true };
    }

    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from,
          to: [email],
          subject: params.subject,
          html,
          text: params.text,
          ...(resendAttachments.length
            ? { attachments: resendAttachments }
            : {}),
        }),
      });
      if (!res.ok) {
        const text = await res.text();
        this.logger.warn(`Resend failed: ${res.status} ${text}`);
        await this.logSend({
          category: params.category,
          event: params.event,
          outcome: EmailSendOutcome.FAILED,
          toEmail: email,
          subject: params.subject,
          error: `Resend ${res.status}: ${text.slice(0, 200)}`,
          meta: params.meta,
        });
        return {
          ok: false,
          mock: false,
          error: `Resend ${res.status}: ${text.slice(0, 200)}`,
        };
      }
      const body = (await res.json().catch(() => null)) as {
        id?: string;
      } | null;
      this.logger.log(
        `[email:resend] event=${params.event} To=${email} Subject=${params.subject}${body?.id ? ` id=${body.id}` : ''}`,
      );
      await this.logSend({
        category: params.category,
        event: params.event,
        outcome: EmailSendOutcome.SENT,
        toEmail: email,
        subject: params.subject,
        providerId: body?.id,
        meta: params.meta,
      });
      return { ok: true, mock: false, providerId: body?.id };
    } catch (err) {
      const message = (err as Error).message;
      this.logger.warn(`Resend error: ${message}`);
      await this.logSend({
        category: params.category,
        event: params.event,
        outcome: EmailSendOutcome.FAILED,
        toEmail: email,
        subject: params.subject,
        error: message,
        meta: params.meta,
      });
      return { ok: false, mock: false, error: message };
    }
  }

  private async logSend(row: {
    category: EmailCategory;
    event: EmailEvent;
    outcome: EmailSendOutcome;
    toEmail: string;
    channel?: 'email' | 'sms';
    subject?: string;
    error?: string;
    providerId?: string;
    meta?: Record<string, unknown>;
  }) {
    try {
      await this.prisma.emailSendLog.create({
        data: {
          category: row.category,
          event: row.event,
          channel: row.channel ?? 'email',
          outcome: row.outcome,
          toEmail: row.toEmail,
          subject: row.subject,
          error: row.error,
          providerId: row.providerId,
          meta: (row.meta ?? undefined) as Prisma.InputJsonValue | undefined,
        },
      });
    } catch (e) {
      this.logger.warn(`EmailSendLog write failed: ${(e as Error).message}`);
    }
  }

  async logSmsSend(params: {
    event: EmailEvent;
    to: string;
    outcome: EmailSendOutcome;
    error?: string;
    providerId?: string;
    meta?: Record<string, unknown>;
  }): Promise<void> {
    const meta = EMAIL_EVENT_META[params.event];
    await this.logSend({
      category: meta?.category ?? 'AUTH',
      event: params.event,
      channel: 'sms',
      outcome: params.outcome,
      toEmail: params.to,
      error: params.error,
      providerId: params.providerId,
      meta: params.meta,
    });
  }

  private resolveResendApiKey(): string | undefined {
    const raw = (this.config.get<string>('RESEND_API_KEY') || '').trim();
    if (!raw || raw === 'replace-me' || raw.startsWith('re_replace')) {
      return undefined;
    }
    return raw;
  }

  async sendOrderConfirmation(params: {
    email: string;
    orderNumber: string;
    totalPaise: number;
  }): Promise<SendEmailResult> {
    const totalInr = (params.totalPaise / 100).toFixed(2);
    return this.sendEmail({
      to: params.email,
      category: 'ORDERS',
      event: 'ORDER_CONFIRMED',
      subject: `Order confirmed · ${params.orderNumber}`,
      meta: { orderNumber: params.orderNumber },
      html: `
        <p style="margin:0 0 12px">Thank you for your order.</p>
        <p style="margin:0 0 12px"><strong>${params.orderNumber}</strong> · ₹${totalInr}</p>
        <p style="margin:0">We'll email again when it ships.</p>
      `,
      text: `Order confirmed ${params.orderNumber} · ₹${totalInr}`,
    });
  }

  async sendOrderPacked(params: {
    email: string;
    orderNumber: string;
  }): Promise<SendEmailResult> {
    return this.sendEmail({
      to: params.email,
      category: 'ORDERS',
      event: 'ORDER_PACKED',
      subject: `We're preparing ${params.orderNumber}`,
      meta: { orderNumber: params.orderNumber },
      html: `
        <p style="margin:0 0 12px">Your order <strong>${params.orderNumber}</strong> is being prepared.</p>
        <p style="margin:0">We'll send tracking when it ships.</p>
      `,
      text: `We're preparing ${params.orderNumber}`,
    });
  }

  async sendOrderShipped(params: {
    email: string;
    orderNumber: string;
    trackingNumber?: string | null;
    courier?: string | null;
  }): Promise<SendEmailResult> {
    if (
      (await this.getRequireTrackingForShipped()) &&
      !params.trackingNumber?.trim()
    ) {
      this.logger.log(
        `[email:skipped] ORDER_SHIPPED missing tracking ${params.orderNumber}`,
      );
      return { ok: true, mock: false, skipped: true };
    }
    const track = params.trackingNumber?.trim();
    const courier = params.courier?.trim();
    return this.sendEmail({
      to: params.email,
      category: 'ORDERS',
      event: 'ORDER_SHIPPED',
      subject: `Shipped · ${params.orderNumber}`,
      meta: { orderNumber: params.orderNumber, trackingNumber: track },
      html: `
        <p style="margin:0 0 12px">Your order <strong>${params.orderNumber}</strong> is on its way.</p>
        ${courier ? `<p style="margin:0 0 8px">Courier: ${escapeEmailText(courier)}</p>` : ''}
        ${track ? `<p style="margin:0">Tracking: <strong>${escapeEmailText(track)}</strong></p>` : ''}
        <p style="margin:16px 0 0;font-size:14px;color:#6b6560">Track details also appear in Account → Orders.</p>
      `,
      text: `Shipped ${params.orderNumber}${track ? ` · ${track}` : ''}`,
    });
  }

  async sendOrderDelivered(params: {
    email: string;
    orderNumber: string;
  }): Promise<SendEmailResult> {
    return this.sendEmail({
      to: params.email,
      category: 'ORDERS',
      event: 'ORDER_DELIVERED',
      subject: `Delivered · ${params.orderNumber}`,
      meta: { orderNumber: params.orderNumber },
      html: `
        <p style="margin:0 0 12px">Your order <strong>${params.orderNumber}</strong> was marked delivered.</p>
        <p style="margin:0">We hope you love it. Need help? Open Account → Support.</p>
      `,
      text: `Delivered ${params.orderNumber}`,
    });
  }

  async sendOrderCancelled(params: {
    email: string;
    orderNumber: string;
  }): Promise<SendEmailResult> {
    return this.sendEmail({
      to: params.email,
      category: 'ORDERS',
      event: 'ORDER_CANCELLED',
      subject: `Cancelled · ${params.orderNumber}`,
      meta: { orderNumber: params.orderNumber },
      html: `
        <p style="margin:0 0 12px">Order <strong>${params.orderNumber}</strong> has been cancelled.</p>
        <p style="margin:0">If a refund is due, our Finance team reviews payouts manually — we'll email when paid.</p>
      `,
      text: `Cancelled ${params.orderNumber}`,
    });
  }

  async sendPackFailed(params: {
    email: string;
    orderNumber: string;
    packLabel: string;
    warehouseCode: string;
    reason: string;
    itemNames: string[];
    refundAmountPaise: number;
    refundBreakup?: {
      merchandiseGrossPaise: number;
      discountSharePaise: number;
      merchandiseNetPaise: number;
      shippingPaise: number;
      totalPaise: number;
      couponCode?: string | null;
    };
  }): Promise<SendEmailResult> {
    const items =
      params.itemNames.length > 0
        ? `<ul style="margin:8px 0 12px;padding-left:18px">${params.itemNames
            .map((n) => `<li>${n}</li>`)
            .join('')}</ul>`
        : '';
    const inr = (p: number) =>
      `₹${(p / 100).toLocaleString('en-IN', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`;
    const refundInr = inr(params.refundAmountPaise);
    const b = params.refundBreakup;
    const breakupHtml = b
      ? `<table style="margin:0 0 12px;border-collapse:collapse;font-size:14px;color:#333">
          <tr><td style="padding:2px 12px 2px 0">Items</td><td style="text-align:right">${inr(b.merchandiseGrossPaise)}</td></tr>
          ${
            b.discountSharePaise > 0
              ? `<tr><td style="padding:2px 12px 2px 0">Coupon${b.couponCode ? ` (${b.couponCode})` : ''}</td><td style="text-align:right">−${inr(b.discountSharePaise)}</td></tr>`
              : ''
          }
          ${
            b.shippingPaise > 0
              ? `<tr><td style="padding:2px 12px 2px 0">Delivery for this pack</td><td style="text-align:right">${inr(b.shippingPaise)}</td></tr>`
              : ''
          }
          <tr><td style="padding:6px 12px 2px 0;font-weight:600">Refund</td><td style="padding-top:6px;text-align:right;font-weight:600">${refundInr}</td></tr>
        </table>`
      : `<p style="margin:0 0 12px">Refund: <strong>${refundInr}</strong></p>`;
    return this.sendEmail({
      to: params.email,
      category: 'ORDERS',
      event: 'ORDER_PACK_FAILED',
      subject: `Update · ${params.orderNumber} · ${params.packLabel} cannot ship`,
      meta: {
        orderNumber: params.orderNumber,
        packLabel: params.packLabel,
      },
      html: `
        <p style="margin:0 0 12px">We could not ship <strong>${params.packLabel}</strong> from ${params.warehouseCode} for order <strong>${params.orderNumber}</strong>.</p>
        <p style="margin:0 0 8px"><strong>Reason:</strong> ${params.reason}</p>
        ${items}
        <p style="margin:0 0 8px">Those items are being restocked. Refund breakdown:</p>
        ${breakupHtml}
        <p style="margin:0 0 12px">Finance will process this to your original payment method. We'll email again when paid.</p>
        <p style="margin:0">Any other packs on this order will continue separately.</p>
      `,
      text: `Pack ${params.packLabel} on ${params.orderNumber} cannot ship (${params.reason}). Refund ${refundInr} pending.`,
    });
  }

  async sendSupportReply(params: {
    to: string;
    ticketNumber: string;
    orderNumber: string;
    body: string;
    attachments?: { name: string; contentType: string; dataUrl: string }[];
  }): Promise<SendEmailResult> {
    const attNote =
      params.attachments?.length && params.attachments.length > 0
        ? `<p style="margin:12px 0 0;font-size:14px;color:#6b6560">${params.attachments.length} photo${params.attachments.length === 1 ? '' : 's'} attached.</p>`
        : '';
    return this.sendEmail({
      to: params.to,
      category: 'SUPPORT',
      event: 'SUPPORT_REPLY',
      subject: `Re: ${params.ticketNumber} · Order ${params.orderNumber}`,
      meta: { ticketNumber: params.ticketNumber, orderNumber: params.orderNumber },
      attachments: params.attachments,
      html: `
        <p style="margin:0 0 12px">YYEKAH Support replied on ticket <strong>${params.ticketNumber}</strong>
        (order ${params.orderNumber}):</p>
        <blockquote style="margin:0;border-left:3px solid #b08d57;padding-left:12px;color:#333">
          ${escapeEmailText(params.body)}
        </blockquote>
        ${attNote}
        <p style="margin:16px 0 0;font-size:14px;color:#6b6560">Continue in Account → Tickets.</p>
      `,
      text: params.body,
    });
  }

  async sendSupportStatus(params: {
    to: string;
    ticketNumber: string;
    orderNumber: string;
    summary: string;
    event: Extract<
      EmailEvent,
      | 'SUPPORT_TICKET_OPENED'
      | 'SUPPORT_APPROVED'
      | 'SUPPORT_RETURN_LABEL'
      | 'SUPPORT_REJECTED'
      | 'SUPPORT_RECEIVED'
      | 'SUPPORT_REFUND_PENDING'
      | 'SUPPORT_REFUND_PAID'
      | 'SUPPORT_RESOLVED'
      | 'SUPPORT_CLOSED'
    >;
    subject?: string;
  }): Promise<SendEmailResult> {
    return this.sendEmail({
      to: params.to,
      category: 'SUPPORT',
      event: params.event,
      subject: params.subject || `Update · ${params.ticketNumber}`,
      meta: { ticketNumber: params.ticketNumber, orderNumber: params.orderNumber },
      html: `
        <p style="margin:0 0 12px">Update on ticket <strong>${params.ticketNumber}</strong>
        (order ${params.orderNumber}):</p>
        <p style="margin:0">${escapeEmailText(params.summary)}</p>
        <p style="margin:16px 0 0;font-size:14px;color:#6b6560">Full thread: Account → Support.</p>
      `,
      text: params.summary,
    });
  }

  async sendEmailOtp(params: {
    to: string;
    code: string;
  }): Promise<SendEmailResult> {
    return this.sendEmail({
      to: params.to,
      category: 'AUTH',
      event: 'EMAIL_OTP',
      subject: 'Your YYEKAH code',
      html: `
        <p style="margin:0 0 12px">Your sign-in code is:</p>
        <p style="margin:0;font-size:28px;letter-spacing:0.2em;font-family:system-ui,sans-serif"><strong>${params.code}</strong></p>
        <p style="margin:16px 0 0;font-size:14px;color:#6b6560">Valid for 10 minutes. If you didn't request this, ignore the email.</p>
      `,
      text: `Your YYEKAH code is ${params.code} (valid 10 minutes).`,
    });
  }

  async sendAnnouncement(params: {
    to: string;
    subject: string;
    bodyText: string;
    campaignId?: string;
  }): Promise<SendEmailResult> {
    return this.sendEmail({
      to: params.to,
      category: 'ANNOUNCEMENTS',
      event: 'ANNOUNCEMENT_SEND',
      subject: params.subject,
      meta: { campaignId: params.campaignId },
      html: `
        <div style="line-height:1.55">${escapeEmailText(params.bodyText)}</div>
        <p style="margin:24px 0 0;font-size:12px;color:#6b6560">
          You're receiving this because announcement emails are on in Account settings.
        </p>
      `,
      text: params.bodyText,
    });
  }
}
