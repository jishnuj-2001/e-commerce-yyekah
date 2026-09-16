import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  FulfillmentPackStatus,
  OrderStatus,
  ShipmentStatus,
  Warehouse,
} from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { rollupOrderStatusFromPacks } from '../orders/order-status-rollup.util';
import { DelhiveryApiService } from './delhivery-api.service';
import { DelhiveryProvider } from './delhivery.provider';
import { DeliverySimService } from './delivery-sim.service';
import { ShiprocketSimulator } from './shiprocket.simulator';
import type {
  CreateShipmentInput,
  ShippingProvider,
} from './shipping.provider';
import { TrackingWebhookService } from './tracking-webhook.service';
import { waybillFilename, waybillTitle } from './waybill-label';
import { waybillOrderQrPayload, type LabelPaper } from './brand-print';
import {
  DEFAULT_PACKAGE_TYPE,
  PACKAGE_TYPES,
  isPlasticPackage,
  packDeliveryNo,
  resolvePackageType,
} from './package-types';
import { ProviderRuntimeService } from '../providers/provider-runtime.service';

@Injectable()
export class ShippingService {
  private readonly logger = new Logger(ShippingService.name);
  private readonly delhivery: DelhiveryProvider;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly settings: SettingsService,
    private readonly delhiveryApi: DelhiveryApiService,
    private readonly simulator: ShiprocketSimulator,
    delhivery: DelhiveryProvider,
    private readonly deliverySim: DeliverySimService,
    private readonly tracking: TrackingWebhookService,
    private readonly runtime: ProviderRuntimeService,
  ) {
    this.delhivery = delhivery;
  }

  private get provider(): ShippingProvider {
    return this.runtime.current().shipping.mode === 'simulator'
      ? this.simulator
      : this.delhivery;
  }

  providerName() {
    return this.provider.name;
  }

  simEnabled() {
    return this.deliverySim.simEnabled();
  }

  simPickupEnabled() {
    const v = (
      this.config.get<string>('DELHIVERY_SIM_PICKUP') ?? 'true'
    ).toLowerCase();
    return v === 'true' || v === '1' || v === 'yes';
  }

  resolveDelhiveryPickupName(wh: {
    code: string;
    shiprocketPickupName: string | null;
  }): string {
    // Staging TEST token: one ClientWarehouse — always use env name over DB.
    const envOverride =
      this.config.get<string>('DELHIVERY_PICKUP_NAME')?.trim() || '';
    if (envOverride) return envOverride;

    const configured = wh.shiprocketPickupName?.trim() || '';
    // Must be set and must not be the internal warehouse code alone.
    // On staging, pickup name may equal DELHIVERY_CLIENT (e.g. bba663-JISHNUJ-do-B2C).
    if (!configured || configured === wh.code) {
      throw new BadRequestException(
        `Warehouse ${wh.code}: set Delhivery pickup location name in Console → Warehouses (exact Delhivery facility / ClientWarehouse name), or set DELHIVERY_PICKUP_NAME for TEST.`,
      );
    }
    return configured;
  }

  warehouseToAddress(wh: Warehouse): CreateShipmentInput['warehouseAddress'] {
    return {
      line1: wh.line1,
      line2: wh.line2,
      city: wh.city,
      state: wh.state,
      pincode: wh.pincode,
      phone: wh.phone,
      email: wh.email,
      contactPersonName: wh.contactPersonName,
      registeredName: wh.registeredName,
      returnSameAsPickup: wh.returnSameAsPickup,
      returnLine1: wh.returnLine1,
      returnPincode: wh.returnPincode,
      returnCity: wh.returnCity,
      returnState: wh.returnState,
    };
  }

  async quoteShipping(params: {
    toPin?: string | null;
    afterDiscountPaise: number;
    weightG?: number;
    fromPin?: string | null;
  }) {
    const store = await this.settings.get();
    return this.delhiveryApi.quote({
      ...params,
      flatShippingPaise: store.flatShippingPaise,
      freeShippingMinPaise: store.freeShippingMinPaise,
    });
  }

  async generateWaybill(
    orderIdOrNumber: string,
    parcel?: {
      weightG?: number;
      lengthCm?: number;
      widthCm?: number;
      heightCm?: number;
      packId?: string;
      packageType?: string;
      packageTypeCustom?: string;
      plasticPackaging?: boolean;
    },
  ) {
    await this.runtime.assertEnabled('shipping');
    const storeBits = await this.settings.get();
    if (storeBits.awbPaused) {
      throw new BadRequestException(
        'AWB creation is paused in Settings. Resume shipping before generating waybills.',
      );
    }

    const order = await this.prisma.order.findFirst({
      where: {
        OR: [{ id: orderIdOrNumber }, { orderNumber: orderIdOrNumber }],
      },
      include: {
        fulfillmentWarehouse: true,
        items: true,
        fulfillmentPacks: {
          include: {
            warehouse: true,
            lines: { include: { orderItem: true } },
            shipment: true,
          },
          orderBy: { sequence: 'asc' },
        },
      },
    });
    if (!order) throw new NotFoundException('Order not found');
    if (order.status === OrderStatus.CANCELLED) {
      throw new BadRequestException('Order is cancelled');
    }
    if (order.status === OrderStatus.CANCEL_REQUESTED) {
      throw new BadRequestException(
        'Customer requested cancellation — do not pick, pack, or label. Leave this for Support to confirm.',
      );
    }
    if (
      order.status !== OrderStatus.PACKED &&
      order.status !== OrderStatus.CONFIRMED &&
      order.status !== OrderStatus.PARTIALLY_SHIPPED
    ) {
      throw new BadRequestException(
        'Order must be CONFIRMED, PACKED, or PARTIALLY_SHIPPED before generating a waybill',
      );
    }

    const packs = order.fulfillmentPacks ?? [];
    let pack =
      (parcel?.packId ? packs.find((p) => p.id === parcel.packId) : null) ||
      packs.find((p) => !p.shipment && !p.awbCode) ||
      packs[0] ||
      null;

    // Legacy single-WH orders without packs
    if (!pack) {
      if (!order.fulfillmentWarehouseId || !order.fulfillmentWarehouse) {
        throw new BadRequestException(
          'Assign a fulfillment warehouse before generating a waybill',
        );
      }
      if (order.trackingNumber) {
        const existing = await this.prisma.shipment.findFirst({
          where: { orderId: order.id },
          orderBy: { createdAt: 'desc' },
          include: { scans: { orderBy: { scannedAt: 'asc' } } },
        });
        if (existing) return existing;
      }
    } else if (pack.shipment || pack.awbCode) {
      const existing = await this.prisma.shipment.findFirst({
        where: { fulfillmentPackId: pack.id },
        include: { scans: { orderBy: { scannedAt: 'asc' } } },
      });
      if (existing) return existing;
    }

    const wh = pack?.warehouse || order.fulfillmentWarehouse!;
    const packItems = pack ? pack.lines.map((l) => l.orderItem) : order.items;
    const pickupName =
      this.provider.name === 'delhivery'
        ? this.resolveDelhiveryPickupName(wh)
        : wh.shiprocketPickupName?.trim() ||
          wh.registeredName?.trim() ||
          wh.name;
    const packCount = Math.max(1, packs.length || 1);
    const packIndex = pack?.sequence ?? 1;
    const itemCount = packItems.reduce((n, i) => n + i.quantity, 0) || 1;
    const pkgType = resolvePackageType(
      parcel?.packageType || pack?.packageType || DEFAULT_PACKAGE_TYPE,
    );
    const pkgCustom =
      pkgType.id === 'CUSTOM'
        ? (parcel?.packageTypeCustom || pack?.packageTypeCustom || '').trim() ||
          undefined
        : undefined;
    const weightG =
      parcel?.weightG ?? pack?.packageWeightG ?? Math.max(250, itemCount * 250);
    const lengthCm =
      parcel?.lengthCm ??
      pack?.packageLengthCm ??
      pkgType.lengthCm ??
      undefined;
    const widthCm =
      parcel?.widthCm ?? pack?.packageWidthCm ?? pkgType.widthCm ?? undefined;
    const heightCm =
      parcel?.heightCm ??
      pack?.packageHeightCm ??
      pkgType.heightCm ??
      undefined;
    const productDescription =
      packItems
        .map((i) => i.productName)
        .filter(Boolean)
        .slice(0, 3)
        .join(', ') || 'Clothing';
    const shippingMode = 'Surface' as const;

    const result = await this.provider.createShipment({
      orderId: order.id,
      orderNumber: order.orderNumber,
      warehouseId: wh.id,
      pickupName,
      warehouseAddress: this.warehouseToAddress(wh),
      shipping: {
        name: order.shippingName || 'Customer',
        line1: order.shippingLine1 || '',
        line2: order.shippingLine2,
        city: order.shippingCity || '',
        state: order.shippingState || '',
        pincode: order.shippingPincode || '',
        phone: order.phone,
      },
      totalAmountInr: Math.max(1, Math.round(order.totalPaise / 100)),
      productDescription,
      weightKg: Math.max(0.1, weightG / 1000),
      lengthCm,
      widthCm,
      heightCm,
      packIndex,
      packCount,
      itemCount,
      deliveryNo: pack
        ? packDeliveryNo(wh.code, order.orderNumber, pack.sequence, packCount)
        : packDeliveryNo(wh.code, order.orderNumber, 1, 1),
      shippingMode,
      packageType: pkgType.id,
      packageTypeCustom: pkgCustom,
      plasticPackaging:
        pkgType.id === 'CUSTOM'
          ? Boolean(parcel?.plasticPackaging)
          : isPlasticPackage(pkgType.id),
      qrPayload: waybillOrderQrPayload(order.orderNumber),
      merchant: {
        brand: storeBits.storeName?.trim() || 'YYEKAH',
        fromName:
          storeBits.legalEntityName?.trim() ||
          wh.registeredName?.trim() ||
          'YYEKAH',
        legalName: storeBits.legalEntityName?.trim() || undefined,
        registeredAddress: storeBits.registeredAddress?.trim() || undefined,
        gstin: storeBits.gstin?.trim() || undefined,
        supportEmail: storeBits.supportEmail?.trim() || 'hello@yyekah.com',
      },
    });

    const shipment = await this.prisma.$transaction(async (tx) => {
      const row = await tx.shipment.create({
        data: {
          orderId: order.id,
          warehouseId: wh.id,
          fulfillmentPackId: pack?.id ?? null,
          provider: this.provider.name,
          providerEnv: this.runtime.current().envClass,
          providerMode: this.runtime.current().shipping.mode,
          externalShipmentId: result.externalShipmentId,
          awbCode: result.awbCode,
          courierName: result.courierName,
          labelHtml: result.labelHtml,
          status: result.status,
        },
      });
      if (pack) {
        await tx.fulfillmentPack.update({
          where: { id: pack.id },
          data: {
            status: 'LABELLED',
            awbCode: result.awbCode,
            packageType: pkgType.id,
            packageTypeCustom: pkgCustom ?? null,
            packageWeightG: Math.round(weightG),
            packageLengthCm: lengthCm != null ? Math.round(lengthCm) : null,
            packageWidthCm: widthCm != null ? Math.round(widthCm) : null,
            packageHeightCm: heightCm != null ? Math.round(heightCm) : null,
          },
        });
      }
      const allPacks = await tx.fulfillmentPack.findMany({
        where: { orderId: order.id },
        select: { id: true, status: true, awbCode: true, sequence: true },
      });
      const packsForRollup = allPacks.map((p) =>
        p.id === pack?.id
          ? { status: 'LABELLED' as const }
          : { status: p.status },
      );
      const nextStatus = rollupOrderStatusFromPacks(
        packsForRollup,
        order.status,
      );
      const labelled = allPacks.filter(
        (p) => p.awbCode || p.id === pack?.id,
      ).length;
      const isMulti = allPacks.length > 1;
      const allLabelled = isMulti ? labelled >= allPacks.length : true;

      await tx.order.update({
        where: { id: order.id },
        data: {
          trackingNumber: result.awbCode,
          courier: result.courierName,
          status: nextStatus,
        },
      });
      await tx.orderStatusEvent.create({
        data: {
          orderId: order.id,
          status: nextStatus,
          note: pack
            ? `Waybill ${result.awbCode} · Pack ${String.fromCharCode(64 + pack.sequence)} (${this.provider.name})${
                isMulti && !allLabelled ? ' — more packs pending' : ''
              }`
            : `Waybill ${result.awbCode} (${this.provider.name})`,
        },
      });
      return row;
    });

    if (result.awbCode && !this.deliverySim.simEnabled()) {
      await this.tracking
        .hydrateAwb(result.awbCode, true)
        .catch((e) =>
          this.logger.warn(
            `Track hydrate after waybill ${result.awbCode}: ${(e as Error).message}`,
          ),
        );
    }

    return this.prisma.shipment.findUniqueOrThrow({
      where: { id: shipment.id },
      include: { scans: { orderBy: { scannedAt: 'asc' } } },
    });
  }

  async schedulePickup(orderIdOrNumber: string, opts?: { packId?: string }) {
    await this.runtime.assertEnabled('shipping');
    const order = await this.prisma.order.findFirst({
      where: {
        OR: [{ id: orderIdOrNumber }, { orderNumber: orderIdOrNumber }],
      },
      include: { fulfillmentWarehouse: true },
    });
    if (!order) throw new NotFoundException('Order not found');
    if (
      order.status === OrderStatus.CANCELLED ||
      order.status === OrderStatus.CANCEL_REQUESTED
    ) {
      throw new BadRequestException(
        order.status === OrderStatus.CANCELLED
          ? 'Order is cancelled'
          : 'Customer requested cancellation — do not pick, pack, or label. Leave this for Support to confirm.',
      );
    }

    const shipment = opts?.packId
      ? await this.prisma.shipment.findFirst({
          where: { orderId: order.id, fulfillmentPackId: opts.packId },
          orderBy: { createdAt: 'desc' },
        })
      : await this.prisma.shipment.findFirst({
          where: { orderId: order.id },
          orderBy: { createdAt: 'desc' },
        });

    if (!shipment?.awbCode) {
      throw new BadRequestException(
        'Generate a waybill before scheduling pickup',
      );
    }
    if (shipment.status === ShipmentStatus.SHIPPED) {
      throw new BadRequestException('Shipment already in transit');
    }
    if (shipment.status === ShipmentStatus.CANCELLED) {
      throw new BadRequestException('Shipment is cancelled');
    }

    const wh = order.fulfillmentWarehouse;
    const pickupName =
      this.provider.name === 'delhivery' && wh
        ? this.resolveDelhiveryPickupName(wh)
        : wh?.shiprocketPickupName?.trim() || wh?.code || wh?.name || 'Primary';

    const now = new Date();
    let pickup: { pickupScheduledAt: Date; pickupId?: string };

    if (
      (this.provider.name === 'delhivery' && this.simPickupEnabled()) ||
      this.provider.name === 'simulator'
    ) {
      pickup = {
        pickupScheduledAt: now,
        pickupId: `sim-pickup-${shipment.id.slice(-8)}`,
      };
    } else {
      if (!shipment.externalShipmentId) {
        throw new BadRequestException('Shipment missing external id');
      }
      pickup = await this.provider.schedulePickup({
        externalShipmentId: shipment.externalShipmentId,
        awbCode: shipment.awbCode,
        pickupName,
        expectedPackageCount: 1,
      });
    }

    const updated = await this.prisma.shipment.update({
      where: { id: shipment.id },
      data: {
        status: ShipmentStatus.PICKUP_SCHEDULED,
        pickupScheduledAt: pickup.pickupScheduledAt,
        pickupExternalId: pickup.pickupId ?? null,
      },
      include: { scans: { orderBy: { scannedAt: 'asc' } } },
    });

    let simulation: { started: boolean; runId?: string; reason?: string } = {
      started: false,
    };
    if (this.deliverySim.simEnabled()) {
      const sim = await this.deliverySim.startAfterPickup({
        shipmentId: updated.id,
        awbCode: updated.awbCode!,
      });
      simulation = {
        started: sim.started,
        runId: 'runId' in sim ? sim.runId : undefined,
        reason: 'reason' in sim ? sim.reason : undefined,
      };
    } else if (updated.awbCode) {
      await this.tracking
        .hydrateAwb(updated.awbCode, true)
        .catch((e) =>
          this.logger.warn(
            `Track hydrate after pickup ${updated.awbCode}: ${(e as Error).message}`,
          ),
        );
    }

    return { ...updated, simulation };
  }

  /**
   * Cancel scheduled pickup / shipment before in-transit.
   * Sim: clear local schedule. Live: Delhivery cancel_shipment (/api/p/edit).
   */
  async cancelPickup(orderIdOrNumber: string, opts?: { packId?: string }) {
    await this.runtime.assertEnabled('shipping');
    const order = await this.prisma.order.findFirst({
      where: {
        OR: [{ id: orderIdOrNumber }, { orderNumber: orderIdOrNumber }],
      },
    });
    if (!order) throw new NotFoundException('Order not found');

    const shipment = opts?.packId
      ? await this.prisma.shipment.findFirst({
          where: { orderId: order.id, fulfillmentPackId: opts.packId },
          orderBy: { createdAt: 'desc' },
        })
      : await this.prisma.shipment.findFirst({
          where: { orderId: order.id },
          orderBy: { createdAt: 'desc' },
        });

    if (!shipment) throw new BadRequestException('No shipment found');
    if (shipment.status === ShipmentStatus.SHIPPED) {
      throw new BadRequestException(
        'Cannot cancel pickup — shipment already in transit',
      );
    }
    if (shipment.status === ShipmentStatus.CANCELLED) {
      return shipment;
    }
    if (
      shipment.status !== ShipmentStatus.PICKUP_SCHEDULED &&
      shipment.status !== ShipmentStatus.LABEL_READY &&
      shipment.status !== ShipmentStatus.AWB_ASSIGNED
    ) {
      throw new BadRequestException(
        `Cannot cancel pickup from status ${shipment.status}`,
      );
    }

    const useSim =
      this.provider.name === 'simulator' ||
      (this.provider.name === 'delhivery' && this.simPickupEnabled());

    if (!useSim && shipment.awbCode && this.provider.cancelShipment) {
      await this.provider.cancelShipment({ awbCode: shipment.awbCode });
    }

    await this.deliverySim.abortForShipment(shipment.id);

    return this.prisma.shipment.update({
      where: { id: shipment.id },
      data: {
        status:
          shipment.awbCode && useSim
            ? ShipmentStatus.LABEL_READY
            : ShipmentStatus.CANCELLED,
        pickupScheduledAt: null,
        pickupExternalId: null,
      },
      include: { scans: { orderBy: { scannedAt: 'asc' } } },
    });
  }

  /**
   * Seller-arranged reverse pickup for a return ticket.
   * Sim flags true → fake AWB only (no live Delhivery).
   */
  async createReturnRvp(params: {
    orderId: string;
    ticketId: string;
    ticketNumber: string;
    rvpQcEnabled?: boolean;
  }) {
    await this.runtime.assertEnabled('shipping');
    const order = await this.prisma.order.findUnique({
      where: { id: params.orderId },
      include: { fulfillmentWarehouse: true },
    });
    if (!order) throw new NotFoundException('Order not found');
    const dest =
      (await this.prisma.warehouse.findFirst({
        where: { isPrimary: true, isActive: true },
      })) ?? order.fulfillmentWarehouse;
    if (!dest) {
      throw new BadRequestException('No active warehouse for reverse pickup');
    }

    const useSim =
      this.provider.name === 'simulator' ||
      (this.provider.name === 'delhivery' && this.simPickupEnabled());

    let awb: string;
    let externalId: string;

    if (useSim) {
      awb = `SIM-RVP-${params.ticketNumber.replace(/\W/g, '').slice(-8).toUpperCase()}`;
      externalId = `sim-rvp-${params.ticketId.slice(-8)}`;
    } else {
      if (!this.provider.createReverseShipment) {
        throw new BadRequestException(
          'Provider does not support reverse pickup',
        );
      }
      const pickupName = this.resolveDelhiveryPickupName(dest);
      const result = await this.provider.createReverseShipment({
        orderId: order.id,
        orderNumber: order.orderNumber,
        warehousePickupName: pickupName,
        warehouseAddress: this.warehouseToAddress(dest),
        customer: {
          name: order.shippingName || 'Customer',
          line1: order.shippingLine1 || '',
          line2: order.shippingLine2,
          city: order.shippingCity || '',
          state: order.shippingState || '',
          pincode: order.shippingPincode || '',
          phone: order.phone,
        },
        productDescription: `Return ${order.orderNumber}`,
        totalAmountInr: Math.round(order.totalPaise / 100),
        ...(params.rvpQcEnabled !== false
          ? {
              qc: {
                questions: [
                  {
                    question: 'Is the product unused / with tags?',
                    expected: 'Yes',
                    type: 'multi' as const,
                    values: ['Yes', 'No'],
                    required: true,
                  },
                ],
              },
            }
          : {}),
      });
      awb = result.awbCode;
      externalId = result.externalShipmentId;
    }

    return {
      awbCode: awb,
      externalShipmentId: externalId,
      simulated: useSim,
      mode: 'RVP' as const,
      warehouseId: dest.id,
    };
  }

  /** After the ticket AWB is saved — same webhook path as live Delhivery. */
  async startReturnRvpSim(params: { ticketId: string; awbCode: string }) {
    return this.deliverySim.startAfterRvp(params);
  }

  /** Cancel a reverse pickup before warehouse receipt. Best-effort. */
  async cancelReturnRvp(params: {
    awbCode?: string | null;
    externalShipmentId?: string | null;
    ticketId?: string | null;
  }) {
    await this.runtime.assertEnabled('shipping');
    if (params.ticketId) {
      await this.deliverySim.abortForTicket(params.ticketId);
    }
    const awb = params.awbCode?.trim();
    if (!awb) return { cancelled: false as const };
    if (awb.startsWith('SIM-') || awb.startsWith('SELF-')) {
      return { cancelled: true as const, simulated: true as const };
    }
    const useSim =
      this.provider.name === 'simulator' ||
      (this.provider.name === 'delhivery' && this.simPickupEnabled());
    if (useSim) return { cancelled: true as const, simulated: true as const };
    if (!this.provider.cancelShipment) {
      return { cancelled: false as const };
    }
    await this.provider.cancelShipment({ awbCode: awb });
    return { cancelled: true as const, simulated: false as const };
  }

  async getLatestShipment(orderIdOrNumber: string, packId?: string | null) {
    return this.tracking.getShipmentWithScans(orderIdOrNumber, packId);
  }

  async printableLabel(
    orderIdOrNumber: string,
    packId?: string | null,
    paper: LabelPaper = 'a4',
  ): Promise<
    | { kind: 'pdf'; bytes: Buffer; filename: string; title: string }
    | { kind: 'html'; html: string; filename: string; title: string }
  > {
    const shipment = await this.getLatestShipment(orderIdOrNumber, packId);
    if (!shipment.awbCode && !shipment.labelHtml) {
      throw new BadRequestException('Label not available');
    }

    const looksLikeSimulator = (html: string) =>
      /shiprocket/i.test(html) ||
      /simulator label/i.test(html) ||
      /test waybill/i.test(html) ||
      /SRSIM|SIM-SHP|SIM-RVP/i.test(html);

    const order = await this.prisma.order.findUnique({
      where: { id: shipment.orderId },
      include: { fulfillmentWarehouse: true, items: true },
    });
    const packWhId = packId || shipment.fulfillmentPackId;
    const pack = packWhId
      ? await this.prisma.fulfillmentPack.findUnique({
          where: { id: packWhId },
          include: { warehouse: true, lines: { include: { orderItem: true } } },
        })
      : null;
    const packCount = pack
      ? await this.prisma.fulfillmentPack.count({
          where: { orderId: shipment.orderId },
        })
      : 1;
    const store = await this.settings.get();
    const wh = pack?.warehouse ?? order?.fulfillmentWarehouse ?? null;
    const awb = shipment.awbCode || 'waybill';
    const orderNumber = order?.orderNumber || 'order';
    const filename = waybillFilename(orderNumber, awb, paper);
    const title = waybillTitle(orderNumber, awb, paper);

    const packItems = pack?.lines.length
      ? pack.lines.map((l) => l.orderItem)
      : (order?.items ?? []);
    const itemCount = packItems.reduce((n, i) => n + (i.quantity ?? 0), 0) || 1;
    const pkgType = resolvePackageType(
      pack?.packageType || DEFAULT_PACKAGE_TYPE,
    );
    const productDescription =
      packItems
        .map((i) => i.productName)
        .filter(Boolean)
        .slice(0, 3)
        .join(', ') || 'Clothing';
    const labelInput =
      order && wh
        ? {
            orderId: order.id,
            orderNumber: order.orderNumber,
            warehouseId: wh.id,
            pickupName: '',
            warehouseAddress: this.warehouseToAddress(wh),
            shipping: {
              name: order.shippingName || 'Customer',
              line1: order.shippingLine1 || '',
              line2: order.shippingLine2,
              city: order.shippingCity || '',
              state: order.shippingState || '',
              pincode: order.shippingPincode || '',
              phone: order.phone,
            },
            packIndex: pack?.sequence ?? 1,
            packCount: Math.max(1, packCount),
            itemCount,
            deliveryNo: pack
              ? packDeliveryNo(
                  wh.code,
                  order.orderNumber,
                  pack.sequence,
                  Math.max(1, packCount),
                )
              : packDeliveryNo(wh.code, order.orderNumber, 1, 1),
            shippingMode: 'Surface' as const,
            packageType: pkgType.id,
            packageTypeCustom: pack?.packageTypeCustom ?? undefined,
            plasticPackaging:
              pkgType.id === 'CUSTOM' ? false : isPlasticPackage(pkgType.id),
            qrPayload: waybillOrderQrPayload(order.orderNumber),
            productDescription,
            weightKg:
              pack?.packageWeightG != null
                ? pack.packageWeightG / 1000
                : undefined,
            lengthCm: pack?.packageLengthCm ?? undefined,
            widthCm: pack?.packageWidthCm ?? undefined,
            heightCm: pack?.packageHeightCm ?? undefined,
            merchant: {
              brand: store.storeName?.trim() || 'YYEKAH',
              fromName:
                store.legalEntityName?.trim() ||
                wh.registeredName?.trim() ||
                'YYEKAH',
              legalName: store.legalEntityName?.trim() || undefined,
              registeredAddress: store.registeredAddress?.trim() || undefined,
              gstin: store.gstin?.trim() || undefined,
              supportEmail: store.supportEmail?.trim() || 'hello@yyekah.com',
            },
          }
        : null;

    // Always print our merchant HTML slip — never Delhivery's PDF.
    if (shipment.awbCode && labelInput && wh) {
      const pickupName =
        this.provider.name === 'delhivery'
          ? this.resolveDelhiveryPickupName(wh)
          : wh.shiprocketPickupName?.trim() ||
            wh.registeredName?.trim() ||
            wh.name;
      return {
        kind: 'html' as const,
        html: this.delhivery.localLabelHtml(
          shipment.awbCode,
          { ...labelInput, pickupName },
          pickupName,
          paper,
        ),
        filename,
        title,
      };
    }

    const stored = shipment.labelHtml?.trim() || '';
    if (!stored || looksLikeSimulator(stored)) {
      throw new BadRequestException('Label not available');
    }
    return { kind: 'html' as const, html: stored, filename, title };
  }

  async listBoard() {
    const live =
      this.provider.name === 'delhivery' && !this.deliverySim.simEnabled();
    if (live) {
      const labelled = await this.prisma.fulfillmentPack.findMany({
        where: {
          status: {
            in: [
              FulfillmentPackStatus.LABELLED,
              FulfillmentPackStatus.SHIPPED,
              FulfillmentPackStatus.EXCEPTION,
            ],
          },
          awbCode: { not: null },
        },
        select: { awbCode: true },
        take: 10,
        orderBy: { updatedAt: 'desc' },
      });
      for (const p of labelled) {
        if (p.awbCode) {
          await this.tracking.hydrateAwb(p.awbCode).catch((e) => {
            this.logger.warn(
              `Board hydrate ${p.awbCode}: ${(e as Error).message}`,
            );
          });
        }
      }
    }

    const packs = await this.prisma.fulfillmentPack.findMany({
      where: {
        status: {
          in: [
            FulfillmentPackStatus.LABELLED,
            FulfillmentPackStatus.SHIPPED,
            FulfillmentPackStatus.EXCEPTION,
          ],
        },
        awbCode: { not: null },
      },
      orderBy: { updatedAt: 'desc' },
      take: 80,
      include: {
        warehouse: { select: { code: true, city: true } },
        order: {
          select: {
            id: true,
            orderNumber: true,
            shippingName: true,
            email: true,
            shippingCity: true,
          },
        },
        shipment: {
          include: {
            scans: { orderBy: { scannedAt: 'desc' } },
          },
        },
      },
    });

    return {
      live,
      provider: this.provider.name,
      simAfterPickup: this.deliverySim.simEnabled(),
      items: packs
        .map((p) => {
          const scans = (p.shipment?.scans ?? []).map((sc) => ({
            status: sc.status,
            statusType: sc.statusType,
            location: sc.location,
            instructions: sc.instructions,
            at: sc.scannedAt.toISOString(),
            source: sc.source,
          }));
          const returned =
            p.status === FulfillmentPackStatus.EXCEPTION &&
            (/rto/i.test(p.exceptionNote || '') ||
              scans.some(
                (sc) =>
                  sc.statusType === 'RT' ||
                  /rto/i.test(sc.status || '') ||
                  /rto/i.test(sc.instructions || ''),
              ));
          return {
            packId: p.id,
            packLabel: `Pack ${String.fromCharCode(64 + p.sequence)}`,
            packStatus: p.status,
            lane: returned ? ('returned' as const) : ('transit' as const),
            exceptionNote: p.exceptionNote,
            orderId: p.order.id,
            orderNumber: p.order.orderNumber,
            customerName: p.order.shippingName,
            customerEmail: p.order.email,
            city: p.order.shippingCity,
            warehouseCode: p.warehouse.code,
            awbCode: p.awbCode || p.shipment?.awbCode,
            courierName: p.shipment?.courierName || 'Delhivery',
            shipmentStatus: p.shipment?.status || null,
            latestScan: scans[0] ?? null,
            scans,
          };
        })
        .filter(
          (row) =>
            row.packStatus !== FulfillmentPackStatus.EXCEPTION ||
            row.lane === 'returned',
        ),
    };
  }

  async trackOrder(orderIdOrNumber: string) {
    const shipment = await this.getLatestShipment(orderIdOrNumber);
    if (!shipment.awbCode) {
      throw new BadRequestException('No AWB to track');
    }
    return this.delhiveryApi.trackAwb(shipment.awbCode);
  }

  shippingMeta() {
    const cfg = this.deliverySim.simConfig();
    return {
      provider: this.provider.name,
      simAfterPickup: cfg.enabled,
      simPickup: this.simPickupEnabled(),
      delayScale: cfg.delayScale,
      stages: cfg.stages,
      rvpStages: cfg.rvpStages,
      rtoStages: cfg.rtoStages,
      rvpFailStages: cfg.rvpFailStages,
      packageTypes: PACKAGE_TYPES,
      defaultPackageType: DEFAULT_PACKAGE_TYPE,
      baseUrl:
        this.config.get<string>('DELHIVERY_BASE_URL') ||
        'https://staging-express.delhivery.com',
    };
  }

  providerStatus() {
    const provider = (
      this.config.get<string>('SHIPPING_PROVIDER') || 'simulator'
    ).toLowerCase();
    const token = this.config.get<string>('DELHIVERY_API_TOKEN')?.trim() || '';
    return {
      provider,
      delhiveryTokenConfigured:
        provider === 'delhivery' ? Boolean(token) : false,
      baseUrl:
        this.config.get<string>('DELHIVERY_BASE_URL') ||
        'https://staging-express.delhivery.com',
      pickupOverrideName:
        this.config.get<string>('DELHIVERY_PICKUP_NAME')?.trim() || null,
      originPinOverride:
        (this.config.get<string>('DELHIVERY_ORIGIN_PIN') || '')
          .replace(/\D/g, '')
          .slice(0, 6) || null,
    };
  }

  async testPincode(pincode: string) {
    const normalized = pincode.replace(/\D/g, '').slice(0, 6);
    const lane = await this.delhiveryApi.isLaneServiceable({
      toPin: normalized,
    });
    const origin = await this.delhiveryApi.effectiveFromPin(null);
    return {
      pincode: normalized,
      ...lane,
      originPin: origin,
      provider: this.providerName(),
    };
  }
}
