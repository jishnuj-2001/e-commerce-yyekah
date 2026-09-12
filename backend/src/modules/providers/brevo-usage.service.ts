import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../common/prisma/prisma.service';
import {
  BrevoEmailService,
  brevoKeyError,
} from '../notifications/brevo-email.service';
import {
  ProviderSeverity,
  maxSeverity,
} from './provider-severity.util';
import { InfraSettingsService } from './infra-settings.service';
import { ratioSeverity } from './infra-thresholds';

export type BrevoAggregatedStats = {
  requests?: number;
  delivered?: number;
  hardBounces?: number;
  softBounces?: number;
  spamReports?: number;
  blocked?: number;
};

export type BrevoUsageMetrics = {
  transport: 'mock' | 'brevo';
  configured: boolean;
  planType?: string;
  creditsRemaining?: number;
  /** Real plan cap when Brevo reports one — never remaining + sends. */
  creditsLimit?: number;
  relayEnabled?: boolean;
  sentLast24h?: number;
  delivered24h?: number;
  bounces24h?: number;
  complaints24h?: number;
  blocked24h?: number;
  sentLast30d?: number;
  domainAuthenticated?: boolean;
  domainVerified?: boolean;
  helloSenderActive?: boolean;
  keyKind?: 'api' | 'smtp' | 'missing' | 'unknown';
  lastPolledAt?: string;
  error?: string;
  /** Persisted for history tooltips — not from Brevo API. */
  emailByCategory?: Record<string, number>;
};

@Injectable()
export class BrevoUsageService {
  private readonly logger = new Logger(BrevoUsageService.name);

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly brevo: BrevoEmailService,
    private readonly infra: InfraSettingsService,
  ) {}

  isConfigured(): boolean {
    if (this.brevo.resolveTransport() === 'mock') return false;
    const kind = this.brevo.keyKind();
    return kind === 'api' || kind === 'unknown';
  }

  async computeSeverity(metrics: BrevoUsageMetrics): Promise<ProviderSeverity> {
    if (!metrics.configured) return 'warning';
    const t = await this.infra.resolved();
    const levels: ProviderSeverity[] = ['info'];
    if (metrics.error) levels.push('warning');
    if (metrics.relayEnabled === false) levels.push('critical');
    if (metrics.domainAuthenticated === false) levels.push('critical');
    if (metrics.helloSenderActive === false) levels.push('warning');
    if (metrics.creditsLimit && metrics.creditsLimit > 0) {
      const used = Math.max(
        0,
        metrics.creditsLimit - (metrics.creditsRemaining ?? 0),
      );
      levels.push(ratioSeverity(used, metrics.creditsLimit, t));
    } else if (metrics.creditsRemaining != null) {
      if (metrics.creditsRemaining <= 0) levels.push('critical');
    }
    const sent = metrics.sentLast24h ?? 0;
    const bounces = (metrics.bounces24h ?? 0) + (metrics.complaints24h ?? 0);
    if (
      sent >= t.brevo.bounceMinSent &&
      bounces / sent >= t.brevo.bounceWarnPct / 100
    ) {
      levels.push('warning');
    }
    return maxSeverity(levels);
  }

  private async aggregatedReport(
    key: string,
    days: number,
  ): Promise<BrevoAggregatedStats> {
    const res = await fetch(
      `https://api.brevo.com/v3/smtp/statistics/aggregatedReport?days=${days}`,
      {
        headers: { accept: 'application/json', 'api-key': key },
      },
    );
    if (!res.ok) return {};
    const json = (await res.json()) as {
      requests?: number;
      delivered?: number;
      hardBounces?: number;
      softBounces?: number;
      spamReports?: number;
      blocked?: number;
    };
    return {
      requests: json.requests,
      delivered: json.delivered,
      hardBounces: json.hardBounces,
      softBounces: json.softBounces,
      spamReports: json.spamReports,
      blocked: json.blocked,
    };
  }

  async poll(): Promise<{
    metrics: BrevoUsageMetrics;
    severity: ProviderSeverity;
  }> {
    const configured = this.isConfigured();
    const transport = this.brevo.resolveTransport();
    const keyKind = this.brevo.keyKind();
    const base: BrevoUsageMetrics = { transport, configured, keyKind };
    if (!configured) {
      return {
        metrics: { ...base, error: brevoKeyError(keyKind) ?? undefined },
        severity: await this.computeSeverity(base),
      };
    }

    const key = this.brevo.apiKey();
    try {
      const [accountRes, day, month, senders, domains] = await Promise.all([
        fetch('https://api.brevo.com/v3/account', {
          headers: { accept: 'application/json', 'api-key': key },
        }),
        this.aggregatedReport(key, 1),
        this.aggregatedReport(key, 30),
        this.brevo.listActiveSenders(),
        this.brevo.listDomains(),
      ]);

      let creditsRemaining: number | undefined;
      let creditsLimit: number | undefined;
      let planType: string | undefined;
      let relayEnabled: boolean | undefined;
      let pollError: string | undefined;
      if (accountRes.ok) {
        const account = (await accountRes.json()) as {
          plan?: {
            credits?: number;
            creditsLimit?: number;
            creditsType?: string;
            type?: string;
          }[];
          relay?: { enabled?: boolean };
        };
        const plans = account.plan ?? [];
        const sendPlan =
          plans.find(
            (p) => p.creditsType === 'sendLimit' && p.type !== 'sms',
          ) ??
          plans.find((p) => p.type !== 'sms' && typeof p.credits === 'number');
        creditsRemaining = sendPlan?.credits;
        planType = sendPlan?.type;
        relayEnabled = account.relay?.enabled;
        if (
          typeof sendPlan?.creditsLimit === 'number' &&
          sendPlan.creditsLimit > 0
        ) {
          creditsLimit = sendPlan.creditsLimit;
        }
      } else {
        pollError = `Brevo account ${accountRes.status}`;
      }

      const root = domains.find((d) => d.domainName === 'yyekah.com');
      const hello = senders.find((s) => s.email === 'hello@yyekah.com');

      const metrics: BrevoUsageMetrics = {
        ...base,
        planType,
        creditsRemaining,
        creditsLimit,
        relayEnabled,
        sentLast24h: day.requests,
        delivered24h: day.delivered,
        bounces24h: (day.hardBounces ?? 0) + (day.softBounces ?? 0),
        complaints24h: day.spamReports,
        blocked24h: day.blocked,
        sentLast30d: month.requests,
        domainAuthenticated: root ? Boolean(root.authenticated) : undefined,
        domainVerified: root ? Boolean(root.verified) : undefined,
        helloSenderActive: hello ? hello.active : undefined,
        lastPolledAt: new Date().toISOString(),
        error: pollError,
      };
      return { metrics, severity: await this.computeSeverity(metrics) };
    } catch (e) {
      this.logger.warn(`Brevo usage poll failed: ${(e as Error).message}`);
      return {
        metrics: {
          ...base,
          lastPolledAt: new Date().toISOString(),
          error: (e as Error).message,
        },
        severity: 'warning',
      };
    }
  }

  async persistSnapshot(metrics: BrevoUsageMetrics, severity: ProviderSeverity) {
    const env = (this.config.get<string>('NODE_ENV') || 'dev').slice(0, 32);
    await this.prisma.providerUsageSnapshot.create({
      data: {
        provider: 'brevo',
        env,
        metrics: metrics as object,
        severity,
      },
    });
  }
}
