import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EmailSendOutcome, Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import {
  ALWAYS_ENABLED_EVENTS,
  applySandboxFromOverride,
  defaultCategoryEnabled,
  defaultEventEnabled,
  fromAddressesFromEnv,
  DEFAULT_EMAIL_LOGO_URL,
  DEFAULT_FROM_FALLBACK,
  EMAIL_EVENT_META,
  EmailCategory,
  EmailEvent,
  SES_TEMPLATES,
} from './email.constants';
import { escapeEmailText, wrapBrandedEmail } from './email-layout';
import { SesEmailService } from './ses-email.service';

export type SendEmailResult = {
  ok: boolean;
  mock: boolean;
  skipped?: boolean;
  error?: string;
  providerId?: string;
};

type EmailSettingsRow = {
  outboundPaused: boolean;
  fromName: string | null;
  fromAddress: string | null;
  fromAddresses: unknown;
  categoryEnabled: unknown;
  eventEnabled: unknown;
  logoUrl: string | null;
  supportReplyEmailDefault: boolean;
};

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);
  private settingsCache: { at: number; row: EmailSettingsRow } | null = null;

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly ses: SesEmailService,
  ) {}

  async getOrCreateSettings() {
    const existing = await this.prisma.emailSettings.findUnique({
      where: { id: 'default' },
    });
    if (existing) return existing;
    return this.prisma.emailSettings.create({
      data: {
        id: 'default',
        fromName: 'YYEKAH',
        fromAddress: 'hello@yyekah.com',
        fromAddresses: fromAddressesFromEnv(this.config),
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

  private asStringMap(raw: unknown): Record<string, string> {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      if (typeof v === 'string' && v.trim()) out[k] = v.trim();
    }
    return out;
  }

  async isEventEnabled(event: EmailEvent): Promise<boolean> {
    const settings = await this.loadSettings();
    if (ALWAYS_ENABLED_EVENTS.has(event)) {
      return true;
    }
    if (settings.outboundPaused) {
      return false;
    }
    const meta = EMAIL_EVENT_META[event];
    const catDefaults = defaultCategoryEnabled();
    const eventDefaults = defaultEventEnabled();
    const catMap = {
      ...catDefaults,
      ...this.asBoolMap(settings.categoryEnabled),
    };
    const eventMap = {
      ...eventDefaults,
      ...this.asBoolMap(settings.eventEnabled),
    };
    if (meta && catMap[meta.category] === false) {
      return false;
    }
    if (eventMap[event] === false) {
      return false;
    }
    return true;
  }

  private asBoolMap(raw: unknown): Record<string, boolean> {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    const out: Record<string, boolean> = {};
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      if (typeof v === 'boolean') out[k] = v;
    }
    return out;
  }

  async getSupportReplyEmailDefault(): Promise<boolean> {
    const s = await this.loadSettings();
    return s.supportReplyEmailDefault !== false;
  }

  resolveTransport(): 'mock' | 'ses' {
    return this.ses.resolveTransport();
  }

  resolveFromAddress(
    settings?: EmailSettingsRow,
    category?: EmailCategory,
  ): string {
    const fromMap = applySandboxFromOverride(
      {
        ...fromAddressesFromEnv(this.config),
        ...this.asStringMap(settings?.fromAddresses),
      },
      this.config,
    );
    const categoryAddr = category ? fromMap[category]?.trim() : '';
    const envFrom = (this.config.get<string>('EMAIL_FROM') || '').trim();
    const name = settings?.fromName?.trim() || 'YYEKAH';

    if (categoryAddr) {
      if (categoryAddr.includes('<')) return categoryAddr;
      return `${name} <${categoryAddr}>`;
    }
    if (settings?.fromAddress?.trim()) {
      const addr = settings.fromAddress.trim();
      if (addr.includes('<')) return addr;
      return `${name} <${addr}>`;
    }
    return envFrom || DEFAULT_FROM_FALLBACK;
  }

  resolveFromAddressForCategory(
    category: EmailCategory,
    settings?: EmailSettingsRow,
  ): string {
    return this.resolveFromAddress(settings, category);
  }

  usingTestDomain(_from?: string): boolean {
    return false;
  }

  private logoUrl(settings: EmailSettingsRow): string {
    return (
      settings.logoUrl?.trim() ||
      (this.config.get<string>('EMAIL_LOGO_URL') || '').trim() ||
      DEFAULT_EMAIL_LOGO_URL
    );
  }

  async sendEmail(params: {
    to: string;
    subject: string;
    html: string;
    text?: string;
    category: EmailCategory;
    event: EmailEvent;
    meta?: Record<string, unknown>;
    branded?: boolean;
    templateName?: string;
    templateData?: Record<string, string>;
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
    const from = this.resolveFromAddress(settings, params.category);
    const logoUrl = this.logoUrl(settings);
    const html =
      params.branded === false
        ? params.html
        : wrapBrandedEmail({ bodyHtml: params.html, logoUrl });

    const attachmentBuffers = (params.attachments ?? [])
      .slice(0, 3)
      .map((a) => {
        const match = /^data:([^;]+);base64,(.+)$/i.exec(a.dataUrl || '');
        if (!match) return null;
        return {
          name: a.name?.slice(0, 120) || 'attachment',
          contentType: a.contentType || match[1],
          data: Buffer.from(match[2], 'base64'),
        };
      })
      .filter((a): a is NonNullable<typeof a> => Boolean(a));

    const transport = this.resolveTransport();
    if (transport === 'mock') {
      this.logger.log(
        `[email:mock] event=${params.event} To=${email} Subject=${params.subject}`,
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

    let result: Awaited<ReturnType<SesEmailService['sendHtml']>>;
    if (params.templateName && params.templateData && !attachmentBuffers.length) {
      result = await this.ses.sendTemplated({
        from,
        to: email,
        templateName: params.templateName,
        templateData: { ...params.templateData, logoUrl },
      });
    } else if (attachmentBuffers.length) {
      const raw = this.ses.buildMimeMessage({
        from,
        to: email,
        subject: params.subject,
        html,
        text: params.text,
        attachments: attachmentBuffers,
      });
      result = await this.ses.sendRaw({ from, to: email, raw });
    } else {
      result = await this.ses.sendHtml({
        from,
        to: email,
        subject: params.subject,
        html,
        text: params.text,
      });
    }

    if (!result.ok) {
      await this.logSend({
        category: params.category,
        event: params.event,
        outcome: EmailSendOutcome.FAILED,
        toEmail: email,
        subject: params.subject,
        error: result.error?.slice(0, 200),
        meta: params.meta,
      });
      return {
        ok: false,
        mock: false,
        error: result.error,
      };
    }

    this.logger.log(
      `[email:ses] event=${params.event} To=${email} Subject=${params.subject}${result.providerId ? ` id=${result.providerId}` : ''}`,
    );
    await this.logSend({
      category: params.category,
      event: params.event,
      outcome: EmailSendOutcome.SENT,
      toEmail: email,
      subject: params.subject,
      providerId: result.providerId,
      meta: params.meta,
    });
    return { ok: true, mock: false, providerId: result.providerId };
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
      templateName: SES_TEMPLATES.ORDER_CONFIRMED,
      templateData: {
        orderNumber: params.orderNumber,
        totalInr,
      },
      html: `
        <p style="margin:0 0 12px">Thank you for your order.</p>
        <p style="margin:0 0 12px"><strong>${params.orderNumber}</strong> · ₹${totalInr}</p>
        <p style="margin:0">Track delivery in Account → Orders. Courier SMS goes to your delivery mobile.</p>
      `,
      text: `Order confirmed ${params.orderNumber} · ₹${totalInr}`,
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
      templateName: SES_TEMPLATES.ORDER_CANCELLED,
      templateData: { orderNumber: params.orderNumber },
      html: `
        <p style="margin:0 0 12px">Order <strong>${params.orderNumber}</strong> has been cancelled.</p>
        <p style="margin:0">If a refund is due, our Finance team reviews payouts manually — we'll email when paid.</p>
      `,
      text: `Cancelled ${params.orderNumber}`,
    });
  }

  async sendOrderShipped(params: {
    email: string;
    orderNumber: string;
    trackingNumber?: string | null;
    courier?: string | null;
  }): Promise<SendEmailResult> {
    const trackingLine =
      params.trackingNumber?.trim()
        ? `Tracking ${params.trackingNumber}${
            params.courier ? ` · ${params.courier}` : ''
          }`
        : 'Tracking details will appear in Account → Orders shortly.';
    return this.sendEmail({
      to: params.email,
      category: 'ORDERS',
      event: 'ORDER_SHIPPED',
      subject: `Shipped · ${params.orderNumber}`,
      meta: {
        orderNumber: params.orderNumber,
        trackingNumber: params.trackingNumber,
      },
      templateName: SES_TEMPLATES.ORDER_SHIPPED,
      templateData: {
        orderNumber: params.orderNumber,
        trackingLine,
      },
      html: `
        <p style="margin:0 0 12px">Your order <strong>${params.orderNumber}</strong> is on its way.</p>
        <p style="margin:0 0 12px">${escapeEmailText(trackingLine)}</p>
        <p style="margin:0;font-size:14px;color:#6b6560">Track status anytime in Account → Orders.</p>
      `,
      text: `Shipped ${params.orderNumber}. ${trackingLine}`,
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
      templateName: SES_TEMPLATES.SUPPORT_REPLY,
      templateData: {
        ticketNumber: params.ticketNumber,
        orderNumber: params.orderNumber,
        body: escapeEmailText(params.body),
      },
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
      templateName: SES_TEMPLATES.SUPPORT_STATUS,
      templateData: {
        ticketNumber: params.ticketNumber,
        orderNumber: params.orderNumber,
        summary: escapeEmailText(params.summary),
      },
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
      templateName: SES_TEMPLATES.EMAIL_OTP,
      templateData: { code: params.code },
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
