import { Injectable, Logger } from '@nestjs/common';
import { AlertsService } from '../alerts/alerts.service';
import { EmailAdminService } from '../notifications/email-admin.service';
import { EmailRateLimitService } from '../notifications/email-rate-limit.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AwsUsageBundle, AwsUsageService } from './aws-usage.service';
import { NeonUsageService, NeonUsageMetrics } from './neon-usage.service';
import {
  ProviderSeverity,
  severityToAlertSeverity,
  maxSeverity,
} from './provider-severity.util';
import { SesUsageService } from './ses-usage.service';

export type ProvidersStatusResponse = {
  polledAt: string;
  aws: AwsUsageBundle;
  neon: NeonUsageMetrics & { severity: ProviderSeverity };
  emailAnalytics: Awaited<ReturnType<EmailAdminService['analytics']>>;
  outboundPaused: boolean;
  otpLimits: { perHour: number; perDay: number };
  otpSendsLast24h: number;
};

@Injectable()
export class ProvidersService {
  private readonly logger = new Logger(ProvidersService.name);
  private lastPollAt = 0;
  private cachedStatus: ProvidersStatusResponse | null = null;

  constructor(
    private readonly aws: AwsUsageService,
    private readonly ses: SesUsageService,
    private readonly neon: NeonUsageService,
    private readonly emailAdmin: EmailAdminService,
    private readonly emailRateLimit: EmailRateLimitService,
    private readonly notifications: NotificationsService,
    private readonly alerts: AlertsService,
  ) {}

  async getStatus(range = '7d'): Promise<ProvidersStatusResponse> {
    const now = Date.now();
    if (this.cachedStatus && now - this.lastPollAt < 60_000) {
      return this.cachedStatus;
    }
    return this.refreshAll(range);
  }

  async refreshAll(range = '7d'): Promise<ProvidersStatusResponse> {
    const [awsBundle, neonR, emailAnalytics, otpSendsLast24h] = await Promise.all([
      this.aws.poll(),
      this.neon.poll(),
      this.emailAdmin.analytics({ range }),
      this.emailRateLimit.countOtpLast24h(),
    ]);

    await Promise.all([
      this.ses.persistSnapshot(awsBundle.ses, awsBundle.ses.severity),
      this.aws.persistSnapshots(awsBundle),
      this.neon.persistSnapshot(neonR.metrics, neonR.severity),
    ]);

    await this.maybeEmitAlerts({ aws: awsBundle, neon: neonR });

    const settings = await this.notifications.getOrCreateSettings();

    const status: ProvidersStatusResponse = {
      polledAt: new Date().toISOString(),
      aws: awsBundle,
      neon: { ...neonR.metrics, severity: neonR.severity },
      emailAnalytics,
      outboundPaused: settings.outboundPaused,
      otpLimits: {
        perHour: this.emailRateLimit.otpMaxPerHour(),
        perDay: this.emailRateLimit.otpMaxPerDay(),
      },
      otpSendsLast24h,
    };
    this.cachedStatus = status;
    this.lastPollAt = Date.now();
    return status;
  }

  async setOutboundPaused(paused: boolean) {
    await this.emailAdmin.updateSettings({ outboundPaused: paused });
    this.cachedStatus = null;
    return { outboundPaused: paused };
  }

  private async maybeEmitAlerts(input: {
    aws: AwsUsageBundle;
    neon: { metrics: NeonUsageMetrics; severity: ProviderSeverity };
  }) {
    const overall = maxSeverity([
      input.aws.severity,
      input.neon.severity,
    ]);
    if (overall === 'info') return;

    const alerts: Array<{
      type: string;
      severity: ProviderSeverity;
      title: string;
      href: string;
    }> = [];

    if (
      input.aws.ses.severity === 'warning' ||
      input.aws.ses.severity === 'high' ||
      input.aws.ses.severity === 'critical'
    ) {
      alerts.push({
        type: 'infra.ses_quota',
        severity: input.aws.ses.severity,
        title: `SES 24h send ${input.aws.ses.sentLast24h ?? '?'}/${input.aws.ses.max24HourSend ?? '?'}`,
        href: '/providers',
      });
    }
    if (
      input.aws.ecs.severity === 'warning' ||
      input.aws.ecs.severity === 'high' ||
      input.aws.ecs.severity === 'critical'
    ) {
      alerts.push({
        type: 'infra.ecs_capacity',
        severity: input.aws.ecs.severity,
        title:
          input.aws.ecs.recommendation ??
          `ECS CPU ${input.aws.ecs.cpuPct ?? '?'}% / mem ${input.aws.ecs.memoryPct ?? '?'}%`,
        href: '/providers',
      });
    }
    if (
      input.neon.severity === 'warning' ||
      input.neon.severity === 'high' ||
      input.neon.severity === 'critical'
    ) {
      alerts.push({
        type: 'infra.neon_usage',
        severity: input.neon.severity,
        title: `Neon usage high — ${input.neon.metrics.computeCuHours} CU-h this cycle`,
        href: '/providers',
      });
    }

    for (const a of alerts) {
      try {
        const recent = await this.alerts.list({ take: 20 });
        const dup = recent.find(
          (r) =>
            r.type === a.type &&
            r.createdAt > new Date(Date.now() - 24 * 60 * 60 * 1000),
        );
        if (dup) continue;
        void this.alerts
          .emit({
            type: a.type,
            severity: severityToAlertSeverity(a.severity),
            title: a.title,
            href: a.href,
          })
          .catch((e) =>
            this.logger.warn(`Alert emit failed: ${(e as Error).message}`),
          );
      } catch (e) {
        this.logger.warn(`Alert dedupe failed: ${(e as Error).message}`);
      }
    }
  }
}
