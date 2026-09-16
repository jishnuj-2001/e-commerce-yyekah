import { Injectable } from '@nestjs/common';
import { ShipmentStatus } from '@prisma/client';
import type {
  CreateShipmentInput,
  ProviderShipmentResult,
  ShippingProvider,
} from './shipping.provider';
import { formatFacilityAddress } from './brand-print';
import {
  formatWeightLabel,
  packageTypeLabel,
} from './package-types';
import {
  buildDelhiveryStyleLabelHtml,
  shipmentLabelExtras,
} from './waybill-label';

@Injectable()
export class ShiprocketSimulator implements ShippingProvider {
  readonly name = 'simulator';

  async createShipment(
    input: CreateShipmentInput,
  ): Promise<ProviderShipmentResult> {
    const stamp = Date.now().toString(36).toUpperCase();
    const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
    const awbCode = `SRSIM${stamp}${rand}`;
    const externalShipmentId = `SIM-SHP-${input.orderNumber}-${rand}`;
    const courierName = 'Delhivery';
    const labelHtml = this.buildLabelHtml({
      ...input,
      awbCode,
      courierName,
    });
    return {
      externalShipmentId,
      awbCode,
      courierName,
      labelHtml,
      status: ShipmentStatus.LABEL_READY,
    };
  }

  async schedulePickup(params: {
    externalShipmentId: string;
    awbCode: string;
    pickupName: string;
    expectedPackageCount?: number;
  }): Promise<{ pickupScheduledAt: Date; pickupId?: string }> {
    void params;
    return { pickupScheduledAt: new Date() };
  }

  async cancelShipment(params: { awbCode: string }) {
    void params;
    return { cancelled: true };
  }

  async createReverseShipment(
    input: import('./shipping.provider').CreateReverseShipmentInput,
  ): Promise<ProviderShipmentResult> {
    const stamp = Date.now().toString(36).toUpperCase();
    const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
    const awbCode = `SIMRVP${stamp}${rand}`;
    const ship = input.customer;
    const wh = input.warehouseAddress;
    const html = buildDelhiveryStyleLabelHtml({
      awb: awbCode,
      orderNumber: input.orderNumber,
      payType: 'Pre-paid',
      consignee: input.warehousePickupName,
      addrLine: [wh.line1, wh.line2].filter(Boolean).join(', '),
      cityLine: [wh.city, wh.state, wh.pincode].filter(Boolean).join(', '),
      phone: wh.phone || '',
      pickupName: ship.name,
      returnAddr: [ship.line1, ship.city, ship.pincode]
        .filter(Boolean)
        .join(', '),
      products: input.productDescription || 'Return',
      brand: 'YYEKAH',
    });
    return {
      externalShipmentId: `SIM-RVP-${input.orderNumber}-${rand}`,
      awbCode,
      courierName: 'Delhivery',
      labelHtml: html,
      status: ShipmentStatus.LABEL_READY,
    };
  }

  private buildLabelHtml(
    input: CreateShipmentInput & { awbCode: string; courierName: string },
  ): string {
    const wh = input.warehouseAddress;
    const ship = input.shipping;
    const mode = input.shippingMode === 'Express' ? 'Express' : 'Surface';
    const pickupName = input.pickupName;
    const returnAddr = formatFacilityAddress({
      shiprocketPickupName: pickupName,
      line1: wh.line1,
      line2: wh.line2,
      city: wh.city,
      state: wh.state,
      pincode: wh.pincode,
      country: 'India',
      phone: wh.phone,
      email: wh.email,
      contactPersonName: wh.contactPersonName,
      registeredName: wh.registeredName,
      returnSameAsPickup: wh.returnSameAsPickup ?? true,
      returnLine1: wh.returnLine1,
      returnPincode: wh.returnPincode,
      returnCity: wh.returnCity,
      returnState: wh.returnState,
    });
    return buildDelhiveryStyleLabelHtml({
      awb: input.awbCode,
      orderNumber: input.orderNumber,
      payType: 'Pre-paid',
      consignee: ship.name,
      addrLine: [ship.line1, ship.line2].filter(Boolean).join(', '),
      cityLine: [ship.city, ship.state, ship.pincode].filter(Boolean).join(', '),
      phone: ship.phone || '',
      pickupName,
      returnAddr,
      weight: formatWeightLabel(
        input.weightKg != null ? Math.round(input.weightKg * 1000) : null,
        input.weightKg,
      ),
      products: input.productDescription || 'Clothing',
      ...shipmentLabelExtras({
        ...input,
        service: `Delhivery ${mode}`,
        boxType: packageTypeLabel(input.packageType, input.packageTypeCustom),
        qrPayload: input.qrPayload,
      }),
    });
  }
}
