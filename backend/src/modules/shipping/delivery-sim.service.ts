import {
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DeliverySimStatus } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import {
  TrackingWebhookService,
  type DelhiveryScanPayload,
} from './tracking-webhook.service';

/** Happy-path Delhivery-shaped scans (~5 min total after pickup). */
const SIM_STEPS: Array<{
  status: string;
  statusType: string;
  location: string;
  instructions: string;
  delayMs: number;
}> = [
  {
    status: 'Manifested',
    statusType: 'UD',
    location: 'Origin hub',
    instructions: 'Shipment manifested',
    delayMs: 0,
  },
  {
    status: 'In Transit',
    statusType: 'UD',
    location: 'Origin hub',
    instructions: 'Departed facility',
    delayMs: 60_000,
  },
  {
    status: 'Pending',
    statusType: 'UD',
    location: 'Destination hub',
    instructions: 'Arrived at destination hub',
    delayMs: 150_000,
  },
  {
    status: 'Dispatched',
    statusType: 'UD',
    location: 'Local facility',
    instructions: 'Out for delivery',
    delayMs: 240_000,
  },
  {
    status: 'Delivered',
    statusType: 'DL',
    location: 'Consignee',
    instructions: 'Delivered to consignee',
    delayMs: 300_000,
  },
];

