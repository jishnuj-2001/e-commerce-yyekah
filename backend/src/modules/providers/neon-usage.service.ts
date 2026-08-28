import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../common/prisma/prisma.service';
import {
  ProviderSeverity,
  severityFromRatio,
  maxSeverity,
} from './provider-severity.util';

export type NeonUsageMetrics = {
  computeCuHours: number;
  computeLimit: number;
  storageGb: number;
  storageLimit: number;
  transferGb: number;
  transferLimit: number;
  cycleStart?: string;
  dbLatencyMs?: number;
  configured: boolean;
  lastPolledAt?: string;
};

@Injectable()
export class NeonUsageService {
  private readonly logger = new Logger(NeonUsageService.name);

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  getLimits(): {
    computeLimit: number;
    storageLimit: number;
    transferLimit: number;
  } {
    const computeLimit = Number(this.config.get<string>('NEON_COMPUTE_LIMIT_CU_H') || 100);
    const storageLimit = Number(this.config.get<string>('NEON_STORAGE_LIMIT_GB') || 0.5);
    const transferLimit = Number(this.config.get<string>('NEON_TRANSFER_LIMIT_GB') || 5);
    return {
      computeLimit: Number.isFinite(computeLimit) ? computeLimit : 100,
      storageLimit: Number.isFinite(storageLimit) ? storageLimit : 0.5,
      transferLimit: Number.isFinite(transferLimit) ? transferLimit : 5,
    };
  }

  resolveCredentials(): { apiKey?: string; projectId?: string } {
    const apiKey = (this.config.get<string>('NEON_API_KEY') || '').trim();
    const projectId = (this.config.get<string>('NEON_PROJECT_ID') || '').trim();
    if (!apiKey || apiKey === 'replace-me') return { projectId };
    return { apiKey, projectId: projectId || undefined };
  }

  async measureDbLatency(): Promise<number | undefined> {
    try {
      const start = Date.now();
      await this.prisma.$queryRaw`SELECT 1`;
      return Date.now() - start;
    } catch {
      return undefined;
    }
  }

  computeSeverity(metrics: NeonUsageMetrics): ProviderSeverity {
    const computeSev = severityFromRatio(
      metrics.computeCuHours,
      metrics.computeLimit,
    );
    const storageSev = severityFromRatio(
      metrics.storageGb,
      metrics.storageLimit,
    );
    const transferSev = severityFromRatio(
      metrics.transferGb,
      metrics.transferLimit,
    );
    let sev = maxSeverity([computeSev, storageSev, transferSev]);
    if (metrics.dbLatencyMs != null && metrics.dbLatencyMs > 2000) {
      sev = maxSeverity([sev, 'high']);
    } else if (metrics.dbLatencyMs != null && metrics.dbLatencyMs > 500) {
      sev = maxSeverity([sev, 'warning']);
    }
    return sev;
  }

  async poll(): Promise<{
    metrics: NeonUsageMetrics;
    severity: ProviderSeverity;
  }> {
    const { computeLimit, storageLimit, transferLimit } = this.getLimits();
    const { apiKey, projectId } = this.resolveCredentials();
    const dbLatencyMs = await this.measureDbLatency();

    const base: NeonUsageMetrics = {
      computeCuHours: 0,
      computeLimit,
      storageGb: 0,
      storageLimit,
      transferGb: 0,
      transferLimit,
      dbLatencyMs,
      configured: Boolean(apiKey && projectId),
    };

    if (!apiKey || !projectId) {
      return { metrics: base, severity: 'info' };
    }

    try {
      const res = await fetch(
        `https://console.neon.tech/api/v2/projects/${projectId}`,
        {
          headers: {
            Authorization: `Bearer ${apiKey}`,
            Accept: 'application/json',
          },
        },
      );
      if (!res.ok) {
        this.logger.warn(`Neon project poll ${res.status}`);
        return {
          metrics: { ...base, lastPolledAt: new Date().toISOString() },
          severity: 'warning',
        };
      }
      const body = (await res.json()) as {
        project?: {
          compute_time_seconds?: number;
          data_storage_bytes_hour?: number;
          data_transfer_bytes?: number;
          consumption_period_start?: string;
        };
      };
      const p = body.project;
      const computeCuHours = (p?.compute_time_seconds ?? 0) / 3600;
      const storageGb =
        (p?.data_storage_bytes_hour ?? 0) / (744 * 1_000_000_000);
      const transferGb = (p?.data_transfer_bytes ?? 0) / 1_000_000_000;

      const metrics: NeonUsageMetrics = {
        ...base,
        computeCuHours: Math.round(computeCuHours * 100) / 100,
        storageGb: Math.round(storageGb * 1000) / 1000,
        transferGb: Math.round(transferGb * 1000) / 1000,
        cycleStart: p?.consumption_period_start,
        lastPolledAt: new Date().toISOString(),
      };
      return { metrics, severity: this.computeSeverity(metrics) };
    } catch (e) {
      this.logger.warn(`Neon poll failed: ${(e as Error).message}`);
      return {
        metrics: { ...base, lastPolledAt: new Date().toISOString() },
        severity: 'warning',
      };
    }
  }

  async persistSnapshot(metrics: NeonUsageMetrics, severity: ProviderSeverity) {
    const env = (this.config.get<string>('NODE_ENV') || 'dev').slice(0, 32);
    await this.prisma.providerUsageSnapshot.create({
      data: {
        provider: 'neon',
        env,
        metrics: metrics as object,
        severity,
      },
    });
  }
}
