import { BadRequestException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EmailSendOutcome, Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import {
  CONSOLE_EMAIL_CATEGORIES,
  DEFAULT_EMAIL_LOGO_URL,
  DEFAULT_FROM_MAILBOX,
  LIVE_EMAIL_EVENTS,
  canonicalFromMailbox,
  defaultCategoryEnabled,
  defaultEventEnabled,
  defaultFromAddresses,
  EMAIL_CATEGORIES,
  EMAIL_CATEGORY_LABELS,
  EMAIL_EVENT_META,
  EmailCategory,
  EmailEvent,
  parseMailboxAddress,
  sandboxFromAddress,
} from './email.constants';
import { NotificationsService } from './notifications.service';
import { BrevoEmailService } from './brevo-email.service';
import { isStorefrontTestAuth } from '../../common/auth/storefront-auth.util';

function maskDestination(to: string, channel: string): string {
  if (channel === 'sms') {
    const digits = to.replace(/\D/g, '');
    if (digits.length >= 4) {
      return `+${digits.slice(0, 2)}******${digits.slice(-4)}`;
    }
    return '***';
  }
  if (to.includes('@')) {
    return to.replace(/^(.).+(@.+)$/, '$1***$2');
  }
  return to;
}

function jsonBoolMap(val: unknown): Record<string, boolean> {
  if (typeof val === 'object' && val !== null && !Array.isArray(val)) {
    return val as Record<string, boolean>;
  }
  return {};
}

function parseRange(query: {
  range?: string;
  from?: string;
  to?: string;
}): { from: Date; to: Date; range: string } {
  const to = query.to ? new Date(query.to) : new Date();
  if (Number.isNaN(to.getTime())) {
    throw new BadRequestException('Invalid to date');
  }
  let from: Date;
  const range = (query.range || '7d').toLowerCase();
  if (query.from) {
    from = new Date(query.from);
    if (Number.isNaN(from.getTime())) {
      throw new BadRequestException('Invalid from date');
    }
    return { from, to, range: 'custom' };
  }
  from = new Date(to);
  if (range === '24h') {
    from.setHours(from.getHours() - 24);
  } else if (range === '30d') {
    from.setDate(from.getDate() - 30);
  } else if (range === 'mtd') {
    from = new Date(to.getFullYear(), to.getMonth(), 1);
  } else {
    from.setDate(from.getDate() - 7);
  }
  return { from, to, range: range === '30d' || range === 'mtd' || range === '24h' ? range : '7d' };
}

@Injectable()
export class EmailAdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly config: ConfigService,
    private readonly brevo: BrevoEmailService,
  ) {}

  async getSettings() {
    const row = await this.notifications.getOrCreateSettings();
    const merged = {
      ...defaultFromAddresses(),
      ...(typeof row.fromAddresses === 'object' && row.fromAddresses
        ? (row.fromAddresses as Record<string, string>)
        : {}),
    };
    const fromAddresses = Object.fromEntries(
      Object.entries(merged).map(([k, v]) => [k, canonicalFromMailbox(v)]),
    );
    const resolvedFromByCategory = Object.fromEntries(
      EMAIL_CATEGORIES.map((c) => [
        c,
        this.notifications.resolveFromAddressForCategory(c, row),
      ]),
    );
    const logoUrl =
      row.logoUrl?.trim() ||
      (this.config.get<string>('EMAIL_LOGO_URL') || '').trim() ||
      DEFAULT_EMAIL_LOGO_URL;
    const primaryFrom = canonicalFromMailbox(
      row.fromAddress?.trim() ||
        String(fromAddresses.AUTH || fromAddresses.ORDERS || '').trim() ||
        DEFAULT_FROM_MAILBOX,
    );

    const catEnabled = {
      ...defaultCategoryEnabled(),
      ...jsonBoolMap(row.categoryEnabled),
    };
    const evEnabled = {
      ...defaultEventEnabled(),
      ...jsonBoolMap(row.eventEnabled),
    };

    return {
      categoryEnabled: catEnabled,
      eventEnabled: Object.fromEntries(
        Object.entries(evEnabled).filter(([k]) => !k.startsWith('__')),
      ),
      outboundPaused: row.outboundPaused,
      fromName: row.fromName || 'YYEKAH',
      fromAddress: primaryFrom,
      supportReplyEmailDefault: row.supportReplyEmailDefault,
      requireTrackingForShipped: row.requireTrackingForShipped,
      dailySoftCap: row.dailySoftCap,
      otpMaxPerHour: row.otpMaxPerHour,
      otpMaxPerDay: row.otpMaxPerDay,
      otpAlwaysOn: true,
      fromAddresses,
      logoUrl,
      catalog: {
        categories: CONSOLE_EMAIL_CATEGORIES.map((c) => ({
          key: c,
          label: EMAIL_CATEGORY_LABELS[c],
          events: LIVE_EMAIL_EVENTS.filter(
            (e) => EMAIL_EVENT_META[e].category === c,
          ).map((e) => ({ key: e, label: EMAIL_EVENT_META[e].label })),
        })).filter((c) => c.events.length > 0),
      },
      transport: this.notifications.resolveTransport(),
      testOtpMode: isStorefrontTestAuth(this.config),
      resolvedFromByCategory,
      updatedAt: row.updatedAt,
    };
  }

  async updateSettings(body: {
    outboundPaused?: boolean;
    supportReplyEmailDefault?: boolean;
    categoryEnabled?: Record<string, boolean>;
    eventEnabled?: Record<string, boolean>;
    fromName?: string | null;
    fromAddress?: string | null;
    fromAddresses?: Record<string, string>;
    logoUrl?: string | null;
    requireTrackingForShipped?: boolean;
    dailySoftCap?: number;
    otpMaxPerHour?: number | null;
    otpMaxPerDay?: number | null;
  }) {
    const current = await this.notifications.getOrCreateSettings();
    const data: Prisma.EmailSettingsUpdateInput = {};
    if (typeof body.outboundPaused === 'boolean') {
      data.outboundPaused = body.outboundPaused;
    }
    if (typeof body.supportReplyEmailDefault === 'boolean') {
      data.supportReplyEmailDefault = body.supportReplyEmailDefault;
    }
    if (body.categoryEnabled !== undefined) {
      data.categoryEnabled = body.categoryEnabled as Prisma.InputJsonValue;
    }
    if (body.eventEnabled !== undefined) {
      data.eventEnabled = {
        ...jsonBoolMap(current.eventEnabled),
        ...body.eventEnabled,
      } as Prisma.InputJsonValue;
    }
    if (body.fromName !== undefined) {
      data.fromName = body.fromName?.trim() || null;
    }
    if (body.fromAddress !== undefined) {
      const addr = body.fromAddress?.trim() || null;
      if (addr) {
        await this.assertVerifiedMailbox(addr);
      }
      data.fromAddress = addr;
    }
    if (body.fromAddresses !== undefined) {
      data.fromAddresses = (await this.normalizeFromAddresses(
        body.fromAddresses,
      )) as Prisma.InputJsonValue;
    }
    if (body.logoUrl !== undefined) {
      data.logoUrl = body.logoUrl?.trim() || null;
    }
    if (typeof body.requireTrackingForShipped === 'boolean') {
      data.requireTrackingForShipped = body.requireTrackingForShipped;
    }
    if (typeof body.dailySoftCap === 'number') {
      data.dailySoftCap = body.dailySoftCap;
    }
    if (body.otpMaxPerHour !== undefined) {
      const n = body.otpMaxPerHour;
      data.otpMaxPerHour =
        typeof n === 'number' && Number.isFinite(n) && n > 0
          ? Math.min(50, Math.round(n))
          : null;
    }
    if (body.otpMaxPerDay !== undefined) {
      const n = body.otpMaxPerDay;
      data.otpMaxPerDay =
        typeof n === 'number' && Number.isFinite(n) && n > 0
          ? Math.min(200, Math.round(n))
          : null;
    }
    await this.prisma.emailSettings.update({
      where: { id: 'default' },
      data,
    });
    this.notifications.invalidateSettingsCache();
    this.notifications.invalidateOtpCapCache();
    return this.getSettings();
  }

  async analytics(query: { range?: string; from?: string; to?: string }) {
    const { from, to, range } = parseRange(query);
    const rows = await this.prisma.emailSendLog.findMany({
      where: { createdAt: { gte: from, lte: to } },
      select: {
        category: true,
        event: true,
        channel: true,
        outcome: true,
        createdAt: true,
      },
    });

    const emptyOut = () => ({
      sent: 0,
      failed: 0,
      mock: 0,
      skipped: 0,
      total: 0,
    });

    const totals = emptyOut();
    const byCategory = new Map<string, ReturnType<typeof emptyOut>>();
    const byEvent = new Map<string, ReturnType<typeof emptyOut> & { category: string }>();
    const byChannel = new Map<string, ReturnType<typeof emptyOut>>();
    const seriesMap = new Map<string, ReturnType<typeof emptyOut>>();

    const bump = (
      bag: ReturnType<typeof emptyOut>,
      outcome: EmailSendOutcome,
    ) => {
      bag.total += 1;
      if (outcome === EmailSendOutcome.SENT) bag.sent += 1;
      else if (outcome === EmailSendOutcome.FAILED) bag.failed += 1;
      else if (outcome === EmailSendOutcome.MOCK) bag.mock += 1;
      else bag.skipped += 1;
    };

    for (const r of rows) {
      bump(totals, r.outcome);
      if (!byCategory.has(r.category)) byCategory.set(r.category, emptyOut());
      bump(byCategory.get(r.category)!, r.outcome);
      if (!byEvent.has(r.event)) {
        byEvent.set(r.event, {
          ...emptyOut(),
          category: r.category,
        });
      }
      bump(byEvent.get(r.event)!, r.outcome);
      const ch = r.channel || 'email';
      if (!byChannel.has(ch)) byChannel.set(ch, emptyOut());
      bump(byChannel.get(ch)!, r.outcome);
      const key =
        range === '24h'
          ? r.createdAt.toISOString().slice(0, 13) + ':00'
          : r.createdAt.toISOString().slice(0, 10);
      if (!seriesMap.has(key)) seriesMap.set(key, emptyOut());
      bump(seriesMap.get(key)!, r.outcome);
    }

    const settings = await this.notifications.getOrCreateSettings();
    const startOfDay = new Date(to);
    startOfDay.setHours(0, 0, 0, 0);
    const todaySent = await this.prisma.emailSendLog.count({
      where: {
        createdAt: { gte: startOfDay, lte: to },
        outcome: EmailSendOutcome.SENT,
      },
    });

    return {
      range: { key: range, from: from.toISOString(), to: to.toISOString() },
      totals,
      todaySent,
      dailySoftCap: settings.dailySoftCap ?? 80,
      byCategory: [...byCategory.entries()]
        .map(([category, stats]) => ({ category, ...stats }))
        .sort((a, b) => b.total - a.total),
      byEvent: [...byEvent.entries()]
        .map(([event, stats]) => ({
          event,
          label: EMAIL_EVENT_META[event as EmailEvent]?.label ?? event,
          ...stats,
        }))
        .sort((a, b) => b.total - a.total),
      byChannel: [...byChannel.entries()]
        .map(([channel, stats]) => ({ channel, ...stats }))
        .sort((a, b) => b.total - a.total),
      series: [...seriesMap.entries()]
        .map(([bucket, stats]) => ({ bucket, ...stats }))
        .sort((a, b) => a.bucket.localeCompare(b.bucket)),
      transport: this.notifications.resolveTransport(),
    };
  }

  async logs(query: {
    limit?: number;
    category?: string;
    event?: string;
    outcome?: string;
    channel?: string;
  }) {
    const take = Math.min(Math.max(query.limit ?? 50, 1), 200);
    const where: Prisma.EmailSendLogWhereInput = {};
    if (query.category) where.category = query.category;
    if (query.event) where.event = query.event;
    if (
      query.outcome &&
      Object.values(EmailSendOutcome).includes(query.outcome as EmailSendOutcome)
    ) {
      where.outcome = query.outcome as EmailSendOutcome;
    }
    if (query.channel) where.channel = query.channel;
    const rows = await this.prisma.emailSendLog.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take,
    });
    return rows.map((r) => ({
      ...r,
      toEmailMasked: maskDestination(r.toEmail, r.channel || 'email'),
    }));
  }

  private async normalizeFromAddresses(
    raw: Record<string, string>,
  ): Promise<Record<EmailCategory, string>> {
    const current = await this.getSettings();
    const next = {
      ...defaultFromAddresses(),
      ...(current.fromAddresses ?? {}),
    } as Record<EmailCategory, string>;
    for (const cat of EMAIL_CATEGORIES) {
      if (typeof raw[cat] !== 'string') continue;
      const mailbox = parseMailboxAddress(raw[cat]);
      if (!mailbox) {
        throw new BadRequestException(
          `From address for ${cat} must be user@domain`,
        );
      }
      await this.assertVerifiedMailbox(mailbox);
      next[cat] = canonicalFromMailbox(mailbox);
    }
    return next;
  }

  private async assertVerifiedMailbox(raw: string) {
    const mailbox = parseMailboxAddress(raw);
    if (!mailbox) {
      throw new BadRequestException('From address must be user@domain');
    }
    if (sandboxFromAddress(this.config)) return;
    if (this.brevo.resolveTransport() !== 'brevo') return;
    const senders = await this.brevo.listActiveSenders();
    const domains = await this.brevo.listDomains();
    if (!senders.length && !domains.length) return;
    const domain = mailbox.split('@')[1];
    const ok =
      senders.some((s) => s.active && s.email === mailbox) ||
      domains.some(
        (d) =>
          (d.authenticated || d.verified) &&
          (d.domainName === domain || d.domainName === `*.${domain}`),
      );
    if (!ok) {
      throw new BadRequestException(
        `${mailbox} is not an active Brevo sender on this account`,
      );
    }
  }
}
