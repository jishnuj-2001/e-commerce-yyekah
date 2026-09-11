import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  CloudWatchClient,
  GetMetricDataCommand,
} from '@aws-sdk/client-cloudwatch';
import {
  ListObjectsV2Command,
  S3Client,
} from '@aws-sdk/client-s3';
import { PrismaService } from '../../common/prisma/prisma.service';
import {
  AwsCapacityService,
  FargateUsageMetrics,
} from './aws-capacity.service';
import { ProviderSeverity, maxSeverity } from './provider-severity.util';
import { InfraSettingsService } from './infra-settings.service';

export type AlbUsageMetrics = {
  p95LatencyMs?: number;
  requestCount?: number;
  target5xx?: number;
  configured: boolean;
};

export type S3UsageMetrics = {
  bucket?: string;
  sizeBytes?: number;
  objectCount?: number;
  requests24h?: number;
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
  cognito: CognitoUsageMetrics & { severity: ProviderSeverity };
  cloudfront: (CloudFrontUsageMetrics & { severity: ProviderSeverity })[];
  severity: ProviderSeverity;
};

@Injectable()
export class AwsUsageService {
  private readonly logger = new Logger(AwsUsageService.name);
  private client: CloudWatchClient | null = null;
  private s3Client: S3Client | null = null;

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly ecs: AwsCapacityService,
    private readonly infra: InfraSettingsService,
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
      if ((metrics.target5xx ?? 0) > t.alb.fiveXxCritical) severity = 'critical';
      else if ((metrics.target5xx ?? 0) > t.alb.fiveXxHigh) severity = 'high';
      else if ((metrics.p95LatencyMs ?? 0) > t.alb.p95WarnMs) severity = 'warning';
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
        objectCount:
          objectCount != null ? Math.round(objectCount) : undefined,
        requests24h: this.sum(byId.get('req') ?? []),
      };
      if (metrics.sizeBytes == null || metrics.objectCount == null) {
        const listed = await this.listBucketUsage(bucket);
        metrics = {
          ...metrics,
          sizeBytes: metrics.sizeBytes ?? listed.sizeBytes,
          objectCount: metrics.objectCount ?? listed.objectCount,
        };
      }
      return { metrics, severity: 'info' };
    } catch (e) {
      this.logger.warn(`S3 poll failed: ${(e as Error).message}`);
      try {
        const listed = await this.listBucketUsage(bucket);
        return {
          metrics: {
            bucket,
            configured: true,
            sizeBytes: listed.sizeBytes,
            objectCount: listed.objectCount,
          },
          severity: 'info',
        };
      } catch (listErr) {
        this.logger.warn(
          `S3 list usage failed: ${(listErr as Error).message}`,
        );
        return { metrics: { bucket, configured: true }, severity: 'info' };
      }
    }
  }

  private async listBucketUsage(bucket: string): Promise<{
    sizeBytes: number;
    objectCount: number;
  }> {
    let token: string | undefined;
    let sizeBytes = 0;
    let objectCount = 0;
    let pages = 0;
    do {
      const res = await this.getS3().send(
        new ListObjectsV2Command({
          Bucket: bucket,
          ContinuationToken: token,
        }),
      );
      for (const obj of res.Contents ?? []) {
        sizeBytes += obj.Size ?? 0;
        if (obj.Key && !obj.Key.endsWith('/')) objectCount += 1;
      }
      token = res.IsTruncated ? res.NextContinuationToken : undefined;
      pages += 1;
    } while (token && pages < 80);
    return { sizeBytes, objectCount };
  }

  async pollCognito(): Promise<{
    metrics: CognitoUsageMetrics;
    severity: ProviderSeverity;
  }> {
    const userPoolId = (
      this.config.get<string>('COGNITO_STAFF_USER_POOL_ID') ||
      this.config.get<string>('COGNITO_USER_POOL_ID') ||
      ''
    ).trim();
    if (!userPoolId) {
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
                    { Name: 'UserPool', Value: userPoolId },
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
                    { Name: 'UserPool', Value: userPoolId },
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
                    { Name: 'UserPool', Value: userPoolId },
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
        userPoolId,
        signInSuccesses: this.sum(byId.get('signin') ?? []),
        signUpSuccesses: this.sum(byId.get('signup') ?? []),
        tokenRefreshSuccesses: this.sum(byId.get('refresh') ?? []),
      };
      return { metrics, severity: 'info' };
    } catch (e) {
      this.logger.warn(`Cognito poll failed: ${(e as Error).message}`);
      return {
        metrics: { configured: true, userPoolId },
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
      this.logger.warn(`CloudFront poll failed (${label}): ${(e as Error).message}`);
      return {
        metrics: { distributionId, label, configured: true },
        severity: 'info',
      };
    }
  }

  async poll(): Promise<AwsUsageBundle> {
    const [ecsR, albR, s3R, cognitoR] = await Promise.all([
      this.ecs.poll(),
      this.pollAlb(),
      this.pollS3(),
      this.pollCognito(),
    ]);

    const apiDist = (this.config.get<string>('API_CLOUDFRONT_DIST_ID') || '').trim();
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
      cognitoR.severity,
      ...cfPolls.map((r) => r.severity),
    ]);

    return {
      ecs: { ...ecsR.metrics, severity: ecsR.severity },
      alb: { ...albR.metrics, severity: albR.severity },
      s3: { ...s3R.metrics, severity: s3R.severity },
      cognito: { ...cognitoR.metrics, severity: cognitoR.severity },
      cloudfront,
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
