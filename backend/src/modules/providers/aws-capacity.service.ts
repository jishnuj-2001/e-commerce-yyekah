import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  CloudWatchClient,
  GetMetricDataCommand,
} from '@aws-sdk/client-cloudwatch';
import { PrismaService } from '../../common/prisma/prisma.service';
import { ProviderSeverity, maxSeverity } from './provider-severity.util';
import { InfraSettingsService } from './infra-settings.service';
import type { InfraThresholds } from './infra-thresholds';

export type FargateUsageMetrics = {
  cpuPct?: number;
  memoryPct?: number;
  desiredCount: number;
  taskCpu: number;
  taskMemoryMiB: number;
  p95LatencyMs?: number;
  unhealthyHosts?: number;
  configured: boolean;
  recommendation?: string;
  lastPolledAt?: string;
};

@Injectable()
export class AwsCapacityService {
  private readonly logger = new Logger(AwsCapacityService.name);
  private client: CloudWatchClient | null = null;

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly infra: InfraSettingsService,
  ) {}

  private getClient(): CloudWatchClient {
    if (!this.client) {
      const region =
        this.config.get<string>('AWS_REGION') ||
        this.config.get<string>('COGNITO_REGION') ||
        'ap-south-1';
      this.client = new CloudWatchClient({ region });
    }
    return this.client;
  }

  taskSizing(): { taskCpu: number; taskMemoryMiB: number; desiredCount: number } {
    const taskCpu = Number(this.config.get<string>('ECS_TASK_CPU') || 256);
    const taskMemoryMiB = Number(
      this.config.get<string>('ECS_TASK_MEMORY_MB') || 512,
    );
    const desiredCount = Number(this.config.get<string>('ECS_DESIRED_COUNT') || 1);
    return {
      taskCpu: Number.isFinite(taskCpu) ? taskCpu : 256,
      taskMemoryMiB: Number.isFinite(taskMemoryMiB) ? taskMemoryMiB : 512,
      desiredCount: Number.isFinite(desiredCount) ? desiredCount : 1,
    };
  }

  isConfigured(): boolean {
    const cluster = (this.config.get<string>('ECS_CLUSTER') || '').trim();
    const service = (this.config.get<string>('ECS_SERVICE') || '').trim();
    return Boolean(cluster && service);
  }

  computeSeverity(
    metrics: FargateUsageMetrics,
    t: InfraThresholds,
  ): ProviderSeverity {
    let sev: ProviderSeverity = 'info';
    const cpu = metrics.cpuPct ?? 0;
    const mem = metrics.memoryPct ?? 0;
    if (metrics.unhealthyHosts != null && metrics.unhealthyHosts < 1) {
      return 'critical';
    }
    if (mem >= t.ecs.cpuCritical || cpu >= t.ecs.cpuCritical) {
      sev = maxSeverity([sev, 'critical']);
    } else if (mem >= t.ecs.cpuHigh || cpu >= t.ecs.cpuHigh) {
      sev = maxSeverity([sev, 'high']);
    } else if (mem >= t.ecs.cpuWarn || cpu >= t.ecs.cpuWarn) {
      sev = maxSeverity([sev, 'warning']);
    }
    return sev;
  }

  recommendation(metrics: FargateUsageMetrics, severity: ProviderSeverity): string | undefined {
    if (severity === 'info') return undefined;
    if (metrics.unhealthyHosts != null && metrics.unhealthyHosts < 1) {
      return 'API targets unhealthy — check ECS tasks and ALB health.';
    }
    if (metrics.desiredCount === 1 && (metrics.cpuPct ?? 0) >= 70) {
      return 'Single Fargate task may be undersized — consider 512 CPU / 1024 MiB or desiredCount 2.';
    }
    if ((metrics.memoryPct ?? 0) >= 85) {
      return 'Memory pressure — increase task memory or reduce load.';
    }
    if ((metrics.cpuPct ?? 0) >= 85) {
      return 'CPU sustained high — increase task CPU or scale out.';
    }
    return 'Monitor ECS utilization over the next hour.';
  }

  async poll(): Promise<{
    metrics: FargateUsageMetrics;
    severity: ProviderSeverity;
  }> {
    const sizing = this.taskSizing();
    const base: FargateUsageMetrics = {
      ...sizing,
      configured: this.isConfigured(),
    };

    const cluster = (this.config.get<string>('ECS_CLUSTER') || '').trim();
    const service = (this.config.get<string>('ECS_SERVICE') || '').trim();
    const albName = (this.config.get<string>('ECS_ALB_NAME') || '').trim();

    if (!cluster || !service) {
      return { metrics: base, severity: 'info' };
    }

    const end = new Date();
    const start = new Date(end.getTime() - 60 * 60 * 1000);

    try {
      const client = this.getClient();
      const queries = [
        {
          Id: 'cpu',
          MetricStat: {
            Metric: {
              Namespace: 'AWS/ECS',
              MetricName: 'CPUUtilization',
              Dimensions: [
                { Name: 'ClusterName', Value: cluster },
                { Name: 'ServiceName', Value: service },
              ],
            },
            Period: 900,
            Stat: 'Average',
          },
        },
        {
          Id: 'mem',
          MetricStat: {
            Metric: {
              Namespace: 'AWS/ECS',
              MetricName: 'MemoryUtilization',
              Dimensions: [
                { Name: 'ClusterName', Value: cluster },
                { Name: 'ServiceName', Value: service },
              ],
            },
            Period: 900,
            Stat: 'Average',
          },
        },
      ];

      if (albName) {
        queries.push({
          Id: 'latency',
          MetricStat: {
            Metric: {
              Namespace: 'AWS/ApplicationELB',
              MetricName: 'TargetResponseTime',
              Dimensions: [
                { Name: 'LoadBalancer', Value: albName },
              ],
            },
            Period: 900,
            Stat: 'p95',
          },
        });
        queries.push({
          Id: 'unhealthy',
          MetricStat: {
            Metric: {
              Namespace: 'AWS/ApplicationELB',
              MetricName: 'UnHealthyHostCount',
              Dimensions: [
                { Name: 'LoadBalancer', Value: albName },
              ],
            },
            Period: 300,
            Stat: 'Maximum',
          },
        });
      }

      const cmd = new GetMetricDataCommand({
        StartTime: start,
        EndTime: end,
        MetricDataQueries: queries,
      });
      const out = await client.send(cmd);
      const byId = new Map(
        (out.MetricDataResults ?? []).map((r) => [r.Id, r.Values ?? []]),
      );

      const avg = (vals: number[]) =>
        vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : undefined;
      const max = (vals: number[]) =>
        vals.length ? Math.max(...vals) : undefined;

      const cpuPct = avg(byId.get('cpu') ?? []);
      const memoryPct = avg(byId.get('mem') ?? []);
      const latencyVals = byId.get('latency') ?? [];
      const p95LatencyMs =
        latencyVals.length > 0
          ? (max(latencyVals) ?? 0) * 1000
          : undefined;
      const unhealthyHosts = max(byId.get('unhealthy') ?? []);

      const metrics: FargateUsageMetrics = {
        ...base,
        cpuPct: cpuPct != null ? Math.round(cpuPct * 10) / 10 : undefined,
        memoryPct:
          memoryPct != null ? Math.round(memoryPct * 10) / 10 : undefined,
        p95LatencyMs:
          p95LatencyMs != null ? Math.round(p95LatencyMs) : undefined,
        unhealthyHosts,
        lastPolledAt: new Date().toISOString(),
      };
      const severity = this.computeSeverity(metrics, await this.infra.resolved());
      metrics.recommendation = this.recommendation(metrics, severity);
      return { metrics, severity };
    } catch (e) {
      this.logger.warn(`CloudWatch poll failed: ${(e as Error).message}`);
      return {
        metrics: { ...base, lastPolledAt: new Date().toISOString() },
        severity: 'info',
      };
    }
  }

  async persistSnapshot(metrics: FargateUsageMetrics, severity: ProviderSeverity) {
    const env = (this.config.get<string>('NODE_ENV') || 'dev').slice(0, 32);
    await this.prisma.providerUsageSnapshot.create({
      data: {
        provider: 'aws_ecs',
        env,
        metrics: metrics as object,
        severity,
      },
    });
  }
}
