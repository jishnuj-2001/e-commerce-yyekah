import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../common/prisma/prisma.service';
import {
  ProviderSeverity,
  severityFromRatio,
} from './provider-severity.util';

/** Published Resend Free tier limits (not configurable — from Resend docs). */
const RESEND_FREE_DAILY = 100;
const RESEND_FREE_MONTHLY = 3000;

export type ResendUsageMetrics = {
  usedDaily?: number;
  usedMonthly?: number;
  limitDaily?: number | null;
  limitMonthly?: number | null;
  planTier: 'free' | 'paid' | 'unknown';
  limitsSource: string;
  limitsNote?: string;
  cycleStart: string;
  transport: 'mock' | 'resend';
  lastPolledAt?: string;
  metricsSentMonth?: number;
};

@Injectable()
export class ResendUsageService {
  private readonly logger = new Logger(ResendUsageService.name);
  private cachedHeaders: {
    usedDaily?: number;
    usedMonthly?: number;
    hasDailyHeader?: boolean;
    at: number;
  } | null = null;

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  resolveApiKey(): string | undefined {
    const raw = (this.config.get<string>('RESEND_API_KEY') || '').trim();
    if (!raw || raw === 'replace-me' || raw.startsWith('re_replace')) {
      return undefined;
    }
    return raw;
  }

  cycleStartIso(): string {
    const now = new Date();
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
  }

  recordHeaders(headers: Headers | Record<string, string | undefined>) {
    const get = (k: string) => {
      if (headers instanceof Headers) return headers.get(k);
      const lower = k.toLowerCase();
      for (const [key, val] of Object.entries(headers)) {
        if (key.toLowerCase() === lower) return val;
      }
      return undefined;
    };
    const dailyRaw = get('x-resend-daily-quota');
    const monthlyRaw = get('x-resend-monthly-quota');
    const daily = dailyRaw != null ? parseInt(dailyRaw, 10) : NaN;
    const monthly = monthlyRaw != null ? parseInt(monthlyRaw, 10) : NaN;
    if (!Number.isFinite(daily) && !Number.isFinite(monthly)) return;
    this.cachedHeaders = {
      usedDaily: Number.isFinite(daily) ? daily : undefined,
      usedMonthly: Number.isFinite(monthly) ? monthly : undefined,
      hasDailyHeader: dailyRaw != null,
      at: Date.now(),
    };
  }

  inferLimits(hasDailyHeader: boolean): {
    limitDaily: number | null;
    limitMonthly: number | null;
    planTier: ResendUsageMetrics['planTier'];
    limitsSource: string;
    limitsNote?: string;
  } {
    if (hasDailyHeader) {
      return {
        limitDaily: RESEND_FREE_DAILY,
        limitMonthly: RESEND_FREE_MONTHLY,
        planTier: 'free',
        limitsSource: 'resend_api_headers',
        limitsNote:
          'Free plan inferred (daily quota header present). Limits are Resend’s published Free tier caps.',
      };
    }
    const envMonthly = Number(
      this.config.get<string>('RESEND_MONTHLY_LIMIT') || '',
    );
    const paidMonthly =
      Number.isFinite(envMonthly) && envMonthly > 0 ? envMonthly : null;
    return {
      limitDaily: null,
      planTier: hasDailyHeader === false ? 'paid' : 'unknown',
      limitMonthly: paidMonthly,
      limitsSource: 'resend_api_headers',
      limitsNote: paidMonthly
        ? `Paid plan (no daily cap header). Monthly cap ${paidMonthly} from RESEND_MONTHLY_LIMIT — Resend does not expose plan limits via API.`
        : 'Paid or unknown plan — Resend API returns used counts only. Set RESEND_MONTHLY_LIMIT for progress bars, or check Resend → Settings → Usage.',
    };
  }

  computeSeverity(metrics: ResendUsageMetrics): ProviderSeverity {
    const order: ProviderSeverity[] = ['info', 'warning', 'high', 'critical'];
    let maxIdx = 0;
    if (
      metrics.limitDaily != null &&
      metrics.usedDaily != null
    ) {
      maxIdx = Math.max(
        maxIdx,
        order.indexOf(
          severityFromRatio(metrics.usedDaily, metrics.limitDaily),
        ),
      );
    }
    if (
      metrics.limitMonthly != null &&
      metrics.usedMonthly != null
    ) {
      maxIdx = Math.max(
        maxIdx,
        order.indexOf(
          severityFromRatio(metrics.usedMonthly, metrics.limitMonthly),
        ),
      );
    }
    return order[maxIdx];
  }

