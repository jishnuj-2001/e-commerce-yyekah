import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EmailSendOutcome, Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { isStorefrontTestAuth } from '../../common/auth/storefront-auth.util';
import type { EmailEvent } from './email.constants';

const RECIPIENT_CAPS: Partial<Record<EmailEvent, { hour: number; day: number }>> =
  {
    SUPPORT_REPLY: { hour: 8, day: 24 },
    PRODUCT_QUESTION_ANSWERED: { hour: 6, day: 12 },
    PRODUCT_QUESTION_REJECTED: { hour: 6, day: 12 },
    ANNOUNCEMENT_SEND: { hour: 2, day: 4 },
  };

const OTP_SENT_OUTCOMES: EmailSendOutcome[] = [
  EmailSendOutcome.SENT,
  EmailSendOutcome.MOCK,
];

/** Ignore a second SENT write for the same address within this window (Cognito + storefront). */
const OTP_SENT_DEDUPE_MS = 30_000;

export type OtpEmailQuota = {
  allowed: boolean;
  enforced: boolean;
  maxHour: number;
  maxDay: number;
  usedHour: number;
  usedDay: number;
  remainingHour: number;
  remainingDay: number;
  remaining: number;
  limit: 'hour' | 'day' | null;
  retryAfterSec: number | null;
  message: string | null;
  hint: string | null;
};

export function formatOtpRetryAfter(sec: number | null): string {
  if (sec == null || sec <= 0) return 'a little later';
  if (sec < 90) return 'in a minute';
  if (sec < 3600) {
    const mins = Math.max(2, Math.ceil(sec / 60));
    return `in about ${mins} minutes`;
  }
  const hours = Math.ceil(sec / 3600);
  if (hours <= 1) return 'in about an hour';
  return `in about ${hours} hours`;
}

export function otpQuotaCopy(q: Omit<OtpEmailQuota, 'message' | 'hint'>): {
  message: string | null;
  hint: string | null;
} {
  if (q.remaining > 0) {
    const hint =
      q.remaining === 1
        ? 'You can request 1 more sign-in code.'
        : `You can request ${q.remaining} more sign-in codes.`;
    return { message: null, hint };
  }
  if (q.limit === 'day') {
    return {
      message: `You've reached today's limit of ${q.maxDay} sign-in codes for this email. Please try again tomorrow.`,
      hint: null,
    };
  }
  return {
    message: `You've reached the limit of ${q.maxHour} sign-in codes this hour for this email. Please try again ${formatOtpRetryAfter(q.retryAfterSec)}.`,
    hint: null,
  };
}

@Injectable()
export class EmailRateLimitService {
  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  private otpCapCache: { at: number; hour: number; day: number } | null = null;

  invalidateOtpCapCache() {
    this.otpCapCache = null;
  }

  private envOtpMaxPerHour(): number {
    const n = Number(this.config.get<string>('EMAIL_OTP_MAX_PER_HOUR') || 3);
    return Number.isFinite(n) && n > 0 ? n : 3;
  }

  private envOtpMaxPerDay(): number {
    const n = Number(this.config.get<string>('EMAIL_OTP_MAX_PER_DAY') || 10);
    return Number.isFinite(n) && n > 0 ? n : 10;
  }

  async resolvedOtpCaps(): Promise<{ hour: number; day: number }> {
    const now = Date.now();
    if (this.otpCapCache && now - this.otpCapCache.at < 15_000) {
      return { hour: this.otpCapCache.hour, day: this.otpCapCache.day };
    }
    const row = await this.prisma.emailSettings.findUnique({
      where: { id: 'default' },
      select: { otpMaxPerHour: true, otpMaxPerDay: true },
    });
    const hour =
      row?.otpMaxPerHour && row.otpMaxPerHour > 0
        ? row.otpMaxPerHour
        : this.envOtpMaxPerHour();
    const day =
      row?.otpMaxPerDay && row.otpMaxPerDay > 0
        ? row.otpMaxPerDay
        : this.envOtpMaxPerDay();
    this.otpCapCache = { at: now, hour, day };
    return { hour, day };
  }

  otpMaxPerHour(): number {
    return this.otpCapCache?.hour ?? this.envOtpMaxPerHour();
  }

