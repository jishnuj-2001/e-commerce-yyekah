import { Injectable, Logger } from '@nestjs/common';
import { OrderStatus, RefundStatus, ShipmentStatus } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AlertsService } from '../alerts/alerts.service';
import { EmailAdminService } from '../notifications/email-admin.service';
import { EmailRateLimitService } from '../notifications/email-rate-limit.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AwsUsageBundle, AwsUsageService } from './aws-usage.service';
import { BrevoUsageMetrics, BrevoUsageService } from './brevo-usage.service';
import { InfraSettingsService } from './infra-settings.service';
import type { InfraThresholds } from './infra-thresholds';
import { NeonUsageService, NeonUsageMetrics } from './neon-usage.service';
import {
  ProviderSeverity,
  severityToAlertSeverity,
  maxSeverity,
} from './provider-severity.util';
import {
  buildProvidersOverview,
  type ProvidersOverview,
} from './providers-overview';
import { ProviderRuntimeService } from './provider-runtime.service';
import type { ProviderRuntimePatch } from './provider-runtime.types';

export type ProviderHistoryPoint = {
  polledAt: string;
  brevoSent24h?: number;
  brevoCredits?: number;
  brevoBounces24h?: number;
  emailCatOrders?: number;
  emailCatAuth?: number;
  emailCatSupport?: number;
  emailCatAnnouncements?: number;
  emailCatCatalog?: number;
  neonCompute?: number;
  neonStorage?: number;
  neonTransfer?: number;
  neonLatencyMs?: number;
  ecsCpu?: number;
  ecsMem?: number;
  ecsP95?: number;
  albRequests?: number;
  alb5xx?: number;
  albP95?: number;
  s3Requests?: number;
  s3SizeBytes?: number;
  s3ByPrefix?: { prefix: string; bytes: number; objects: number }[];
  cognitoSignIn?: number;
  cognitoStaffSignIn?: number;
  cognitoCustomerSignIn?: number;
  cognitoStaffRefresh?: number;
  cognitoCustomerRefresh?: number;
  cfRequests?: number;
  cfErrorPct?: number;
  cfApiRequests?: number;
  cfMediaRequests?: number;
  cfApiErrorPct?: number;
  cfMediaErrorPct?: number;
  apiStaffReq?: number;
  apiCustomerReq?: number;
  apiPublicReq?: number;
};

export type CommerceDay = {
  date: string;
  payments?: number;
  capturedPaise?: number;
  failed?: number;
  refunds?: number;
  shipments?: number;
  delivered?: number;
};

export type ProvidersStatusResponse = {
  polledAt: string;
  runtime: Awaited<ReturnType<ProviderRuntimeService['get']>>;
  aws: AwsUsageBundle;
  brevo: BrevoUsageMetrics & { severity: ProviderSeverity };
  neon: NeonUsageMetrics & { severity: ProviderSeverity };
  emailAnalytics: Awaited<ReturnType<EmailAdminService['analytics']>>;
  outboundPaused: boolean;
  otpLimits: { perHour: number; perDay: number };
  otpSendsLast24h: number;
  thresholds: InfraThresholds;
  overview: ProvidersOverview;
  commerce: {
    razorpay: {
      payments24h: number;
      capturedPaise24h: number;
      failed24h: number;
      refunds24h: number;
      series: CommerceDay[];
    };
    delhivery: {
      created24h: number;
      labelledOpen: number;
      inTransit: number;
      delivered24h: number;
      failed24h: number;
      series: CommerceDay[];
    };
  };
};

@Injectable()
export class ProvidersService {
  private readonly logger = new Logger(ProvidersService.name);
  private lastPollAt = 0;
  private cachedStatus: ProvidersStatusResponse | null = null;

  constructor(
    private readonly aws: AwsUsageService,
    private readonly brevo: BrevoUsageService,
    private readonly neon: NeonUsageService,
    private readonly emailAdmin: EmailAdminService,
    private readonly emailRateLimit: EmailRateLimitService,
    private readonly notifications: NotificationsService,
    private readonly alerts: AlertsService,
    private readonly prisma: PrismaService,
    private readonly infra: InfraSettingsService,
    private readonly runtime: ProviderRuntimeService,
  ) {}