  async probeQuotaHeaders(apiKey: string): Promise<Headers> {
    try {
      const res = await fetch('https://api.resend.com/emails?limit=1', {
        headers: { Authorization: `Bearer ${apiKey}` },
      });
      this.recordHeaders(res.headers);
      return res.headers;
    } catch (e) {
      this.logger.warn(`Resend header probe failed: ${(e as Error).message}`);
      return new Headers();
    }
  }

  async poll(): Promise<{
    metrics: ResendUsageMetrics;
    severity: ProviderSeverity;
  }> {
    const apiKey = this.resolveApiKey();
    const cycleStart = this.cycleStartIso();
    const base: ResendUsageMetrics = {
      limitDaily: null,
      limitMonthly: null,
      planTier: 'unknown',
      limitsSource: 'none',
      cycleStart,
      transport: apiKey ? 'resend' : 'mock',
    };

    if (!apiKey) {
      return { metrics: base, severity: 'info' };
    }

    let usedDaily = this.cachedHeaders?.usedDaily;
    let usedMonthly = this.cachedHeaders?.usedMonthly;
    let hasDailyHeader = this.cachedHeaders?.hasDailyHeader ?? false;

    const headerSnap = await this.prisma.providerUsageSnapshot.findFirst({
      where: { provider: 'resend_headers' },
      orderBy: { polledAt: 'desc' },
    });
    if (headerSnap?.metrics && typeof headerSnap.metrics === 'object') {
      const m = headerSnap.metrics as {
        usedDaily?: number;
        usedMonthly?: number;
        hasDailyHeader?: boolean;
      };
      if (m.usedDaily != null) usedDaily = m.usedDaily;
      if (m.usedMonthly != null) usedMonthly = m.usedMonthly;
      if (m.hasDailyHeader != null) hasDailyHeader = m.hasDailyHeader;
    }

    let metricsSentMonth: number | undefined;
    const now = new Date();
    const monthStart = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1),
    );
    const startStr = monthStart.toISOString().slice(0, 10);
    const endStr = now.toISOString().slice(0, 10);

    try {
      await this.probeQuotaHeaders(apiKey);
      if (this.cachedHeaders?.usedDaily != null) {
        usedDaily = this.cachedHeaders.usedDaily;
      }
      if (this.cachedHeaders?.usedMonthly != null) {
        usedMonthly = this.cachedHeaders.usedMonthly;
      }
      if (this.cachedHeaders?.hasDailyHeader != null) {
        hasDailyHeader = this.cachedHeaders.hasDailyHeader;
      }

      const url = new URL('https://api.resend.com/emails/metrics');
      url.searchParams.set('start_date', startStr);
      url.searchParams.set('end_date', endStr);
      url.searchParams.set('metrics', 'sent');
      url.searchParams.set('dimensions', 'period');
      url.searchParams.set('granularity', 'daily');

      const res = await fetch(url.toString(), {
        headers: { Authorization: `Bearer ${apiKey}` },
      });
      if (res.ok) {
        const body = (await res.json()) as {
          totals?: { sent?: number };
          data?: { sent?: number }[];
        };
        if (typeof body.totals?.sent === 'number') {
          metricsSentMonth = body.totals.sent;
        } else if (body.data?.length) {
          metricsSentMonth = body.data.reduce(
            (s, row) => s + (row.sent ?? 0),
            0,
          );
        }
      }
      this.recordHeaders(res.headers);
    } catch (e) {
      this.logger.warn(`Resend metrics poll failed: ${(e as Error).message}`);
    }

    const inferred = this.inferLimits(hasDailyHeader);

    const metrics: ResendUsageMetrics = {
      ...base,
      ...inferred,
      usedDaily,
      usedMonthly,
      metricsSentMonth,
      lastPolledAt: new Date().toISOString(),
    };
    const severity = this.computeSeverity(metrics);
    return { metrics, severity };
  }

  async persistSnapshot(metrics: ResendUsageMetrics, severity: ProviderSeverity) {
    const env = (this.config.get<string>('NODE_ENV') || 'dev').slice(0, 32);
    await this.prisma.providerUsageSnapshot.create({
      data: {
        provider: 'resend',
        env,
        metrics: metrics as object,
        severity,
      },
    });
  }
}