  otpMaxPerDay(): number {
    return this.otpCapCache?.day ?? this.envOtpMaxPerDay();
  }

  private otpLogNotReset(): Prisma.EmailSendLogWhereInput {
    return {
      NOT: {
        meta: { path: ['staffResetAt'], not: Prisma.JsonNull },
      },
    };
  }

  async getOtpQuota(email: string): Promise<OtpEmailQuota> {
    const normalized = email.trim().toLowerCase();
    const enforced = !isStorefrontTestAuth(this.config);
    const { hour: maxHour, day: maxDay } = await this.resolvedOtpCaps();
    const now = Date.now();
    const hourAgo = new Date(now - 60 * 60 * 1000);
    const dayAgo = new Date(now - 24 * 60 * 60 * 1000);
    const notReset = this.otpLogNotReset();

    const [hourCount, dayCount, oldestHour, oldestDay] = await Promise.all([
      this.prisma.emailSendLog.count({
        where: {
          event: 'EMAIL_OTP',
          toEmail: normalized,
          outcome: { in: OTP_SENT_OUTCOMES },
          createdAt: { gte: hourAgo },
          AND: [notReset],
        },
      }),
      this.prisma.emailSendLog.count({
        where: {
          event: 'EMAIL_OTP',
          toEmail: normalized,
          outcome: { in: OTP_SENT_OUTCOMES },
          createdAt: { gte: dayAgo },
          AND: [notReset],
        },
      }),
      this.prisma.emailSendLog.findFirst({
        where: {
          event: 'EMAIL_OTP',
          toEmail: normalized,
          outcome: { in: OTP_SENT_OUTCOMES },
          createdAt: { gte: hourAgo },
          AND: [notReset],
        },
        orderBy: { createdAt: 'asc' },
        select: { createdAt: true },
      }),
      this.prisma.emailSendLog.findFirst({
        where: {
          event: 'EMAIL_OTP',
          toEmail: normalized,
          outcome: { in: OTP_SENT_OUTCOMES },
          createdAt: { gte: dayAgo },
          AND: [notReset],
        },
        orderBy: { createdAt: 'asc' },
        select: { createdAt: true },
      }),
    ]);

    const remainingHour = Math.max(0, maxHour - hourCount);
    const remainingDay = Math.max(0, maxDay - dayCount);
    const remaining = Math.min(remainingHour, remainingDay);
    const limit: 'hour' | 'day' | null =
      remainingHour === 0 ? 'hour' : remainingDay === 0 ? 'day' : null;
    let retryAfterSec: number | null = null;
    if (limit === 'hour' && oldestHour) {
      retryAfterSec = Math.max(
        60,
        Math.ceil((oldestHour.createdAt.getTime() + 60 * 60 * 1000 - now) / 1000),
      );
    } else if (limit === 'day' && oldestDay) {
      retryAfterSec = Math.max(
        60,
        Math.ceil((oldestDay.createdAt.getTime() + 24 * 60 * 60 * 1000 - now) / 1000),
      );
    }

    const snapshot = {
      allowed: !enforced || remaining > 0,
      enforced,
      maxHour,
      maxDay,
      usedHour: hourCount,
      usedDay: dayCount,
      remainingHour,
      remainingDay,
      remaining: enforced ? remaining : Math.max(remaining, 1),
      limit: enforced ? limit : null,
      retryAfterSec: enforced ? retryAfterSec : null,
    };
    return { ...snapshot, ...otpQuotaCopy(snapshot) };
  }