  async snapshotHistory(limit = 24): Promise<{
    points: ProviderHistoryPoint[];
    commerce: { razorpay: CommerceDay[]; delhivery: CommerceDay[] };
  }> {
    const take = Number.isFinite(limit) && limit > 0 ? Math.min(96, limit) : 96;
    const rows = await this.prisma.providerUsageSnapshot.findMany({
      where: { provider: { in: ['brevo', 'neon', 'aws_bundle'] } },
      orderBy: { polledAt: 'desc' },
      take: take * 6,
      select: { provider: true, metrics: true, polledAt: true },
    });
    const byTime = new Map<string, ProviderHistoryPoint>();
    const bucket = (at: Date) => {
      const d = new Date(at);
      d.setSeconds(0, 0);
      d.setMilliseconds(0);
      const min = d.getMinutes();
      d.setMinutes(min - (min % 15));
      return d.toISOString();
    };
    const asObj = (m: unknown) =>
      m && typeof m === 'object' ? (m as Record<string, unknown>) : {};
    const num = (v: unknown) =>
      typeof v === 'number' && Number.isFinite(v) ? v : undefined;
    const nested = (m: Record<string, unknown>, key: string) =>
      m[key] && typeof m[key] === 'object'
        ? (m[key] as Record<string, unknown>)
        : undefined;

    for (const r of rows) {
      const key = bucket(r.polledAt);
      const point = byTime.get(key) ?? { polledAt: key };
      const m = asObj(r.metrics);
      if (r.provider === 'brevo') {
        point.brevoSent24h = num(m.sentLast24h);
        point.brevoCredits = num(m.creditsRemaining);
        point.brevoBounces24h = num(m.bounces24h);
        const cats =
          m.emailByCategory && typeof m.emailByCategory === 'object'
            ? (m.emailByCategory as Record<string, unknown>)
            : {};
        point.emailCatOrders = num(cats.ORDERS);
        point.emailCatAuth = num(cats.AUTH);
        point.emailCatSupport = num(cats.SUPPORT);
        point.emailCatAnnouncements = num(cats.ANNOUNCEMENTS);
        point.emailCatCatalog = num(cats.CATALOG);
      } else if (r.provider === 'neon') {
        point.neonCompute = num(m.computeCuHours);
        point.neonStorage = num(m.storageGb);
        point.neonTransfer = num(m.transferGb);
        point.neonLatencyMs = num(m.dbLatencyMs);
      } else if (r.provider === 'aws_bundle') {
        const ecs = nested(m, 'ecs');
        const alb = nested(m, 'alb');
        const s3 = nested(m, 's3');
        const cognitoStaff = nested(m, 'cognitoStaff') ?? nested(m, 'cognito');
        const cognitoCustomer = nested(m, 'cognitoCustomer');
        const vol = nested(m, 'requestVolume');
        const vol15 = vol ? (nested(vol, 'last15m') ?? vol) : undefined;
        const cfList = Array.isArray(m.cloudfront)
          ? (m.cloudfront as Record<string, unknown>[])
          : [];
        const cf0 = cfList[0];
        const cfApi =
          cfList.find(
            (c) =>
              (typeof c.label === 'string' ? c.label : '').toLowerCase() ===
              'api',
          ) ?? cf0;
        const cfMedia = cfList.find((c) =>
          (typeof c.label === 'string' ? c.label : '')
            .toLowerCase()
            .includes('media'),
        );
        point.ecsCpu = num(ecs?.cpuPct);
        point.ecsMem = num(ecs?.memoryPct);
        point.ecsP95 = num(ecs?.p95LatencyMs);
        point.albRequests = num(alb?.requestCount);
        point.alb5xx = num(alb?.target5xx);
        point.albP95 = num(alb?.p95LatencyMs);
        point.s3Requests = num(s3?.requests24h);
        point.s3SizeBytes = num(s3?.sizeBytes);
        if (Array.isArray(s3?.byPrefix)) {
          point.s3ByPrefix = (
            s3.byPrefix as {
              prefix?: string;
              bytes?: number;
              objects?: number;
            }[]
          )
            .filter((p) => p?.prefix)
            .map((p) => ({
              prefix: String(p.prefix),
              bytes: Number(p.bytes) || 0,
              objects: Number(p.objects) || 0,
            }));
        }
        point.cognitoSignIn = num(cognitoStaff?.signInSuccesses);
        point.cognitoStaffSignIn = num(cognitoStaff?.signInSuccesses);
        point.cognitoCustomerSignIn = num(cognitoCustomer?.signInSuccesses);
        point.cognitoStaffRefresh = num(cognitoStaff?.tokenRefreshSuccesses);
        point.cognitoCustomerRefresh = num(
          cognitoCustomer?.tokenRefreshSuccesses,
        );
        point.cfRequests = num(cfApi?.requests24h);
        point.cfErrorPct = num(cfApi?.errorRatePct);
        point.cfApiRequests = num(cfApi?.requests24h);
        point.cfMediaRequests = num(cfMedia?.requests24h);
        point.cfApiErrorPct = num(cfApi?.errorRatePct);
        point.cfMediaErrorPct = num(cfMedia?.errorRatePct);
        point.apiStaffReq = num(vol15?.staff);
        point.apiCustomerReq = num(vol15?.customer);
        point.apiPublicReq = num(vol15?.public);
      }
      byTime.set(key, point);
    }
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    const points = [...byTime.values()]
      .filter((p) => new Date(p.polledAt).getTime() >= cutoff)
      .sort((a, b) => a.polledAt.localeCompare(b.polledAt))
      .slice(-take);
    const commerce = await this.commerceHourly(24);
    return { points, commerce };
  }

