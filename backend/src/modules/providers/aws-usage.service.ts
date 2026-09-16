import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  CloudWatchClient,
  GetMetricDataCommand,
} from '@aws-sdk/client-cloudwatch';
import { ListObjectsV2Command, S3Client } from '@aws-sdk/client-s3';
import { PrismaService } from '../../common/prisma/prisma.service';
import {
  AwsCapacityService,
  FargateUsageMetrics,
} from './aws-capacity.service';
import { ProviderSeverity, maxSeverity } from './provider-severity.util';
import { InfraSettingsService } from './infra-settings.service';
import { RequestVolumeService } from './request-volume.service';

export type AlbUsageMetrics = {
  p95LatencyMs?: number;
  requestCount?: number;
  target5xx?: number;
  configured: boolean;
};

export type S3PrefixUsage = {
  prefix: string;
  bytes: number;
  objects: number;
};

export type S3UsageMetrics = {
  bucket?: string;
  sizeBytes?: number;
  objectCount?: number;
  requests24h?: number;
  byPrefix?: S3PrefixUsage[];
  configured: boolean;
};

export type CognitoUsageMetrics = {
  signInSuccesses?: number;
  signUpSuccesses?: number;
  tokenRefreshSuccesses?: number;
  userPoolId?: string;
  configured: boolean;
};

export type CloudFrontUsageMetrics = {
  distributionId?: string;
  label: string;
  requests24h?: number;
  bytesDownloaded?: number;
  errorRatePct?: number;
  configured: boolean;
};

export type AwsUsageBundle = {
  ecs: FargateUsageMetrics & { severity: ProviderSeverity };
  alb: AlbUsageMetrics & { severity: ProviderSeverity };
  s3: S3UsageMetrics & { severity: ProviderSeverity };
  /** @deprecated use cognitoStaff */
  cognito: CognitoUsageMetrics & { severity: ProviderSeverity };
  cognitoStaff: CognitoUsageMetrics & { severity: ProviderSeverity };
  cognitoCustomer: CognitoUsageMetrics & { severity: ProviderSeverity };
  cloudfront: (CloudFrontUsageMetrics & { severity: ProviderSeverity })[];
  requestVolume?: {
    last15m: { staff: number; customer: number; public: number };
    last24h: { staff: number; customer: number; public: number };
  };
  severity: ProviderSeverity;
};

const S3_PREFIXES = [
  'products',
  'collections',
  'models',
  'brand',
  'site',
  'reviews',
  'cms',
  'invoices',
] as const;