@Injectable()
export class DeliverySimService implements OnModuleDestroy {
  private readonly logger = new Logger(DeliverySimService.name);
  private readonly timers = new Map<string, NodeJS.Timeout[]>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly tracking: TrackingWebhookService,
  ) {}

  simEnabled() {
    const provider = (
      this.config.get<string>('SHIPPING_PROVIDER') || 'simulator'
    ).toLowerCase();
    if (provider === 'simulator') return true;
    const v = (
      this.config.get<string>('DELHIVERY_SIM_AFTER_PICKUP') || 'false'
    ).toLowerCase();
    return v === 'true' || v === '1' || v === 'yes';
  }

  /** Delay multiplier for sim steps (1 = ~5 min happy path). */
  delayScale() {
    const raw = Number(this.config.get<string>('DELHIVERY_SIM_DELAY_SCALE') || '1');
    if (!Number.isFinite(raw) || raw <= 0) return 1;
    return Math.min(10, Math.max(0.05, raw));
  }

  simConfig() {
    return {
      enabled: this.simEnabled(),
      provider: (
        this.config.get<string>('SHIPPING_PROVIDER') || 'simulator'
      ).toLowerCase(),
      delayScale: this.delayScale(),
      stages: SIM_STEPS.map((s) => ({
        status: s.status,
        location: s.location,
        instructions: s.instructions,
        delayMs: Math.round(s.delayMs * this.delayScale()),
      })),
    };
  }

  onModuleDestroy() {
    for (const list of this.timers.values()) {
      for (const t of list) clearTimeout(t);
    }
    this.timers.clear();
  }

  async startAfterPickup(params: {
    shipmentId: string;
    awbCode: string;
  }) {
    if (!this.simEnabled()) {
      return { started: false as const, reason: 'sim_disabled' as const };
    }

    await this.prisma.deliverySimulationRun.updateMany({
      where: {
        shipmentId: params.shipmentId,
        status: DeliverySimStatus.RUNNING,
      },
      data: {
        status: DeliverySimStatus.CANCELLED,
        completedAt: new Date(),
      },
    });
    this.clearTimers(params.shipmentId);

    const run = await this.prisma.deliverySimulationRun.create({
      data: {
        shipmentId: params.shipmentId,
        awbCode: params.awbCode,
        stepIndex: 0,
        status: DeliverySimStatus.RUNNING,
      },
    });

    const scale = this.delayScale();
    const timers: NodeJS.Timeout[] = [];
    for (let i = 0; i < SIM_STEPS.length; i++) {
      const step = SIM_STEPS[i];
      const timer = setTimeout(() => {
        void this.applyStep(run.id, params.shipmentId, params.awbCode, i);
      }, Math.round(step.delayMs * scale));
      timers.push(timer);
    }
    this.timers.set(params.shipmentId, timers);

    this.logger.log(
      `Delivery sim started for AWB ${params.awbCode} (run ${run.id})`,
    );
    return { started: true as const, runId: run.id };
  }

  private clearTimers(shipmentId: string) {
    const existing = this.timers.get(shipmentId);
    if (existing) {
      for (const t of existing) clearTimeout(t);
      this.timers.delete(shipmentId);
    }
  }

  private buildPayload(
    awb: string,
    stepIndex: number,
  ): DelhiveryScanPayload {
    const step = SIM_STEPS[stepIndex];
    return {
      Shipment: {
        AWB: awb,
        Status: {
          Status: step.status,
          StatusDateTime: new Date().toISOString(),
          StatusType: step.statusType,
          StatusLocation: step.location,
          Instructions: step.instructions,
        },
      },
    };
  }

  private async applyStep(
    runId: string,
    shipmentId: string,
    awb: string,
    stepIndex: number,
  ) {
    const run = await this.prisma.deliverySimulationRun.findUnique({
      where: { id: runId },
    });
    if (!run || run.status !== DeliverySimStatus.RUNNING) return;
    if (stepIndex < run.stepIndex) return;

    try {
      await this.tracking.ingestDelhiveryPayload(
        this.buildPayload(awb, stepIndex),
        'sim',
      );
      const done = stepIndex >= SIM_STEPS.length - 1;
      await this.prisma.deliverySimulationRun.update({
        where: { id: runId },
        data: {
          stepIndex: stepIndex + 1,
          ...(done
            ? {
                status: DeliverySimStatus.COMPLETED,
                completedAt: new Date(),
              }
            : {}),
        },
      });
      if (done) this.clearTimers(shipmentId);
    } catch (e) {
      await this.prisma.deliverySimulationRun.update({
        where: { id: runId },
        data: { lastError: (e as Error).message },
      });
      this.logger.error(
        `Sim step ${stepIndex} failed for ${awb}: ${(e as Error).message}`,
      );
    }
  }

  async listActive() {
    return this.prisma.deliverySimulationRun.findMany({
      where: { status: DeliverySimStatus.RUNNING },
      orderBy: { startedAt: 'desc' },
      take: 50,
      include: {
        shipment: {
          select: {
            id: true,
            orderId: true,
            awbCode: true,
            scans: { orderBy: { scannedAt: 'asc' } },
            order: { select: { orderNumber: true } },
          },
        },
      },
    }).then((rows) => rows.map((r) => this.withMappedScans(r)));
  }

  async listCompleted() {
    return this.prisma.deliverySimulationRun.findMany({
      where: { status: DeliverySimStatus.COMPLETED },
      orderBy: { completedAt: 'desc' },
      take: 20,
      include: {
        shipment: {
          select: {
            id: true,
            orderId: true,
            awbCode: true,
            order: { select: { orderNumber: true } },
          },
        },
      },
    });
  }

  async getRun(runId: string) {
    const run = await this.prisma.deliverySimulationRun.findUnique({
      where: { id: runId },
      include: {
        shipment: {
          include: {
            scans: { orderBy: { scannedAt: 'asc' } },
            order: { select: { orderNumber: true, id: true } },
          },
        },
      },
    });
    if (!run) throw new NotFoundException('Simulation not found');
    return {
      ...this.withMappedScans(run),
      stepLabel: SIM_STEPS[run.stepIndex]?.status ?? 'Done',
      totalSteps: SIM_STEPS.length,
    };
  }

  private withMappedScans<
    T extends { shipment?: { scans?: Array<{ scannedAt: Date; status: string; statusType: string | null; location: string | null; instructions: string | null; source: string }> } | null },
  >(run: T): T {
    const scans = run.shipment?.scans;
    if (!scans || !run.shipment) return run;
    return {
      ...run,
      shipment: {
        ...run.shipment,
        scans: scans.map((s) => ({
          ...s,
          at: s.scannedAt.toISOString(),
        })),
      },
    };
  }

  async forceNext(runId: string) {
    const run = await this.prisma.deliverySimulationRun.findUnique({
      where: { id: runId },
    });
    if (!run) throw new NotFoundException('Simulation not found');
    if (run.status !== DeliverySimStatus.RUNNING) {
      return run;
    }
    const idx = run.stepIndex;
    if (idx >= SIM_STEPS.length) {
      return this.prisma.deliverySimulationRun.update({
        where: { id: runId },
        data: {
          status: DeliverySimStatus.COMPLETED,
          completedAt: new Date(),
        },
      });
    }
    await this.applyStep(runId, run.shipmentId, run.awbCode, idx);
    return this.prisma.deliverySimulationRun.findUniqueOrThrow({
      where: { id: runId },
    });
  }

  async forceComplete(runId: string) {
    const run = await this.prisma.deliverySimulationRun.findUnique({
      where: { id: runId },
    });
    if (!run) throw new NotFoundException('Simulation not found');
    if (run.status !== DeliverySimStatus.RUNNING) return run;

    for (let i = run.stepIndex; i < SIM_STEPS.length; i++) {
      await this.applyStep(runId, run.shipmentId, run.awbCode, i);
    }
    this.clearTimers(run.shipmentId);
    return this.prisma.deliverySimulationRun.findUniqueOrThrow({
      where: { id: runId },
    });
  }
}
