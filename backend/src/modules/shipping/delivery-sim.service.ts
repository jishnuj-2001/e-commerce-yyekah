import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DeliverySimStatus, ShipmentStatus } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import {
  TrackingWebhookService,
  type DelhiveryScanPayload,
} from './tracking-webhook.service';

type SimStep = {
  status: string;
  statusType: string;
  location: string;
  instructions: string;
  delayMs: number;
};

/** Happy-path Delhivery-shaped scans (~5 min total after pickup). */
const SIM_STEPS: SimStep[] = [
  {
    status: 'Not Picked',
    statusType: 'UD',
    location: 'Origin hub',
    instructions: 'Pickup booked — awaiting field executive',
    delayMs: 0,
  },
  {
    status: 'Picked Up',
    statusType: 'UD',
    location: 'Origin hub',
    instructions: 'Collected from pickup location',
    delayMs: 60_000,
  },
  {
    status: 'In Transit',
    statusType: 'UD',
    location: 'Origin hub',
    instructions: 'Departed facility',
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

/**
 * Reverse pickup: customer address → seller warehouse.
 * Same Delhivery scan envelope as live RVP; last DL scan creates inward.
 */
const RVP_STEPS: SimStep[] = [
  {
    status: 'Manifested',
    statusType: 'UD',
    location: 'Customer pickup',
    instructions: 'Reverse pickup manifested',
    delayMs: 0,
  },
  {
    status: 'Picked Up',
    statusType: 'UD',
    location: 'Customer address',
    instructions: 'Parcel collected from consignee',
    delayMs: 60_000,
  },
  {
    status: 'In Transit',
    statusType: 'UD',
    location: 'Origin hub',
    instructions: 'In transit to warehouse',
    delayMs: 150_000,
  },
  {
    status: 'Pending',
    statusType: 'UD',
    location: 'Destination hub',
    instructions: 'Arrived at warehouse hub',
    delayMs: 240_000,
  },
  {
    status: 'Delivered',
    statusType: 'DL',
    location: 'Warehouse',
    instructions: 'Delivered to seller warehouse',
    delayMs: 300_000,
  },
];

/** Forward undeliverable: OFD then RTO. First RT scan hits handleForwardRto. */
const FORWARD_RTO_STEPS: SimStep[] = [
  ...SIM_STEPS.slice(0, 4),
  {
    status: 'Undelivered',
    statusType: 'UD',
    location: 'Local facility',
    instructions: 'NDR: consignee unavailable',
    delayMs: 270_000,
  },
  {
    status: 'RTO In Transit',
    statusType: 'RT',
    location: 'Destination hub',
    instructions: 'Return to origin initiated',
    delayMs: 330_000,
  },
  {
    status: 'RTO Delivered',
    statusType: 'RT',
    location: 'Origin hub',
    instructions: 'Returned to origin',
    delayMs: 390_000,
  },
];

/** Reverse pickup cancelled before warehouse. Sets RvpStatus.FAILED. */
const RVP_FAIL_STEPS: SimStep[] = [
  RVP_STEPS[0],
  {
    status: 'Pickup Failed',
    statusType: 'UD',
    location: 'Customer address',
    instructions: 'Reverse pickup failed / cancelled by courier',
    delayMs: 60_000,
  },
];

function scaledStages(steps: SimStep[], scale: number) {
  return steps.map((s) => ({
    status: s.status,
    location: s.location,
    instructions: s.instructions,
    delayMs: Math.round(s.delayMs * scale),
  }));
}

@Injectable()
export class DeliverySimService implements OnModuleDestroy {
  private readonly logger = new Logger(DeliverySimService.name);
  /** Timers keyed by simulation run id. */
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
    const scale = this.delayScale();
    return {
      enabled: this.simEnabled(),
      provider: (
        this.config.get<string>('SHIPPING_PROVIDER') || 'simulator'
      ).toLowerCase(),
      delayScale: scale,
      stages: scaledStages(SIM_STEPS, scale),
      rvpStages: scaledStages(RVP_STEPS, scale),
      rtoStages: scaledStages(FORWARD_RTO_STEPS, scale),
      rvpFailStages: scaledStages(RVP_FAIL_STEPS, scale),
    };
  }

  onModuleDestroy() {
    for (const list of this.timers.values()) {
      for (const t of list) clearTimeout(t);
    }
    this.timers.clear();
  }

  private stepsFor(kind: string) {
    if (kind === 'RVP') return RVP_STEPS;
    if (kind === 'RVP_FAIL') return RVP_FAIL_STEPS;
    if (kind === 'FORWARD_RTO') return FORWARD_RTO_STEPS;
    return SIM_STEPS;
  }

  async startAfterPickup(params: {
    shipmentId: string;
    awbCode: string;
  }) {
    if (!this.simEnabled()) {
      return { started: false as const, reason: 'sim_disabled' as const };
    }

    await this.abortForShipment(params.shipmentId);

    const run = await this.prisma.deliverySimulationRun.create({
      data: {
        shipmentId: params.shipmentId,
        awbCode: params.awbCode,
        kind: 'FORWARD',
        stepIndex: 0,
        status: DeliverySimStatus.RUNNING,
      },
    });

    this.scheduleRun(run.id, params.awbCode, SIM_STEPS);

    this.logger.log(
      `Delivery sim started for AWB ${params.awbCode} (run ${run.id})`,
    );
    return { started: true as const, runId: run.id };
  }

  /**
   * Simulated reverse pickup uses the same webhook ingest as live Delhivery.
   * Last DL scan marks the ticket RECEIVED and creates Inventory Inward.
   */
  async startAfterRvp(params: { ticketId: string; awbCode: string }) {
    await this.abortForTicket(params.ticketId);

    const run = await this.prisma.deliverySimulationRun.create({
      data: {
        ticketId: params.ticketId,
        awbCode: params.awbCode,
        kind: 'RVP',
        stepIndex: 0,
        status: DeliverySimStatus.RUNNING,
      },
    });

    this.scheduleRun(run.id, params.awbCode, RVP_STEPS);

    this.logger.log(
      `RVP sim started for AWB ${params.awbCode} (run ${run.id})`,
    );
    return { started: true as const, runId: run.id };
  }

  private scheduleRun(runId: string, awbCode: string, steps: SimStep[]) {
    const scale = this.delayScale();
    const timers: NodeJS.Timeout[] = [];
    for (let i = 0; i < steps.length; i++) {
      const step = steps[i];
      const timer = setTimeout(() => {
        void this.applyStep(runId, awbCode, i);
      }, Math.round(step.delayMs * scale));
      timers.push(timer);
    }
    this.timers.set(runId, timers);
  }

  private clearTimers(runId: string) {
    const existing = this.timers.get(runId);
    if (existing) {
      for (const t of existing) clearTimeout(t);
      this.timers.delete(runId);
    }
  }

  private buildPayload(
    awb: string,
    step: SimStep,
  ): DelhiveryScanPayload {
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

  private syntheticScans(
    startedAt: Date,
    stepIndex: number,
    steps: SimStep[],
    scale: number,
  ) {
    return steps.slice(0, stepIndex).map((s) => ({
      status: s.status,
      statusType: s.statusType,
      location: s.location,
      instructions: s.instructions,
      source: 'sim',
      at: new Date(startedAt.getTime() + Math.round(s.delayMs * scale)).toISOString(),
      scannedAt: new Date(
        startedAt.getTime() + Math.round(s.delayMs * scale),
      ).toISOString(),
    }));
  }

  private async applyStep(runId: string, awb: string, stepIndex: number) {
    const run = await this.prisma.deliverySimulationRun.findUnique({
      where: { id: runId },
    });
    if (!run || run.status !== DeliverySimStatus.RUNNING) return;
    if (stepIndex < run.stepIndex) return;

    const steps = this.stepsFor(run.kind);
    const step = steps[stepIndex];
    if (!step) return;

    try {
      await this.tracking.ingestDelhiveryPayload(
        this.buildPayload(awb, step),
        'sim',
      );
      const done = stepIndex >= steps.length - 1;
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
      if (done) this.clearTimers(runId);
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

  async abortForShipment(shipmentId: string) {
    const running = await this.prisma.deliverySimulationRun.findMany({
      where: { shipmentId, status: DeliverySimStatus.RUNNING },
      select: { id: true },
    });
    for (const r of running) this.clearTimers(r.id);
    await this.prisma.deliverySimulationRun.updateMany({
      where: {
        shipmentId,
        status: DeliverySimStatus.RUNNING,
      },
      data: {
        status: DeliverySimStatus.CANCELLED,
        completedAt: new Date(),
      },
    });
  }

  async abortForTicket(ticketId: string) {
    const running = await this.prisma.deliverySimulationRun.findMany({
      where: { ticketId, status: DeliverySimStatus.RUNNING },
      select: { id: true },
    });
    for (const r of running) this.clearTimers(r.id);
    await this.prisma.deliverySimulationRun.updateMany({
      where: {
        ticketId,
        status: DeliverySimStatus.RUNNING,
      },
      data: {
        status: DeliverySimStatus.CANCELLED,
        completedAt: new Date(),
      },
    });
  }

  /** Waybills waiting for Ready for pickup — Delhivery does not scan until FE pickup. */
  async listAwaitingPickup() {
    return this.prisma.shipment.findMany({
      where: {
        awbCode: { not: null },
        pickupScheduledAt: null,
        status: {
          in: [ShipmentStatus.LABEL_READY, ShipmentStatus.AWB_ASSIGNED],
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 40,
      select: {
        id: true,
        orderId: true,
        awbCode: true,
        courierName: true,
        status: true,
        createdAt: true,
        order: { select: { id: true, orderNumber: true } },
        warehouse: { select: { code: true, name: true } },
      },
    });
  }

  private runInclude() {
    return {
      shipment: {
        select: {
          id: true,
          orderId: true,
          awbCode: true,
          scans: { orderBy: { scannedAt: 'asc' as const } },
          pickupScheduledAt: true,
          courierName: true,
          status: true,
          warehouse: { select: { code: true, name: true } },
          order: {
            select: {
              orderNumber: true,
              shippingCity: true,
              shippingPincode: true,
            },
          },
        },
      },
      ticket: {
        select: {
          id: true,
          ticketNumber: true,
          rvpStatus: true,
          returnLabelAwb: true,
          order: { select: { orderNumber: true } },
        },
      },
    };
  }

  async listActive() {
    const rows = await this.prisma.deliverySimulationRun.findMany({
      where: { status: DeliverySimStatus.RUNNING },
      orderBy: { startedAt: 'desc' },
      take: 50,
      include: this.runInclude(),
    });
    return rows.map((r) => this.withMappedScans(r));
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
        ticket: {
          select: {
            id: true,
            ticketNumber: true,
            rvpStatus: true,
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
            warehouse: { select: { code: true, name: true } },
            order: {
              select: {
                orderNumber: true,
                id: true,
                shippingCity: true,
                shippingPincode: true,
              },
            },
          },
        },
        ticket: {
          select: {
            id: true,
            ticketNumber: true,
            rvpStatus: true,
            returnLabelAwb: true,
            order: { select: { orderNumber: true } },
          },
        },
      },
    });
    if (!run) throw new NotFoundException('Simulation not found');
    const steps = this.stepsFor(run.kind);
    return {
      ...this.withMappedScans(run),
      stepLabel: steps[run.stepIndex]?.status ?? 'Done',
      totalSteps: steps.length,
    };
  }

  private withMappedScans<
    T extends {
      kind: string;
      stepIndex: number;
      startedAt: Date;
      shipment?: {
        scans?: Array<{
          scannedAt: Date;
          status: string;
          statusType: string | null;
          location: string | null;
          instructions: string | null;
          source: string;
        }>;
      } | null;
    },
  >(run: T): T & { scans?: ReturnType<DeliverySimService['syntheticScans']> } {
    const steps = this.stepsFor(run.kind);
    if (run.kind === 'RVP' || run.kind === 'RVP_FAIL' || !run.shipment?.scans) {
      return {
        ...run,
        scans: this.syntheticScans(
          run.startedAt,
          run.stepIndex,
          steps,
          this.delayScale(),
        ),
      };
    }
    return {
      ...run,
      shipment: {
        ...run.shipment,
        scans: run.shipment.scans.map((s) => ({
          ...s,
          at: s.scannedAt.toISOString(),
        })),
      },
      scans: run.shipment.scans.map((s) => ({
        status: s.status,
        statusType: s.statusType || 'UD',
        location: s.location || '',
        instructions: s.instructions || '',
        source: s.source,
        at: s.scannedAt.toISOString(),
        scannedAt: s.scannedAt.toISOString(),
      })),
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
    const steps = this.stepsFor(run.kind);
    const idx = run.stepIndex;
    if (idx >= steps.length) {
      return this.prisma.deliverySimulationRun.update({
        where: { id: runId },
        data: {
          status: DeliverySimStatus.COMPLETED,
          completedAt: new Date(),
        },
      });
    }
    await this.applyStep(runId, run.awbCode, idx);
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

    const steps = this.stepsFor(run.kind);
    for (let i = run.stepIndex; i < steps.length; i++) {
      await this.applyStep(runId, run.awbCode, i);
    }
    this.clearTimers(runId);
    return this.prisma.deliverySimulationRun.findUniqueOrThrow({
      where: { id: runId },
    });
  }

  async forceRto(runId: string) {
    const run = await this.prisma.deliverySimulationRun.findUnique({
      where: { id: runId },
    });
    if (!run) throw new NotFoundException('Simulation not found');
    if (run.status !== DeliverySimStatus.RUNNING) return run;
    if (run.kind !== 'FORWARD' && run.kind !== 'FORWARD_RTO') {
      throw new BadRequestException('RTO sim is only for forward runs');
    }

    this.clearTimers(runId);
    if (run.kind === 'FORWARD') {
      const dispatchedIdx = 3;
      let idx = run.stepIndex;
      while (idx <= dispatchedIdx) {
        await this.applyStep(runId, run.awbCode, idx);
        idx += 1;
      }
      await this.prisma.deliverySimulationRun.update({
        where: { id: runId },
        data: { kind: 'FORWARD_RTO' },
      });
    }

    const fresh = await this.prisma.deliverySimulationRun.findUniqueOrThrow({
      where: { id: runId },
    });
    for (let i = fresh.stepIndex; i < FORWARD_RTO_STEPS.length; i++) {
      await this.applyStep(runId, run.awbCode, i);
    }
    this.clearTimers(runId);
    return this.prisma.deliverySimulationRun.findUniqueOrThrow({
      where: { id: runId },
    });
  }

  async forceRvpFail(runId: string) {
    const run = await this.prisma.deliverySimulationRun.findUnique({
      where: { id: runId },
    });
    if (!run) throw new NotFoundException('Simulation not found');
    if (run.status !== DeliverySimStatus.RUNNING) return run;
    if (run.kind !== 'RVP' && run.kind !== 'RVP_FAIL') {
      throw new BadRequestException('Pickup-failed sim is only for reverse runs');
    }

    this.clearTimers(runId);
    await this.prisma.deliverySimulationRun.update({
      where: { id: runId },
      data: { kind: 'RVP_FAIL' },
    });
    const fail = RVP_FAIL_STEPS[RVP_FAIL_STEPS.length - 1];
    await this.tracking.ingestDelhiveryPayload(
      this.buildPayload(run.awbCode, fail),
      'sim',
    );
    return this.prisma.deliverySimulationRun.update({
      where: { id: runId },
      data: {
        status: DeliverySimStatus.COMPLETED,
        completedAt: new Date(),
        stepIndex: RVP_FAIL_STEPS.length,
      },
    });
  }
}
