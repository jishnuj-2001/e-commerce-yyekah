import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { DeliverySimStatus } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const CHUNK = 1000;

const SNAPSHOT_DAYS = 14;
const EMAIL_LOG_DAYS = 90;
const WEBHOOK_DAYS = 30;
const ALERT_DAYS = 90;
const SIM_DAYS = 14;
const AUDIT_DAYS = 180;
const OTP_GRACE_MS = HOUR_MS;

@Injectable()
export class RetentionJobsService {
  private readonly logger = new Logger(RetentionJobsService.name);
  private running = false;

  constructor(private readonly prisma: PrismaService) {}

  /** 03:20 UTC daily — after typical shop hours in IST. */
  @Cron('20 3 * * *')
  async sweep() {
    if (this.running) return;
    this.running = true;
    const now = Date.now();
    try {
      const counts = {
        snapshots: await this.pruneByIds(
          () =>
            this.prisma.providerUsageSnapshot.findMany({
              where: { polledAt: { lt: new Date(now - SNAPSHOT_DAYS * DAY_MS) } },
              select: { id: true },
              take: CHUNK,
              orderBy: { polledAt: 'asc' },
            }),
          (ids) =>
            this.prisma.providerUsageSnapshot.deleteMany({
              where: { id: { in: ids } },
            }),
        ),
        emailLogs: await this.pruneByIds(
          () =>
            this.prisma.emailSendLog.findMany({
              where: { createdAt: { lt: new Date(now - EMAIL_LOG_DAYS * DAY_MS) } },
              select: { id: true },
              take: CHUNK,
              orderBy: { createdAt: 'asc' },
            }),
          (ids) =>
            this.prisma.emailSendLog.deleteMany({ where: { id: { in: ids } } }),
        ),
        otp: await this.pruneByIds(
          () =>
            this.prisma.otpChallenge.findMany({
              where: { expiresAt: { lt: new Date(now - OTP_GRACE_MS) } },
              select: { id: true },
              take: CHUNK,
              orderBy: { expiresAt: 'asc' },
            }),
          (ids) =>
            this.prisma.otpChallenge.deleteMany({ where: { id: { in: ids } } }),
        ),
        webhooks: await this.pruneByIds(
          () =>
            this.prisma.processedWebhookEvent.findMany({
              where: { createdAt: { lt: new Date(now - WEBHOOK_DAYS * DAY_MS) } },
              select: { id: true },
              take: CHUNK,
              orderBy: { createdAt: 'asc' },
            }),
          (ids) =>
            this.prisma.processedWebhookEvent.deleteMany({
              where: { id: { in: ids } },
            }),
        ),
        alerts: await this.pruneByIds(
          () =>
            this.prisma.opsAlert.findMany({
              where: { createdAt: { lt: new Date(now - ALERT_DAYS * DAY_MS) } },
              select: { id: true },
              take: CHUNK,
              orderBy: { createdAt: 'asc' },
            }),
          (ids) => this.prisma.opsAlert.deleteMany({ where: { id: { in: ids } } }),
        ),
        sims: await this.pruneByIds(
          () =>
            this.prisma.deliverySimulationRun.findMany({
              where: {
                status: {
                  in: [DeliverySimStatus.COMPLETED, DeliverySimStatus.CANCELLED],
                },
                OR: [
                  { completedAt: { lt: new Date(now - SIM_DAYS * DAY_MS) } },
                  {
                    completedAt: null,
                    startedAt: { lt: new Date(now - SIM_DAYS * DAY_MS) },
                  },
                ],
              },
              select: { id: true },
              take: CHUNK,
              orderBy: { startedAt: 'asc' },
            }),
          (ids) =>
            this.prisma.deliverySimulationRun.deleteMany({
              where: { id: { in: ids } },
            }),
        ),
        audit: await this.pruneByIds(
          () =>
            this.prisma.auditEvent.findMany({
              where: { createdAt: { lt: new Date(now - AUDIT_DAYS * DAY_MS) } },
              select: { id: true },
              take: CHUNK,
              orderBy: { createdAt: 'asc' },
            }),
          (ids) =>
            this.prisma.auditEvent.deleteMany({ where: { id: { in: ids } } }),
        ),
      };
      const total = Object.values(counts).reduce((s, n) => s + n, 0);
      if (total > 0) {
        this.logger.log(`Retention sweep deleted ${JSON.stringify(counts)}`);
      }
    } catch (err) {
      this.logger.warn(
        `Retention sweep failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    } finally {
      this.running = false;
    }
  }

  private async pruneByIds(
    fetchChunk: () => Promise<{ id: string }[]>,
    deleteChunk: (ids: string[]) => Promise<{ count: number }>,
  ): Promise<number> {
    let total = 0;
    for (;;) {
      const rows = await fetchChunk();
      if (!rows.length) break;
      const result = await deleteChunk(rows.map((r) => r.id));
      total += result.count;
      if (rows.length < CHUNK) break;
    }
    return total;
  }
}