  private hourKey(d: Date) {
    const x = new Date(d);
    x.setMinutes(0, 0, 0);
    x.setMilliseconds(0);
    return x.toISOString();
  }

  private emptyHours(n: number): Map<string, CommerceDay> {
    const map = new Map<string, CommerceDay>();
    const now = new Date();
    now.setMinutes(0, 0, 0);
    now.setMilliseconds(0);
    for (let i = n - 1; i >= 0; i--) {
      const date = this.hourKey(new Date(now.getTime() - i * 3_600_000));
      map.set(date, { date });
    }
    return map;
  }

  async commerceHourly(hours = 24): Promise<{
    razorpay: CommerceDay[];
    delhivery: CommerceDay[];
  }> {
    const since = new Date(Date.now() - hours * 3_600_000);
    const rzp = this.emptyHours(hours);
    const del = this.emptyHours(hours);

    const [paid, failed, refunded, shipments, delivered] = await Promise.all([
      this.prisma.order.findMany({
        where: { paidAt: { gte: since } },
        select: { paidAt: true, totalPaise: true },
      }),
      this.prisma.order.findMany({
        where: {
          status: OrderStatus.FAILED_PAYMENT,
          createdAt: { gte: since },
        },
        select: { createdAt: true },
      }),
      this.prisma.order.findMany({
        where: {
          refundStatus: RefundStatus.COMPLETED,
          updatedAt: { gte: since },
        },
        select: { updatedAt: true },
      }),
      this.prisma.shipment.findMany({
        where: { createdAt: { gte: since } },
        select: { createdAt: true },
      }),
      this.prisma.order.findMany({
        where: {
          status: OrderStatus.DELIVERED,
          updatedAt: { gte: since },
        },
        select: { updatedAt: true },
      }),
    ]);

    for (const o of paid) {
      if (!o.paidAt) continue;
      const row = rzp.get(this.hourKey(o.paidAt));
      if (!row) continue;
      row.payments = (row.payments ?? 0) + 1;
      row.capturedPaise = (row.capturedPaise ?? 0) + o.totalPaise;
    }
    for (const o of failed) {
      const row = rzp.get(this.hourKey(o.createdAt));
      if (row) row.failed = (row.failed ?? 0) + 1;
    }
    for (const o of refunded) {
      const row = rzp.get(this.hourKey(o.updatedAt));
      if (row) row.refunds = (row.refunds ?? 0) + 1;
    }
    for (const s of shipments) {
      const row = del.get(this.hourKey(s.createdAt));
      if (row) row.shipments = (row.shipments ?? 0) + 1;
    }
    for (const o of delivered) {
      const row = del.get(this.hourKey(o.updatedAt));
      if (row) row.delivered = (row.delivered ?? 0) + 1;
    }

    return {
      razorpay: [...rzp.values()],
      delhivery: [...del.values()],
    };
  }