  async assertOtpEmailAllowed(email: string): Promise<OtpEmailQuota> {
    const quota = await this.getOtpQuota(email);
    if (quota.allowed) return quota;
    throw new HttpException(
      {
        statusCode: HttpStatus.TOO_MANY_REQUESTS,
        code: quota.limit === 'day' ? 'OTP_DAY_LIMIT' : 'OTP_HOUR_LIMIT',
        message:
          quota.message ||
          'Too many sign-in codes for this email — please try again later.',
        remainingHour: quota.remainingHour,
        remainingDay: quota.remainingDay,
        remaining: quota.remaining,
        retryAfterSec: quota.retryAfterSec,
        maxHour: quota.maxHour,
        maxDay: quota.maxDay,
        limit: quota.limit,
      },
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }

  /**
   * Log a successful OTP email (Brevo accepted). Does not count Cognito/HTTP
   * attempts, failed sends, or skipped mail. Dedupes near-duplicate writes.
   */
  async recordOtpEmailSent(
    email: string,
    meta?: Record<string, unknown>,
  ): Promise<OtpEmailQuota> {
    const normalized = email.trim().toLowerCase();
    const since = new Date(Date.now() - OTP_SENT_DEDUPE_MS);
    const recent = await this.prisma.emailSendLog.findFirst({
      where: {
        event: 'EMAIL_OTP',
        toEmail: normalized,
        outcome: { in: OTP_SENT_OUTCOMES },
        createdAt: { gte: since },
      },
      select: { id: true },
    });
    if (!recent) {
      await this.prisma.emailSendLog.create({
        data: {
          category: 'AUTH',
          event: 'EMAIL_OTP',
          channel: 'email',
          outcome: EmailSendOutcome.SENT,
          toEmail: normalized,
          subject: 'Your YYEKAH code',
          meta: (meta ?? {
            source: 'cognito-brevo',
          }) as Prisma.InputJsonValue,
        },
      });
    }
    return this.getOtpQuota(normalized);
  }

  /**
   * Soft-reset this hour / last 24h OTP counters: stamp SENT/MOCK logs so
   * they no longer count, without deleting audit history.
   */
  async softResetOtp(email: string): Promise<OtpEmailQuota> {
    const normalized = email.trim().toLowerCase();
    const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const rows = await this.prisma.emailSendLog.findMany({
      where: {
        event: 'EMAIL_OTP',
        toEmail: normalized,
        outcome: { in: OTP_SENT_OUTCOMES },
        createdAt: { gte: dayAgo },
        AND: [this.otpLogNotReset()],
      },
      select: { id: true, meta: true },
    });
    const stamped = new Date().toISOString();
    for (const row of rows) {
      const prev =
        row.meta && typeof row.meta === 'object' && !Array.isArray(row.meta)
          ? (row.meta as Record<string, unknown>)
          : {};
      await this.prisma.emailSendLog.update({
        where: { id: row.id },
        data: {
          meta: { ...prev, staffResetAt: stamped } as Prisma.InputJsonValue,
        },
      });
    }
    return this.getOtpQuota(normalized);
  }

  async countOtpLast24h(): Promise<number> {
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
    return this.prisma.emailSendLog.count({
      where: {
        event: 'EMAIL_OTP',
        outcome: { in: OTP_SENT_OUTCOMES },
        createdAt: { gte: since },
      },
    });
  }

  /** Returns false when today's SENT+MOCK count is at/over the Console cap. */
  async assertDailySoftCap(cap: number): Promise<boolean> {
    const limit = Number.isFinite(cap) && cap > 0 ? cap : 80;
    const start = new Date();
    start.setUTCHours(0, 0, 0, 0);
    const n = await this.prisma.emailSendLog.count({
      where: {
        outcome: { in: OTP_SENT_OUTCOMES },
        createdAt: { gte: start },
      },
    });
    return n < limit;
  }

  /** Per-recipient caps for chatty events. Missing map = allowed. */
  async assertRecipientAllowed(
    event: EmailEvent,
    email: string,
  ): Promise<boolean> {
    const cap = RECIPIENT_CAPS[event];
    if (!cap) return true;
    const normalized = email.trim().toLowerCase();
    if (!normalized) return false;
    const hourAgo = new Date(Date.now() - 60 * 60 * 1000);
    const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const [hourCount, dayCount] = await Promise.all([
      this.prisma.emailSendLog.count({
        where: {
          event,
          toEmail: normalized,
          outcome: { in: OTP_SENT_OUTCOMES },
          createdAt: { gte: hourAgo },
        },
      }),
      this.prisma.emailSendLog.count({
        where: {
          event,
          toEmail: normalized,
          outcome: { in: OTP_SENT_OUTCOMES },
          createdAt: { gte: dayAgo },
        },
      }),
    ]);
    return hourCount < cap.hour && dayCount < cap.day;
  }
}
