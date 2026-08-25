import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OrderStatus, ShipmentStatus } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { ShiprocketSimulator } from './shiprocket.simulator';
import type { ShippingProvider } from './shipping.provider';

@Injectable()
export class ShippingService {
  private readonly provider: ShippingProvider;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    simulator: ShiprocketSimulator,
  ) {
    const mode = (
      this.config.get<string>('SHIPPING_PROVIDER') || 'simulator'
    ).toLowerCase();
    // Live Shiprocket adapter lands later; simulator is the default.
    this.provider = mode === 'shiprocket' ? simulator : simulator;
  }

  async generateWaybill(orderIdOrNumber: string) {
    const order = await this.prisma.order.findFirst({
      where: {
        OR: [{ id: orderIdOrNumber }, { orderNumber: orderIdOrNumber }],
      },
      include: {
        fulfillmentWarehouse: true,
        items: true,
      },
    });
    if (!order) throw new NotFoundException('Order not found');
    if (
      order.status !== OrderStatus.PACKED &&
      order.status !== OrderStatus.CONFIRMED
    ) {
      throw new BadRequestException(
        'Order must be CONFIRMED or PACKED before generating a waybill',
      );
    }
    if (!order.fulfillmentWarehouseId || !order.fulfillmentWarehouse) {
      throw new BadRequestException(
        'Assign a fulfillment warehouse before generating a waybill',
      );
    }
    if (order.trackingNumber) {
      const existing = await this.prisma.shipment.findFirst({
        where: { orderId: order.id },
        orderBy: { createdAt: 'desc' },
      });
      if (existing) return existing;
    }

    const wh = order.fulfillmentWarehouse;
    const result = await this.provider.createShipment({
      orderId: order.id,
      orderNumber: order.orderNumber,
      warehouseId: wh.id,
      pickupName:
        wh.shiprocketPickupName || wh.code || wh.name,
      warehouseAddress: {
        line1: wh.line1,
        line2: wh.line2,
        city: wh.city,
        state: wh.state,
        pincode: wh.pincode,
        phone: wh.phone,
      },
      shipping: {
        name: order.shippingName || 'Customer',
        line1: order.shippingLine1 || '',
        line2: order.shippingLine2,
        city: order.shippingCity || '',
        state: order.shippingState || '',
        pincode: order.shippingPincode || '',
        phone: order.phone,
      },
    });

    const shipment = await this.prisma.$transaction(async (tx) => {
      const row = await tx.shipment.create({
        data: {
          orderId: order.id,
          warehouseId: wh.id,
          provider: this.provider.name,
          externalShipmentId: result.externalShipmentId,
          awbCode: result.awbCode,
          courierName: result.courierName,
          labelHtml: result.labelHtml,
          status: result.status,
        },
      });
      await tx.order.update({
        where: { id: order.id },
        data: {
          trackingNumber: result.awbCode,
          courier: result.courierName,
          ...(order.status === OrderStatus.CONFIRMED
            ? { status: OrderStatus.PACKED }
            : {}),
        },
      });
      if (order.status === OrderStatus.CONFIRMED) {
        await tx.orderStatusEvent.create({
          data: {
            orderId: order.id,
            status: OrderStatus.PACKED,
            note: 'Packed for waybill',
          },
        });
      }
      await tx.orderStatusEvent.create({
        data: {
          orderId: order.id,
          status: order.status === OrderStatus.CONFIRMED
            ? OrderStatus.PACKED
            : order.status,
          note: `Waybill ${result.awbCode} (${this.provider.name})`,
        },
      });
      return row;
    });

    return shipment;
  }

  async schedulePickup(orderIdOrNumber: string) {
    const order = await this.prisma.order.findFirst({
      where: {
        OR: [{ id: orderIdOrNumber }, { orderNumber: orderIdOrNumber }],
      },
      include: { fulfillmentWarehouse: true },
    });
    if (!order) throw new NotFoundException('Order not found');
    if (!order.trackingNumber) {
      throw new BadRequestException('Generate a waybill before scheduling pickup');
    }
    const shipment = await this.prisma.shipment.findFirst({
      where: { orderId: order.id },
      orderBy: { createdAt: 'desc' },
    });
    if (!shipment?.externalShipmentId || !shipment.awbCode) {
      throw new BadRequestException('No shipment found for this order');
    }
    const wh = order.fulfillmentWarehouse;
    const pickup = await this.provider.schedulePickup({
      externalShipmentId: shipment.externalShipmentId,
      awbCode: shipment.awbCode,
      pickupName:
        wh?.shiprocketPickupName || wh?.code || wh?.name || 'Primary',
    });
    return this.prisma.shipment.update({
      where: { id: shipment.id },
      data: {
        status: ShipmentStatus.PICKUP_SCHEDULED,
        pickupScheduledAt: pickup.pickupScheduledAt,
      },
    });
  }

  async getLatestShipment(orderIdOrNumber: string) {
    const order = await this.prisma.order.findFirst({
      where: {
        OR: [{ id: orderIdOrNumber }, { orderNumber: orderIdOrNumber }],
      },
    });
    if (!order) throw new NotFoundException('Order not found');
    const shipment = await this.prisma.shipment.findFirst({
      where: { orderId: order.id },
      orderBy: { createdAt: 'desc' },
    });
    if (!shipment) throw new NotFoundException('Shipment not found');
    return shipment;
  }

  async labelHtml(orderIdOrNumber: string) {
    const shipment = await this.getLatestShipment(orderIdOrNumber);
    if (!shipment.labelHtml) {
      throw new BadRequestException('Label not available');
    }
    return shipment.labelHtml;
  }
}