  async commerceSnapshot() {
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const [
      payments24h,
      captured,
      failed24h,
      refunds24h,
      created24h,
      labelledOpen,
      inTransit,
      delivered24h,
      failedShip24h,
      series,
    ] = await Promise.all([
      this.prisma.order.count({ where: { paidAt: { gte: since } } }),
      this.prisma.order.aggregate({
        where: { paidAt: { gte: since } },
        _sum: { totalPaise: true },
      }),
      this.prisma.order.count({
        where: {
          status: OrderStatus.FAILED_PAYMENT,
          createdAt: { gte: since },
        },
      }),
      this.prisma.order.count({
        where: {
          refundStatus: RefundStatus.COMPLETED,
          updatedAt: { gte: since },
        },
      }),
      this.prisma.shipment.count({ where: { createdAt: { gte: since } } }),
      this.prisma.shipment.count({
        where: { status: ShipmentStatus.LABEL_READY },
      }),
      this.prisma.shipment.count({
        where: { status: ShipmentStatus.SHIPPED },
      }),
      this.prisma.order.count({
        where: { status: OrderStatus.DELIVERED, updatedAt: { gte: since } },
      }),
      this.prisma.shipment.count({
        where: {
          status: ShipmentStatus.CANCELLED,
          updatedAt: { gte: since },
        },
      }),
      this.commerceHourly(24),
    ]);
    return {
      razorpay: {
        payments24h,
        capturedPaise24h: captured._sum.totalPaise ?? 0,
        failed24h,
        refunds24h,
        series: series.razorpay,
      },
      delhivery: {
        created24h,
        labelledOpen,
        inTransit,
        delivered24h,
        failed24h: failedShip24h,
        series: series.delhivery,
      },
    };
  }

  getThresholds() {
    return this.infra.get();
  }

  async updateThresholds(patch: Partial<InfraThresholds>) {
    const next = await this.infra.update(patch);
    this.cachedStatus = null;
    return next;
  }

  async getStatus(range = '24h'): Promise<ProvidersStatusResponse> {
    const now = Date.now();
    if (this.cachedStatus && now - this.lastPollAt < 60_000) {
      return this.cachedStatus;
    }
    return this.refreshAll(range);
  }

  async refreshAll(range = '24h'): Promise<ProvidersStatusResponse> {
    const [
      awsBundle,
      brevoR,
      neonR,
      emailAnalytics,
      otpSendsLast24h,
      commerce,
      thresholds,
      runtime,
    ] = await Promise.all([
      this.aws.poll(),
      this.brevo.poll(),
      this.neon.poll(),
      this.emailAdmin.analytics({ range }),
      this.emailRateLimit.countOtpLast24h(),
      this.commerceSnapshot(),
      this.infra.resolved(),
      this.runtime.get(),
    ]);

    const emailByCategory = Object.fromEntries(
      (emailAnalytics.byCategory ?? []).map((c) => [c.category, c.sent]),
    );
    await Promise.all([
      this.brevo.persistSnapshot(
        { ...brevoR.metrics, emailByCategory },
        brevoR.severity,
      ),
      this.aws.persistSnapshots(awsBundle),
      this.neon.persistSnapshot(neonR.metrics, neonR.severity),
    ]);

    await this.maybeEmitAlerts({
      aws: awsBundle,
      brevo: { ...brevoR.metrics, severity: brevoR.severity },
      neon: neonR,
    });

    const settings = await this.notifications.getOrCreateSettings();
    const otpCaps = await this.emailRateLimit.resolvedOtpCaps();

    const status: ProvidersStatusResponse = {
      polledAt: new Date().toISOString(),
      runtime,
      aws: awsBundle,
      brevo: { ...brevoR.metrics, severity: brevoR.severity },
      neon: { ...neonR.metrics, severity: neonR.severity },
      emailAnalytics,
      outboundPaused: settings.outboundPaused,
      otpLimits: {
        perHour: otpCaps.hour,
        perDay: otpCaps.day,
      },
      otpSendsLast24h,
      thresholds,
      overview: buildProvidersOverview({
        aws: awsBundle,
        brevo: { ...brevoR.metrics, severity: brevoR.severity },
        neon: { ...neonR.metrics, severity: neonR.severity },
        outboundPaused: settings.outboundPaused,
        otpLimits: { perHour: otpCaps.hour, perDay: otpCaps.day },
        otpSendsLast24h,
        thresholds,
      }),
      commerce,
    };
    this.cachedStatus = status;
    this.lastPollAt = Date.now();
    return status;
  }