@Injectable()
export class AwsUsageService {
  private readonly logger = new Logger(AwsUsageService.name);
  private client: CloudWatchClient | null = null;
  private s3Client: S3Client | null = null;
  private s3Inventory: Pick<
    S3UsageMetrics,
    'sizeBytes' | 'objectCount' | 'byPrefix'
  > | null = null;
  private loadedPersistedS3Inventory = false;

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly ecs: AwsCapacityService,
    private readonly infra: InfraSettingsService,
    private readonly volume: RequestVolumeService,
  ) {}

  private region(): string {
    return (
      this.config.get<string>('AWS_REGION') ||
      this.config.get<string>('COGNITO_REGION') ||
      'ap-south-1'
    );
  }

  private getClient(): CloudWatchClient {
    if (!this.client) {
      this.client = new CloudWatchClient({ region: this.region() });
    }
    return this.client;
  }

  private getS3(): S3Client {
    if (!this.s3Client) {
      this.s3Client = new S3Client({ region: this.region() });
    }
    return this.s3Client;
  }

  private avg(vals: number[]): number | undefined {
    return vals.length
      ? vals.reduce((a, b) => a + b, 0) / vals.length
      : undefined;
  }
  private sum(vals: number[]): number | undefined {
    return vals.length ? vals.reduce((a, b) => a + b, 0) : undefined;
  }
  private last(vals: number[]): number | undefined {
    return vals.length ? vals[vals.length - 1] : undefined;
  }
  private max(vals: number[]): number | undefined {
    return vals.length ? Math.max(...vals) : undefined;
  }

  async pollAlb(): Promise<{
    metrics: AlbUsageMetrics;
    severity: ProviderSeverity;
  }> {
    const albName = (this.config.get<string>('ECS_ALB_NAME') || '').trim();
    if (!albName) {
      return {
        metrics: { configured: false },
        severity: 'info',
      };
    }
    const end = new Date();
    const start = new Date(end.getTime() - 60 * 60 * 1000);
    try {
      const out = await this.getClient().send(
        new GetMetricDataCommand({
          StartTime: start,
          EndTime: end,
          MetricDataQueries: [
            {
              Id: 'latency',
              MetricStat: {
                Metric: {
                  Namespace: 'AWS/ApplicationELB',
                  MetricName: 'TargetResponseTime',
                  Dimensions: [{ Name: 'LoadBalancer', Value: albName }],
                },
                Period: 900,
                Stat: 'p95',
              },
            },
            {
              Id: 'req',
              MetricStat: {
                Metric: {
                  Namespace: 'AWS/ApplicationELB',
                  MetricName: 'RequestCount',
                  Dimensions: [{ Name: 'LoadBalancer', Value: albName }],
                },
                Period: 3600,
                Stat: 'Sum',
              },
            },
            {
              Id: 'err5',
              MetricStat: {
                Metric: {
                  Namespace: 'AWS/ApplicationELB',
                  MetricName: 'HTTPCode_Target_5XX_Count',
                  Dimensions: [{ Name: 'LoadBalancer', Value: albName }],
                },
                Period: 3600,
                Stat: 'Sum',
              },
            },
          ],
        }),
      );
      const byId = new Map(
        (out.MetricDataResults ?? []).map((r) => [r.Id, r.Values ?? []]),
      );
      const p95 = this.max(byId.get('latency') ?? []);
      const metrics: AlbUsageMetrics = {
        configured: true,
        p95LatencyMs: p95 != null ? Math.round(p95 * 1000) : undefined,
        requestCount: this.sum(byId.get('req') ?? []),
        target5xx: this.sum(byId.get('err5') ?? []),
      };
      let severity: ProviderSeverity = 'info';
      const t = await this.infra.resolved();
      if ((metrics.target5xx ?? 0) > t.alb.fiveXxCritical)
        severity = 'critical';
      else if ((metrics.target5xx ?? 0) > t.alb.fiveXxHigh) severity = 'high';
      else if ((metrics.p95LatencyMs ?? 0) > t.alb.p95WarnMs)
        severity = 'warning';
      return { metrics, severity };
    } catch (e) {
      this.logger.warn(`ALB poll failed: ${(e as Error).message}`);
      return { metrics: { configured: true }, severity: 'info' };
    }
  }

  async pollS3(): Promise<{
    metrics: S3UsageMetrics;
    severity: ProviderSeverity;
  }> {
    const bucket = (this.config.get<string>('MEDIA_BUCKET') || '').trim();
    if (!bucket) {
      return { metrics: { configured: false }, severity: 'info' };
    }
    const end = new Date();
    const start = new Date(end.getTime() - 3 * 24 * 60 * 60 * 1000);
    const storageTypes = [
      'StandardStorage',
      'IntelligentTieringFAStorage',
      'IntelligentTieringIAStorage',
      'StandardIAStorage',
      'OneZoneIAStorage',
      'GlacierInstantRetrievalStorage',
    ];
    try {
      const out = await this.getClient().send(
        new GetMetricDataCommand({
          StartTime: start,
          EndTime: end,
          MetricDataQueries: [
            ...storageTypes.map((storageType, i) => ({
              Id: `size${i}`,
              MetricStat: {
                Metric: {
                  Namespace: 'AWS/S3',
                  MetricName: 'BucketSizeBytes',
                  Dimensions: [
                    { Name: 'BucketName', Value: bucket },
                    { Name: 'StorageType', Value: storageType },
                  ],
                },
                Period: 86400,
                Stat: 'Average',
              },
            })),
            {
              Id: 'objects',
              MetricStat: {
                Metric: {
                  Namespace: 'AWS/S3',
                  MetricName: 'NumberOfObjects',
                  Dimensions: [
                    { Name: 'BucketName', Value: bucket },
                    { Name: 'StorageType', Value: 'AllStorageTypes' },
                  ],
                },
                Period: 86400,
                Stat: 'Average',
              },
            },
            {
              Id: 'req',
              MetricStat: {
                Metric: {
                  Namespace: 'AWS/S3',
                  MetricName: 'AllRequests',
                  Dimensions: [
                    { Name: 'BucketName', Value: bucket },
                    { Name: 'FilterId', Value: 'EntireBucket' },
                  ],
                },
                Period: 3600,
                Stat: 'Sum',
              },
            },
          ],
        }),
      );
      const byId = new Map(
        (out.MetricDataResults ?? []).map((r) => [r.Id, r.Values ?? []]),
      );
      let sizeBytes = 0;
      let hasSize = false;
      for (let i = 0; i < storageTypes.length; i++) {
        const v = this.last(byId.get(`size${i}`) ?? []);
        if (v != null) {
          sizeBytes += v;
          hasSize = true;
        }
      }
      const objectCount = this.last(byId.get('objects') ?? []);
      let metrics: S3UsageMetrics = {
        bucket,
        configured: true,
        sizeBytes: hasSize ? Math.round(sizeBytes) : undefined,
        objectCount: objectCount != null ? Math.round(objectCount) : undefined,
        requests24h: this.sum(byId.get('req') ?? []),
      };
      const listed = await this.cachedS3Inventory();
      metrics = {
        ...metrics,
        sizeBytes: metrics.sizeBytes ?? listed?.sizeBytes,
        objectCount: metrics.objectCount ?? listed?.objectCount,
        byPrefix: listed?.byPrefix,
      };
      return { metrics, severity: 'info' };
    } catch (e) {
      this.logger.warn(`S3 poll failed: ${(e as Error).message}`);
      const listed = await this.cachedS3Inventory();
      return {
        metrics: { bucket, configured: true, ...(listed ?? {}) },
        severity: 'info',
      };
    }
  }

  /**
   * Full object inventory is intentionally separate from the frequent metrics
   * poll. ListObjects cost grows with bucket size, while CloudWatch storage
   * metrics are daily and sufficient between inventory refreshes.
   */
  async refreshS3Inventory(): Promise<void> {
    const bucket = (this.config.get<string>('MEDIA_BUCKET') || '').trim();
    if (!bucket) return;
    this.s3Inventory = await this.listBucketUsage(bucket);
    this.loadedPersistedS3Inventory = true;
  }

  private async cachedS3Inventory(): Promise<
    Pick<S3UsageMetrics, 'sizeBytes' | 'objectCount' | 'byPrefix'> | undefined
  > {
    if (this.s3Inventory) return this.s3Inventory;
    if (this.loadedPersistedS3Inventory) return undefined;
    this.loadedPersistedS3Inventory = true;
    try {
      const latest = await this.prisma.providerUsageSnapshot.findFirst({
        where: { provider: 'aws_bundle' },
        orderBy: { polledAt: 'desc' },
        select: { metrics: true },
      });
      const root =
        latest?.metrics && typeof latest.metrics === 'object'
          ? (latest.metrics as Record<string, unknown>)
          : undefined;
      const s3 =
        root?.s3 && typeof root.s3 === 'object'
          ? (root.s3 as Record<string, unknown>)
          : undefined;
      if (s3) {
        this.s3Inventory = {
          sizeBytes:
            typeof s3.sizeBytes === 'number' ? s3.sizeBytes : undefined,
          objectCount:
            typeof s3.objectCount === 'number' ? s3.objectCount : undefined,
          byPrefix: Array.isArray(s3.byPrefix)
            ? (s3.byPrefix as S3PrefixUsage[])
            : undefined,
        };
      }
    } catch (e) {
      this.logger.warn(
        `Persisted S3 inventory read failed: ${(e as Error).message}`,
      );
    }
    return this.s3Inventory ?? undefined;
  }

  private async listBucketUsage(bucket: string): Promise<{
    sizeBytes: number;
    objectCount: number;
    byPrefix: S3PrefixUsage[];
  }> {
    let token: string | undefined;
    let sizeBytes = 0;
    let objectCount = 0;
    let pages = 0;
    const prefixMap = new Map<string, { bytes: number; objects: number }>();
    for (const p of S3_PREFIXES) prefixMap.set(p, { bytes: 0, objects: 0 });
    prefixMap.set('other', { bytes: 0, objects: 0 });
    do {
      const res = await this.getS3().send(
        new ListObjectsV2Command({
          Bucket: bucket,
          ContinuationToken: token,
        }),
      );
      for (const obj of res.Contents ?? []) {
        const key = obj.Key || '';
        const size = obj.Size ?? 0;
        sizeBytes += size;
        if (key && !key.endsWith('/')) objectCount += 1;
        const head = key.split('/')[0] || 'other';
        const bucketKey = prefixMap.has(head) ? head : 'other';
        const row = prefixMap.get(bucketKey)!;
        row.bytes += size;
        if (key && !key.endsWith('/')) row.objects += 1;
      }
      token = res.IsTruncated ? res.NextContinuationToken : undefined;
      pages += 1;
    } while (token && pages < 80);
    const byPrefix = [...prefixMap.entries()]
      .filter(([, v]) => v.objects > 0 || v.bytes > 0)
      .map(([prefix, v]) => ({ prefix, bytes: v.bytes, objects: v.objects }))
      .sort((a, b) => b.bytes - a.bytes);
    return { sizeBytes, objectCount, byPrefix };
  }

  async pollCognito(userPoolId?: string): Promise<{
    metrics: CognitoUsageMetrics;
    severity: ProviderSeverity;
  }> {
    const resolved = (userPoolId || '').trim();
    if (!resolved) {
      return { metrics: { configured: false }, severity: 'info' };
    }
    const end = new Date();
    const start = new Date(end.getTime() - 24 * 60 * 60 * 1000);
    try {
      const out = await this.getClient().send(
        new GetMetricDataCommand({
          StartTime: start,
          EndTime: end,
          MetricDataQueries: [
            {
              Id: 'signin',
              MetricStat: {
                Metric: {
                  Namespace: 'AWS/Cognito',
                  MetricName: 'SignInSuccesses',
                  Dimensions: [
                    { Name: 'UserPool', Value: resolved },
                    { Name: 'UserPoolClient', Value: 'ALL' },
                  ],
                },
                Period: 3600,
                Stat: 'Sum',
              },
            },
            {
              Id: 'signup',
              MetricStat: {
                Metric: {
                  Namespace: 'AWS/Cognito',
                  MetricName: 'SignUpSuccesses',
                  Dimensions: [
                    { Name: 'UserPool', Value: resolved },
                    { Name: 'UserPoolClient', Value: 'ALL' },
                  ],
                },
                Period: 3600,
                Stat: 'Sum',
              },
            },
            {
              Id: 'refresh',
              MetricStat: {
                Metric: {
                  Namespace: 'AWS/Cognito',
                  MetricName: 'TokenRefreshSuccesses',
                  Dimensions: [
                    { Name: 'UserPool', Value: resolved },
                    { Name: 'UserPoolClient', Value: 'ALL' },
                  ],
                },
                Period: 3600,
                Stat: 'Sum',
              },
            },
          ],
        }),
      );
      const byId = new Map(
        (out.MetricDataResults ?? []).map((r) => [r.Id, r.Values ?? []]),
      );
      const metrics: CognitoUsageMetrics = {
        configured: true,
        userPoolId: resolved,
        signInSuccesses: this.sum(byId.get('signin') ?? []),
        signUpSuccesses: this.sum(byId.get('signup') ?? []),
        tokenRefreshSuccesses: this.sum(byId.get('refresh') ?? []),
      };
      return { metrics, severity: 'info' };
    } catch (e) {
      this.logger.warn(`Cognito poll failed: ${(e as Error).message}`);
      return {
        metrics: { configured: true, userPoolId: resolved },
        severity: 'info',
      };
    }
  }

  async pollCloudFront(
    distributionId: string,
    label: string,
  ): Promise<{
    metrics: CloudFrontUsageMetrics;
    severity: ProviderSeverity;
  }> {
    if (!distributionId) {
      return {
        metrics: { label, configured: false },
        severity: 'info',
      };
    }
    const end = new Date();
    const start = new Date(end.getTime() - 24 * 60 * 60 * 1000);
    try {
      const out = await this.getClient().send(
        new GetMetricDataCommand({
          StartTime: start,
          EndTime: end,
          MetricDataQueries: [
            {
              Id: 'req',
              MetricStat: {
                Metric: {
                  Namespace: 'AWS/CloudFront',
                  MetricName: 'Requests',
                  Dimensions: [
                    { Name: 'DistributionId', Value: distributionId },
                    { Name: 'Region', Value: 'Global' },
                  ],
                },
                Period: 3600,
                Stat: 'Sum',
              },
            },
            {
              Id: 'bytes',
              MetricStat: {
                Metric: {
                  Namespace: 'AWS/CloudFront',
                  MetricName: 'BytesDownloaded',
                  Dimensions: [
                    { Name: 'DistributionId', Value: distributionId },
                    { Name: 'Region', Value: 'Global' },
                  ],
                },
                Period: 3600,
                Stat: 'Sum',
              },
            },
            {
              Id: 'err',
              MetricStat: {
                Metric: {
                  Namespace: 'AWS/CloudFront',
                  MetricName: 'TotalErrorRate',
                  Dimensions: [
                    { Name: 'DistributionId', Value: distributionId },
                    { Name: 'Region', Value: 'Global' },
                  ],
                },
                Period: 3600,
                Stat: 'Average',
              },
            },
          ],
        }),
      );
      const byId = new Map(
        (out.MetricDataResults ?? []).map((r) => [r.Id, r.Values ?? []]),
      );
      const errAvg = this.avg(byId.get('err') ?? []);
      const metrics: CloudFrontUsageMetrics = {
        distributionId,
        label,
        configured: true,
        requests24h: this.sum(byId.get('req') ?? []),
        bytesDownloaded: this.sum(byId.get('bytes') ?? []),
        errorRatePct:
          errAvg != null ? Math.round(errAvg * 1000) / 10 : undefined,
      };
      let severity: ProviderSeverity = 'info';
      const t = await this.infra.resolved();
      if ((metrics.errorRatePct ?? 0) > t.cloudfront.errorCriticalPct) {
        severity = 'critical';
      } else if ((metrics.errorRatePct ?? 0) > t.cloudfront.errorWarnPct) {
        severity = 'warning';
      }
      return { metrics, severity };
    } catch (e) {
      this.logger.warn(
        `CloudFront poll failed (${label}): ${(e as Error).message}`,
      );
      return {
        metrics: { distributionId, label, configured: true },
        severity: 'info',
      };
    }
  }

  async poll(): Promise<AwsUsageBundle> {
    const staffPool = (
      this.config.get<string>('COGNITO_STAFF_USER_POOL_ID') ||
      this.config.get<string>('COGNITO_USER_POOL_ID') ||
      ''
    ).trim();
    const customerPool = (
      this.config.get<string>('COGNITO_CUSTOMER_USER_POOL_ID') || ''
    ).trim();
    const [ecsR, albR, s3R, staffR, customerR] = await Promise.all([
      this.ecs.poll(),
      this.pollAlb(),
      this.pollS3(),
      this.pollCognito(staffPool),
      this.pollCognito(customerPool),
    ]);

    const apiDist = (
      this.config.get<string>('API_CLOUDFRONT_DIST_ID') || ''
    ).trim();
    const mediaDist = (
      this.config.get<string>('MEDIA_CLOUDFRONT_DIST_ID') || ''
    ).trim();
    const cfPolls = await Promise.all([
      this.pollCloudFront(apiDist, 'API'),
      this.pollCloudFront(mediaDist, 'Media CDN'),
    ]);

    const cloudfront = cfPolls.map((r) => ({
      ...r.metrics,
      severity: r.severity,
    }));

    const severity = maxSeverity([
      ecsR.severity,
      albR.severity,
      s3R.severity,
      staffR.severity,
      customerR.severity,
      ...cfPolls.map((r) => r.severity),
    ]);

    return {
      ecs: { ...ecsR.metrics, severity: ecsR.severity },
      alb: { ...albR.metrics, severity: albR.severity },
      s3: { ...s3R.metrics, severity: s3R.severity },
      cognito: { ...staffR.metrics, severity: staffR.severity },
      cognitoStaff: { ...staffR.metrics, severity: staffR.severity },
      cognitoCustomer: { ...customerR.metrics, severity: customerR.severity },
      cloudfront,
      requestVolume: this.volume.snapshot(),
      severity,
    };
  }

  async persistSnapshots(bundle: AwsUsageBundle) {
    const env = (this.config.get<string>('NODE_ENV') || 'dev').slice(0, 32);
    await this.prisma.providerUsageSnapshot.create({
      data: {
        provider: 'aws_bundle',
        env,
        metrics: bundle as object,
        severity: bundle.severity,
      },
    });
  }
}
