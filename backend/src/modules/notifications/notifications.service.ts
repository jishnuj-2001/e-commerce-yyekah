import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ProviderRuntimeService } from '../providers/provider-runtime.service';
import { EmailSendOutcome, Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import {
  ALWAYS_ENABLED_EVENTS,
  applySandboxFromOverride,
  canonicalFromMailbox,
  defaultCategoryEnabled,
  defaultEventEnabled,
  fromAddressesFromEnv,
  DEFAULT_EMAIL_LOGO_URL,
  DEFAULT_FROM_FALLBACK,
  EMAIL_EVENT_META,
  EmailCategory,
  EmailEvent,
} from './email.constants';
import {
  CouldntShipKind,
  ORDER_EMAIL_COPY,
  SUPPORT_STATUS_COPY,
  couldntShipCopy,
  emailCta,
  emailH1,
  emailItemRows,
  emailLead,
  emailMetaTable,
  emailNote,
  emailOtpBody,
  emailQuote,
  escapeEmailText,
  formatEmailDate,
  formatInrPaise,
  orderAccountUrl,
  storefrontPath,
  apiPath,
  wrapBrandedEmail,
  type EmailLineItem,
} from './email-layout';
import { BrevoEmailService } from './brevo-email.service';
import { EmailRateLimitService } from './email-rate-limit.service';
import {
  signAnnouncementUnsubToken,
  verifyAnnouncementUnsubToken,
} from './mail-unsubscribe.util';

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
  dailySoftCap: number;
};

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);
  private settingsCache: { at: number; row: EmailSettingsRow } | null = null;

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly brevo: BrevoEmailService,
    private readonly rateLimit: EmailRateLimitService,
    private readonly runtime: ProviderRuntimeService,
  ) {}

  async getOrCreateSettings() {
    const existing = await this.prisma.emailSettings.findUnique({
      where: { id: 'default' },
    });
    if (existing) {
      const stored = this.asBoolMap(existing.eventEnabled);
      if (!stored.__promotedOrderDelivered) {
        const next = {
          ...defaultEventEnabled(),
          ...stored,
          ORDER_DELIVERED: true,
          __promotedOrderDelivered: true,
        };
        const updated = await this.prisma.emailSettings.update({
          where: { id: existing.id },
          data: { eventEnabled: next as Prisma.InputJsonValue },
        });
        this.settingsCache = { at: Date.now(), row: updated };
        return updated;
      }
      return existing;
    }
    return this.prisma.emailSettings.create({
      data: {
        id: 'default',
        fromName: 'YYEKAH',
        fromAddress: 'hello@yyekah.com',
        fromAddresses: fromAddressesFromEnv(this.config),
        categoryEnabled: defaultCategoryEnabled(),
        eventEnabled: {
          ...defaultEventEnabled(),
          __promotedOrderDelivered: true,
        } as Prisma.InputJsonValue,
        logoUrl: DEFAULT_EMAIL_LOGO_URL,
      },
    });
  }

  invalidateSettingsCache() {
    this.settingsCache = null;
  }

  invalidateOtpCapCache() {
    this.rateLimit.invalidateOtpCapCache();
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

  resolveTransport(): 'mock' | 'brevo' {
    return this.brevo.resolveTransport();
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
    const categoryAddr = category
      ? canonicalFromMailbox(fromMap[category] || '')
      : '';
    const envFrom = (this.config.get<string>('EMAIL_FROM') || '').trim();
    const name = settings?.fromName?.trim() || 'YYEKAH';

    if (categoryAddr) {
      if (categoryAddr.includes('<')) return categoryAddr;
      return `${name} <${categoryAddr}>`;
    }
    if (settings?.fromAddress?.trim()) {
      const addr = canonicalFromMailbox(settings.fromAddress.trim());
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
    footerNote?: string;
    preheader?: string;
    forceLight?: boolean;
    headers?: Record<string, string>;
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
    if (!ALWAYS_ENABLED_EVENTS.has(params.event)) {
      const underCap = await this.rateLimit.assertDailySoftCap(
        settings.dailySoftCap,
      );
      if (!underCap) {
        this.logger.warn(
          `[email:skipped] dailySoftCap event=${params.event} To=${email}`,
        );
        await this.logSend({
          category: params.category,
          event: params.event,
          outcome: EmailSendOutcome.SKIPPED,
          toEmail: email,
          subject: params.subject,
          meta: { ...(params.meta ?? {}), reason: 'daily_soft_cap' },
        });
        return { ok: true, mock: false, skipped: true };
      }
      const recipientOk = await this.rateLimit.assertRecipientAllowed(
        params.event,
        email,
      );
      if (!recipientOk) {
        this.logger.warn(
          `[email:skipped] recipient_cap event=${params.event} To=${email}`,
        );
        await this.logSend({
          category: params.category,
          event: params.event,
          outcome: EmailSendOutcome.SKIPPED,
          toEmail: email,
          subject: params.subject,
          meta: { ...(params.meta ?? {}), reason: 'recipient_cap' },
        });
        return { ok: true, mock: false, skipped: true };
      }
    }

    const from = this.resolveFromAddress(settings, params.category);
    const logoUrl = this.logoUrl(settings);
    const html =
      params.branded === false
        ? params.html
        : wrapBrandedEmail({
            bodyHtml: params.html,
            logoUrl,
            footerNote: params.footerNote,
            preheader: params.preheader,
            forceLight: params.forceLight,
          });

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

    const result = await this.brevo.sendHtml({
      from,
      to: email,
      subject: params.subject,
      html,
      text: params.text,
      tags: [params.category, params.event],
      headers: params.headers,
      attachments: attachmentBuffers.length ? attachmentBuffers : undefined,
    });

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
      `[email:brevo] event=${params.event} To=${email} Subject=${params.subject}${result.providerId ? ` id=${result.providerId}` : ''}`,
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
          providerEnv: this.runtime.current().envClass,
          providerMode: this.runtime.current().email.mode,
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
    paidAt?: Date | string | null;
    items?: EmailLineItem[];
    shippingName?: string | null;
    shippingCity?: string | null;
    shippingPincode?: string | null;
  }): Promise<SendEmailResult> {
    const totalInr = formatInrPaise(params.totalPaise).replace(/^₹/, '');
    const ctaHref = orderAccountUrl(params.orderNumber);
    const preheader = `We’re preparing ${params.orderNumber}. Total ${formatInrPaise(params.totalPaise)}.`;
    const metaHtml = emailMetaTable([
      { label: 'Order', value: params.orderNumber },
      { label: 'Date', value: formatEmailDate(params.paidAt) },
      { label: 'Total', value: formatInrPaise(params.totalPaise) },
      { label: 'Payment', value: 'Prepaid' },
    ]);
    const itemsHtml = emailItemRows(params.items ?? []);
    const shipLine = [
      params.shippingName?.trim(),
      params.shippingCity?.trim(),
      params.shippingPincode?.trim(),
    ]
      .filter(Boolean)
      .join(', ');
    const shipToHtml = shipLine
      ? emailMetaTable([{ label: 'Ship to', value: shipLine }])
      : '';
    return this.sendEmail({
      to: params.email,
      category: 'ORDERS',
      event: 'ORDER_CONFIRMED',
      subject: `Order confirmed · ${params.orderNumber}`,
      preheader,
      meta: { orderNumber: params.orderNumber },
      html: `
        ${emailH1(ORDER_EMAIL_COPY.confirmedH1)}
        ${emailLead(ORDER_EMAIL_COPY.confirmedLead)}
        ${metaHtml}
        ${itemsHtml}
        ${shipToHtml}
        ${emailCta(ctaHref, 'View order')}
        ${emailNote(ORDER_EMAIL_COPY.confirmedNote)}
      `,
      text: `Order confirmed ${params.orderNumber} · ${formatInrPaise(params.totalPaise)}. View: ${ctaHref}`,
    });
  }

  async sendOrderCancelled(params: {
    email: string;
    orderNumber: string;
  }): Promise<SendEmailResult> {
    const ctaHref = orderAccountUrl(params.orderNumber);
    const preheader = `${params.orderNumber} is cancelled.`;
    const metaHtml = emailMetaTable([
      { label: 'Order', value: params.orderNumber },
    ]);
    return this.sendEmail({
      to: params.email,
      category: 'ORDERS',
      event: 'ORDER_CANCELLED',
      subject: `Cancelled · ${params.orderNumber}`,
      preheader,
      meta: { orderNumber: params.orderNumber },
      html: `
        ${emailH1(ORDER_EMAIL_COPY.cancelledH1)}
        ${emailLead(ORDER_EMAIL_COPY.cancelledLead)}
        ${metaHtml}
        ${emailCta(ctaHref, 'View order')}
      `,
      text: `Cancelled ${params.orderNumber}. View: ${ctaHref}`,
    });
  }

  async sendOrderShipped(params: {
    email: string;
    orderNumber: string;
    trackingNumber?: string | null;
    courier?: string | null;
    packLabel?: string | null;
  }): Promise<SendEmailResult> {
    const awb = params.trackingNumber?.trim() || '';
    const ctaHref = orderAccountUrl(params.orderNumber);
    const preheader = awb
      ? `AWB ${awb} · track delivery on your order page.`
      : ORDER_EMAIL_COPY.shippedPreheaderFallback;
    const metaHtml = emailMetaTable([
      { label: 'Order', value: params.orderNumber },
      { label: 'AWB', value: awb, mono: true },
      { label: 'Pack', value: params.packLabel?.trim() || '' },
    ]);
    return this.sendEmail({
      to: params.email,
      category: 'ORDERS',
      event: 'ORDER_SHIPPED',
      subject: `On the way · ${params.orderNumber}`,
      preheader,
      meta: {
        orderNumber: params.orderNumber,
        trackingNumber: params.trackingNumber,
      },
      html: `
        ${emailH1(ORDER_EMAIL_COPY.shippedH1)}
        ${emailLead(ORDER_EMAIL_COPY.shippedLead)}
        ${metaHtml}
        ${emailCta(ctaHref, ORDER_EMAIL_COPY.shippedCta)}
      `,
      text: `On the way ${params.orderNumber}.${awb ? ` AWB ${awb}.` : ''} View: ${ctaHref}`,
    });
  }

  async sendOrderDelivered(params: {
    email: string;
    orderNumber: string;
    trackingNumber?: string | null;
    packLabel?: string | null;
  }): Promise<SendEmailResult> {
    const awb = params.trackingNumber?.trim() || '';
    const ctaHref = orderAccountUrl(params.orderNumber);
    const preheader = awb
      ? `${params.orderNumber} was delivered · AWB ${awb}.`
      : ORDER_EMAIL_COPY.deliveredPreheaderFallback;
    const metaHtml = emailMetaTable([
      { label: 'Order', value: params.orderNumber },
      { label: 'AWB', value: awb, mono: true },
      { label: 'Pack', value: params.packLabel?.trim() || '' },
    ]);
    return this.sendEmail({
      to: params.email,
      category: 'ORDERS',
      event: 'ORDER_DELIVERED',
      subject: `Delivered · ${params.orderNumber}`,
      preheader,
      meta: {
        orderNumber: params.orderNumber,
        trackingNumber: params.trackingNumber,
      },
      html: `
        ${emailH1(ORDER_EMAIL_COPY.deliveredH1)}
        ${emailLead(ORDER_EMAIL_COPY.deliveredLead)}
        ${metaHtml}
        ${emailCta(ctaHref, ORDER_EMAIL_COPY.deliveredCta)}
      `,
      text: `Delivered ${params.orderNumber}.${awb ? ` AWB ${awb}.` : ''} View: ${ctaHref}`,
    });
  }

  async sendOrderCouldntShip(params: {
    email: string;
    orderNumber: string;
    kind?: CouldntShipKind;
    packLabel?: string | null;
    reason?: string | null;
    lead?: string | null;
    items?: EmailLineItem[];
  }): Promise<SendEmailResult> {
    const kind: CouldntShipKind = params.kind ?? 'pack_fail';
    const copy = couldntShipCopy(kind);
    const headline = copy.headline;
    const lead = params.lead?.trim() || copy.lead;
    const ctaHref = orderAccountUrl(params.orderNumber);
    const subject = `${copy.subjectPrefix} · ${params.orderNumber}`;
    const metaHtml = emailMetaTable([
      { label: 'Order', value: params.orderNumber },
      { label: 'Pack', value: params.packLabel?.trim() || '' },
      { label: 'Reason', value: params.reason?.trim() || '' },
    ]);
    const itemsHtml =
      kind === 'short_pick' || (params.items && params.items.length)
        ? emailItemRows(params.items ?? [])
        : '';
    return this.sendEmail({
      to: params.email,
      category: 'ORDERS',
      event: 'ORDER_PACK_FAILED',
      subject,
      preheader: copy.preheader,
      meta: { orderNumber: params.orderNumber, kind },
      html: `
        ${emailH1(headline)}
        ${emailLead(lead)}
        ${metaHtml}
        ${itemsHtml}
        ${emailCta(ctaHref, 'View order')}
      `,
      text: `${headline} ${params.orderNumber}. ${lead} View: ${ctaHref}`,
    });
  }

  async sendSupportReply(params: {
    to: string;
    ticketNumber: string;
    orderNumber: string;
    body: string;
    attachments?: { name: string; contentType: string; dataUrl: string }[];
  }): Promise<SendEmailResult> {
    const n = params.attachments?.length ?? 0;
    const attNoteHtml =
      n > 0 ? emailNote(`${n} photo${n === 1 ? '' : 's'} attached.`) : '';
    const ctaHref = orderAccountUrl(params.orderNumber);
    const preheader = `A reply on ${params.ticketNumber}.`;
    const metaHtml = emailMetaTable([
      { label: 'Ticket', value: params.ticketNumber },
      { label: 'Order', value: params.orderNumber },
    ]);
    const quoteHtml = emailQuote(escapeEmailText(params.body), 'Reply');
    return this.sendEmail({
      to: params.to,
      category: 'SUPPORT',
      event: 'SUPPORT_REPLY',
      subject: `Re: ${params.ticketNumber} · Order ${params.orderNumber}`,
      preheader,
      meta: {
        ticketNumber: params.ticketNumber,
        orderNumber: params.orderNumber,
      },
      attachments: params.attachments,
      html: `
        ${emailH1('A reply on your ticket')}
        ${metaHtml}
        ${quoteHtml}
        ${attNoteHtml}
        ${emailCta(ctaHref, 'View order')}
      `,
      text: `${params.body}\n\nView: ${ctaHref}`,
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
    headline?: string;
    lead?: string;
    detailHtml?: string;
    detailRows?: { label: string; value: string }[];
    ctaHref?: string;
    ctaLabel?: string;
  }): Promise<SendEmailResult> {
    const ctaHref =
      params.ctaHref?.trim() || orderAccountUrl(params.orderNumber);
    const copy = SUPPORT_STATUS_COPY[params.event] ?? {
      headline: 'Update on your ticket',
      lead: 'See the note below.',
      ctaLabel: 'View order',
    };
    const headline = params.headline?.trim() || copy.headline;
    const lead = params.lead?.trim() || copy.lead;
    const ctaLabel = params.ctaLabel?.trim() || copy.ctaLabel;
    const subject = params.subject || `${headline} · ${params.ticketNumber}`;
    const preheader = lead.slice(0, 90);
    const metaHtml = emailMetaTable([
      { label: 'Ticket', value: params.ticketNumber },
      { label: 'Order', value: params.orderNumber },
    ]);
    const detailHtml =
      params.detailHtml ||
      (params.detailRows?.length
        ? emailMetaTable(params.detailRows)
        : params.summary.trim()
          ? emailQuote(escapeEmailText(params.summary), 'Note')
          : '');
    return this.sendEmail({
      to: params.to,
      category: 'SUPPORT',
      event: params.event,
      subject,
      preheader,
      meta: {
        ticketNumber: params.ticketNumber,
        orderNumber: params.orderNumber,
      },
      html: `
        ${emailH1(headline)}
        ${emailLead(lead)}
        ${metaHtml}
        ${detailHtml}
        ${emailCta(ctaHref, ctaLabel)}
      `,
      text: `${headline}\n${lead}\n${params.summary}\n\nView: ${ctaHref}`,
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
      preheader: 'Expires in 10 minutes.',
      forceLight: true,
      html: emailOtpBody(params.code),
      text: `Your YYEKAH code is ${params.code}. Expires in 10 minutes. If you did not request this code, ignore this email.`,
    });
  }

  private jwtSecret() {
    return (
      this.config.get<string>('CUSTOMER_JWT_SECRET') ||
      this.config.get<string>('JWT_SECRET') ||
      'dev-yyekah-jwt'
    );
  }

  async unsubscribeAnnouncement(
    token: string,
  ): Promise<{ ok: boolean; email?: string }> {
    const email = verifyAnnouncementUnsubToken(token.trim(), this.jwtSecret());
    if (!email) return { ok: false };
    await this.prisma.user.updateMany({
      where: { email: { equals: email, mode: 'insensitive' } },
      data: { announceEmailOptIn: false },
    });
    return { ok: true, email };
  }

  async sendAnnouncement(params: {
    to: string;
    subject: string;
    bodyText: string;
    campaignId?: string;
    ctaLabel?: string | null;
    ctaHref?: string | null;
  }): Promise<SendEmailResult> {
    const unsubToken = signAnnouncementUnsubToken(params.to, this.jwtSecret());
    const unsubHref = apiPath(
      `/mail/unsubscribe?token=${encodeURIComponent(unsubToken)}`,
    );
    const ctaLabel = params.ctaLabel?.trim() || '';
    const ctaHref = params.ctaHref?.trim() || '';
    const ctaBlock = ctaLabel && ctaHref ? emailCta(ctaHref, ctaLabel) : '';
    return this.sendEmail({
      to: params.to,
      category: 'ANNOUNCEMENTS',
      event: 'ANNOUNCEMENT_SEND',
      subject: params.subject,
      preheader: params.bodyText.replace(/\s+/g, ' ').slice(0, 90),
      meta: { campaignId: params.campaignId },
      headers: {
        'List-Unsubscribe': `<${unsubHref}>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      },
      footerNote: `<a href="${unsubHref}" style="color:#737373;text-decoration:none">Unsubscribe from YYEKAH offers</a>`,
      html: `
        <div style="line-height:1.5;font-size:16px">${escapeEmailText(params.bodyText)}</div>
        ${ctaBlock}
      `,
      text: `${params.bodyText}${
        ctaLabel && ctaHref ? `\n\n${ctaLabel}: ${ctaHref}` : ''
      }\n\nUnsubscribe from YYEKAH offers: ${unsubHref}`,
    });
  }

  async sendProductQuestionAnswered(params: {
    to: string;
    userId?: string | null;
    productName: string;
    questionBody: string;
    answerBody: string;
    href: string;
    edited?: boolean;
  }): Promise<SendEmailResult> {
    const verified = await this.emailIsVerified(params.to, params.userId);
    if (!verified) {
      return { ok: true, mock: false, skipped: true };
    }
    const href = params.href.startsWith('http')
      ? params.href
      : storefrontPath(params.href);
    const quoteHtml = `${emailQuote(escapeEmailText(params.questionBody), 'Question')}${emailQuote(escapeEmailText(params.answerBody), 'Answer')}`;
    const preheader = `An answer on ${params.productName}.`;
    return this.sendEmail({
      to: params.to,
      category: 'CATALOG',
      event: 'PRODUCT_QUESTION_ANSWERED',
      subject: `YYEKAH replied · ${params.productName}`,
      preheader,
      meta: { href },
      html: `
        ${emailH1('Your question has an answer')}
        ${emailLead(escapeEmailText(params.productName))}
        ${quoteHtml}
        ${emailCta(href, 'View product')}
      `,
      text: `YYEKAH replied on ${params.productName}: ${params.answerBody}\n${href}`,
    });
  }

  async sendProductQuestionRejected(params: {
    to: string;
    userId?: string | null;
    productName: string;
    questionBody: string;
  }): Promise<SendEmailResult> {
    const verified = await this.emailIsVerified(params.to, params.userId);
    if (!verified) {
      return { ok: true, mock: false, skipped: true };
    }
    const ctaHref = storefrontPath('/account?tab=orders');
    const quoteHtml = emailQuote(
      escapeEmailText(params.questionBody),
      'Question',
    );
    const preheader = `We couldn’t publish your question on ${params.productName}.`;
    return this.sendEmail({
      to: params.to,
      category: 'CATALOG',
      event: 'PRODUCT_QUESTION_REJECTED',
      subject: `We could not publish your question · ${params.productName}`,
      preheader,
      html: `
        ${emailH1(ORDER_EMAIL_COPY.questionRejectedH1)}
        ${emailLead(ORDER_EMAIL_COPY.questionRejectedLead)}
        ${quoteHtml}
        ${emailCta(ctaHref, 'View orders')}
      `,
      text: `We could not publish your question on ${params.productName}. If this is about an order, use Account → Orders. ${ctaHref}`,
    });
  }

  private async emailIsVerified(email: string, userId?: string | null) {
    const dest = email.trim().toLowerCase();
    if (!dest.includes('@')) return false;
    const user = userId
      ? await this.prisma.user.findUnique({ where: { id: userId } })
      : await this.prisma.user.findFirst({
          where: { email: dest },
        });
    return Boolean(user?.emailVerifiedAt && user.email?.toLowerCase() === dest);
  }
}
