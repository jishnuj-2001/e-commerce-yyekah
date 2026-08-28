import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  SESClient,
  GetSendQuotaCommand,
  GetSendStatisticsCommand,
  type SendDataPoint,
} from '@aws-sdk/client-ses';
import { PrismaService } from '../../common/prisma/prisma.service';
import {
  ProviderSeverity,
  severityFromRatio,
} from './provider-severity.util';

export type SesUsageMetrics = {
  max24HourSend?: number;
  maxSendRate?: number;
  sentLast24h?: number;
  bounces24h?: number;
  complaints24h?: number;
  transport: 'mock' | 'ses';
  configured: boolean;
  lastPolledAt?: string;
};

@Injectable()
export class SesUsageService {
  private readonly logger = new Logger(SesUsageService.name);
  private client: SESClient | null = null;

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  private getClient(): SESClient {
    if (!this.client) {
      const region =
        this.config.get<string>('AWS_REGION') ||
        this.config.get<string>('COGNITO_REGION') ||
        'ap-south-1';
      this.client = new SESClient({ region });
    }
    return this.client;
  }

  isConfigured(): boolean {
    const forced = (this.config.get<string>('EMAIL_TRANSPORT') || '').trim().toLowerCase();
    if (forced === 'mock') return false;
    if (forced === 'ses') return true;
    return Boolean((this.config.get<string>('AWS_REGION') || '').trim());
  }

  computeSeverity(metrics: SesUsageMetrics): ProviderSeverity {
    if (!metrics.configured) return 'info';
    if (
      metrics.max24HourSend != null &&
      metrics.sentLast24h != null &&
      metrics.max24HourSend > 0
    ) {
      return severityFromRatio(metrics.sentLast24h, metrics.max24HourSend);
    }
    return 'info';
  }

  async poll(): Promise<{
    metrics: SesUsageMetrics;
    severity: ProviderSeverity;
  }> {
    const configured = this.isConfigured();
    const base: SesUsageMetrics = {
      transport: configured ? 'ses' : 'mock',
      configured,
    };
    if (!configured) {
      return { metrics: base, severity: 'info' };
    }

    try {
      const client = this.getClient();
      const [quota, stats] = await Promise.all([
        client.send(new GetSendQuotaCommand({})),
        client.send(new GetSendStatisticsCommand({})),
      ]);

      const points = (stats.SendDataPoints ?? []).sort(
        (a: SendDataPoint, b: SendDataPoint) =>
          (b.Timestamp?.getTime() ?? 0) - (a.Timestamp?.getTime() ?? 0),
      );
      const dayAgo = Date.now() - 24 * 60 * 60 * 1000;
      let sentLast24h = 0;
      let bounces24h = 0;
      let complaints24h = 0;
      for (const p of points) {
        if ((p.Timestamp?.getTime() ?? 0) < dayAgo) continue;
        sentLast24h += p.DeliveryAttempts ?? 0;
        bounces24h += p.Bounces ?? 0;
        complaints24h += p.Complaints ?? 0;
      }

      const metrics: SesUsageMetrics = {
        ...base,
        max24HourSend: quota.Max24HourSend,
        maxSendRate: quota.MaxSendRate,
        sentLast24h,
        bounces24h,
        complaints24h,
        lastPolledAt: new Date().toISOString(),
      };
      const severity = this.computeSeverity(metrics);
      return { metrics, severity };
    } catch (e) {
      this.logger.warn(`SES quota poll failed: ${(e as Error).message}`);
      return {
        metrics: {
          ...base,
          lastPolledAt: new Date().toISOString(),
        },
        severity: 'info',
      };
    }
  }

  async persistSnapshot(metrics: SesUsageMetrics, severity: ProviderSeverity) {
    const env = (this.config.get<string>('NODE_ENV') || 'dev').slice(0, 32);
    await this.prisma.providerUsageSnapshot.create({
      data: {
        provider: 'aws_ses',
        env,
        metrics: metrics as object,
        severity,
      },
    });
  }
}