  async refreshS3Inventory(): Promise<ProvidersStatusResponse> {
    await this.aws.refreshS3Inventory();
    return this.refreshAll('24h');
  }

  async setOutboundPaused(paused: boolean) {
    await this.emailAdmin.updateSettings({ outboundPaused: paused });
    this.cachedStatus = null;
    return { outboundPaused: paused };
  }

  async updateRuntime(
    patch: ProviderRuntimePatch,
    actor: { id: string; email?: string },
  ) {
    const result = await this.runtime.update(patch, actor);
    this.cachedStatus = null;
    return result;
  }

  private async maybeEmitAlerts(input: {
    aws: AwsUsageBundle;
    brevo: BrevoUsageMetrics & { severity: ProviderSeverity };
    neon: { metrics: NeonUsageMetrics; severity: ProviderSeverity };
  }) {
    const overall = maxSeverity([
      input.aws.severity,
      input.brevo.severity,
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
      input.brevo.relayEnabled === false ||
      input.brevo.severity === 'critical'
    ) {
      if (input.brevo.relayEnabled === false) {
        alerts.push({
          type: 'infra.brevo_relay',
          severity: 'critical',
          title: 'Brevo transactional relay is off',
          href: '/?tab=providers',
        });
      }
      if (input.brevo.domainAuthenticated === false) {
        alerts.push({
          type: 'infra.brevo_domain',
          severity: 'critical',
          title: 'yyekah.com is not authenticated on Brevo',
          href: '/?tab=providers',
        });
      }
    }
    if (
      input.brevo.severity === 'warning' ||
      input.brevo.severity === 'high' ||
      input.brevo.severity === 'critical'
    ) {
      if (
        input.brevo.creditsRemaining != null &&
        input.brevo.creditsLimit &&
        input.brevo.creditsLimit > 0 &&
        input.brevo.creditsRemaining / input.brevo.creditsLimit < 0.2
      ) {
        alerts.push({
          type: 'infra.brevo_credits',
          severity: input.brevo.severity,
          title: `Brevo credits remaining ${input.brevo.creditsRemaining}`,
          href: '/?tab=providers',
        });
      }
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
        href: '/?tab=providers',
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
        href: '/?tab=providers',
      });
    }
    if (
      input.aws.alb.severity === 'warning' ||
      input.aws.alb.severity === 'high' ||
      input.aws.alb.severity === 'critical'
    ) {
      alerts.push({
        type: 'infra.alb_errors',
        severity: input.aws.alb.severity,
        title: `ALB ${input.aws.alb.target5xx ?? 0} 5xx · p95 ${input.aws.alb.p95LatencyMs ?? '—'}ms`,
        href: '/?tab=providers',
      });
    }
    for (const cf of input.aws.cloudfront ?? []) {
      if (
        cf.severity === 'warning' ||
        cf.severity === 'high' ||
        cf.severity === 'critical'
      ) {
        alerts.push({
          type: 'infra.cf_errors',
          severity: cf.severity,
          title: `${cf.label} error rate ${cf.errorRatePct ?? '—'}%`,
          href: '/?tab=providers',
        });
      }
    }
    const sent = input.brevo.sentLast24h ?? 0;
    const bounces =
      (input.brevo.bounces24h ?? 0) + (input.brevo.complaints24h ?? 0);
    if (sent >= 10 && bounces / sent >= 0.05) {
      alerts.push({
        type: 'infra.brevo_bounces',
        severity: 'warning',
        title: `Brevo bounce rate ${((bounces / sent) * 100).toFixed(1)}% · 24h`,
        href: '/?tab=providers',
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
