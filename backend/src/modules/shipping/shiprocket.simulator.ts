import { Injectable } from '@nestjs/common';
import { ShipmentStatus } from '@prisma/client';
import type {
  CreateShipmentInput,
  ProviderShipmentResult,
  ShippingProvider,
} from './shipping.provider';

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
    const courierName = 'Shiprocket Simulator';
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
    return {
      externalShipmentId: `SIM-RVP-${input.orderNumber}-${rand}`,
      awbCode,
      courierName: 'Shiprocket Simulator RVP',
      labelHtml: `<html><body><p>Sim reverse ${awbCode}</p></body></html>`,
      status: ShipmentStatus.LABEL_READY,
    };
  }

  private buildLabelHtml(
    input: CreateShipmentInput & { awbCode: string; courierName: string },
  ): string {
    const wh = input.warehouseAddress;
    const ship = input.shipping;
    return `<!DOCTYPE html>
<html><head><meta charset="utf-8"/><title>Label ${input.awbCode}</title>
<style>
  body{font-family:system-ui,sans-serif;padding:24px;color:#111}
  .box{border:2px solid #111;padding:16px;max-width:420px}
  h1{font-size:14px;margin:0 0 8px;letter-spacing:.08em;text-transform:uppercase}
  .awb{font-size:22px;font-weight:700;letter-spacing:.04em;margin:12px 0}
  .meta{font-size:12px;line-height:1.45;margin:8px 0}
  .muted{color:#555}
</style></head><body>
<div class="box">
  <h1>${input.courierName}</h1>
  <div class="awb">${input.awbCode}</div>
  <p class="meta"><strong>Order</strong> ${input.orderNumber}</p>
  <p class="meta"><strong>Ship to</strong><br/>
    ${ship.name}<br/>${ship.line1}${ship.line2 ? `, ${ship.line2}` : ''}<br/>
    ${ship.city}, ${ship.state} ${ship.pincode}
  </p>
  <p class="meta muted"><strong>Pickup</strong> ${input.pickupName}<br/>
    ${wh.line1}, ${wh.city} ${wh.pincode}
  </p>
  <p class="meta muted">Simulator label — not a live courier waybill</p>
</div>
<script>window.print&&setTimeout(()=>window.print(),400)</script>
</body></html>`;
  }
}
