import { BadRequestException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EmailSendOutcome, Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import {
  defaultCategoryEnabled,
  defaultEventEnabled,
  DEFAULT_EMAIL_LOGO_URL,
  EMAIL_CATEGORIES,
  EMAIL_CATEGORY_LABELS,
  EMAIL_EVENT_META,
  EMAIL_EVENTS,
  EmailCategory,
  EmailEvent,
} from './email.constants';
import { NotificationsService } from './notifications.service';
import { Msg91Service } from './msg91.service';

function isTestOtpFlag(raw: string | undefined): boolean {
  const v = (raw ?? '').trim().toLowerCase();
  return v === 'true' || v === '1' || v === 'yes';
}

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
    private readonly msg91: Msg91Service,
  ) {}

  async getSettings() {
    const row = await this.notifications.getOrCreateSettings();
    const categoryEnabled = {
      ...defaultCategoryEnabled(),
      ...(typeof row.categoryEnabled === 'object' && row.categoryEnabled
        ? (row.categoryEnabled as Record<string, boolean>)
        : {}),
    };
    const eventEnabled = {
      ...defaultEventEnabled(),
      ...(typeof row.eventEnabled === 'object' && row.eventEnabled
        ? (row.eventEnabled as Record<string, boolean>)
        : {}),
    };
    const from = this.notifications.resolveFromAddress(row);
    const logoUrl =
      row.logoUrl?.trim() ||
      (this.config.get<string>('EMAIL_LOGO_URL') || '').trim() ||
      DEFAULT_EMAIL_LOGO_URL;
    return {
      categoryEnabled,
      eventEnabled,
      outboundPaused: row.outboundPaused,
      fromName: row.fromName,
      fromAddress: row.fromAddress,
      logoUrl,
      requireTrackingForShipped: row.requireTrackingForShipped,
      supportReplyEmailDefault: row.supportReplyEmailDefault,
      dailySoftCap: row.dailySoftCap,
      catalog: {
        categories: EMAIL_CATEGORIES.map((c) => ({
          key: c,
          label: EMAIL_CATEGORY_LABELS[c],
          events: EMAIL_EVENTS.filter((e) => EMAIL_EVENT_META[e].category === c).map(
            (e) => ({ key: e, label: EMAIL_EVENT_META[e].label }),
          ),
        })),
      },
      transport: this.notifications.resolveTransport(),
      smsTransport: this.msg91.isConfigured() ? 'msg91' : 'mock',
      testOtpMode: isTestOtpFlag(this.config.get<string>('TEST_OTP')),
      resolvedFrom: from,
      usingTestDomain: this.notifications.usingTestDomain(from),
      updatedAt: row.updatedAt,
    };
  }

  async updateSettings(body: {
    categoryEnabled?: Record<string, boolean>;
    eventEnabled?: Record<string, boolean>;
    outboundPaused?: boolean;
    fromName?: string | null;
    fromAddress?: string | null;
    logoUrl?: string | null;
    requireTrackingForShipped?: boolean;
    supportReplyEmailDefault?: boolean;
    dailySoftCap?: number;
  }) {
    await this.notifications.getOrCreateSettings();
    const data: Prisma.EmailSettingsUpdateInput = {};
    if (body.categoryEnabled) {
      const next = { ...defaultCategoryEnabled() };
      for (const c of EMAIL_CATEGORIES) {
        if (typeof body.categoryEnabled[c] === 'boolean') {
          next[c] = body.categoryEnabled[c];
        }
      }
      data.categoryEnabled = next;
    }
    if (body.eventEnabled) {
      const next = { ...defaultEventEnabled() };
      for (const e of EMAIL_EVENTS) {
        if (typeof body.eventEnabled[e] === 'boolean') {
          next[e] = body.eventEnabled[e];
        }
      }
      data.eventEnabled = next;
    }
    if (typeof body.outboundPaused === 'boolean') {
      data.outboundPaused = body.outboundPaused;
    }
    if (body.fromName !== undefined) data.fromName = body.fromName;
    if (body.fromAddress !== undefined) data.fromAddress = body.fromAddress;
    if (body.logoUrl !== undefined) data.logoUrl = body.logoUrl;
    if (typeof body.requireTrackingForShipped === 'boolean') {
      data.requireTrackingForShipped = body.requireTrackingForShipped;
    }
    if (typeof body.supportReplyEmailDefault === 'boolean') {
      data.supportReplyEmailDefault = body.supportReplyEmailDefault;
    }
    if (typeof body.dailySoftCap === 'number' && body.dailySoftCap >= 1) {
      data.dailySoftCap = Math.min(body.dailySoftCap, 10_000);
    }
    await this.prisma.emailSettings.update({
      where: { id: 'default' },
      data,
    });
    this.notifications.invalidateSettingsCache();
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

    const settings = await this.getSettings();
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const todaySent = await this.prisma.emailSendLog.count({
      where: {
        createdAt: { gte: startOfDay },
        outcome: { in: [EmailSendOutcome.SENT, EmailSendOutcome.MOCK] },
      },
    });

    return {
      range: { key: range, from: from.toISOString(), to: to.toISOString() },
      totals,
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
      todaySent,
      dailySoftCap: settings.dailySoftCap,
      transport: settings.transport,
      smsTransport: settings.smsTransport,
      usingTestDomain: settings.usingTestDomain,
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
}
