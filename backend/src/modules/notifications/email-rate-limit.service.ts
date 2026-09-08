import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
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

@Injectable()
export class EmailRateLimitService {
  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  otpMaxPerHour(): number {
    const n = Number(this.config.get<string>('EMAIL_OTP_MAX_PER_HOUR') || 3);
    return Number.isFinite(n) && n > 0 ? n : 3;
  }

  otpMaxPerDay(): number {
    const n = Number(this.config.get<string>('EMAIL_OTP_MAX_PER_DAY') || 10);
    return Number.isFinite(n) && n > 0 ? n : 10;
  }

  async assertOtpEmailAllowed(email: string): Promise<void> {
    if (isStorefrontTestAuth(this.config)) return;

    const normalized = email.trim().toLowerCase();
    const hourAgo = new Date(Date.now() - 60 * 60 * 1000);
    const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);

    const [hourCount, dayCount] = await Promise.all([
      this.prisma.emailSendLog.count({
        where: {
          event: 'EMAIL_OTP',
          toEmail: normalized,
          outcome: { in: ['SENT', 'MOCK'] },
          createdAt: { gte: hourAgo },
        },
      }),
      this.prisma.emailSendLog.count({
        where: {
          event: 'EMAIL_OTP',
          toEmail: normalized,
          outcome: { in: ['SENT', 'MOCK'] },
          createdAt: { gte: dayAgo },
        },
      }),
    ]);

    if (hourCount >= this.otpMaxPerHour()) {
      throw new HttpException(
        'Too many OTP requests for this email — try again later.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    if (dayCount >= this.otpMaxPerDay()) {
      throw new HttpException(
        'Daily OTP limit reached for this email — try again tomorrow.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  async countOtpLast24h(): Promise<number> {
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
    return this.prisma.emailSendLog.count({
      where: {
        event: 'EMAIL_OTP',
        outcome: { in: ['SENT', 'MOCK'] },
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
        outcome: { in: ['SENT', 'MOCK'] },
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
          outcome: { in: ['SENT', 'MOCK'] },
          createdAt: { gte: hourAgo },
        },
      }),
      this.prisma.emailSendLog.count({
        where: {
          event,
          toEmail: normalized,
          outcome: { in: ['SENT', 'MOCK'] },
          createdAt: { gte: dayAgo },
        },
      }),
    ]);
    return hourCount < cap.hour && dayCount < cap.day;
  }
}
