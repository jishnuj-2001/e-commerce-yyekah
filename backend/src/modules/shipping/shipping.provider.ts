import { ShipmentStatus } from '@prisma/client';

export type CreateShipmentInput = {
  orderId: string;
  orderNumber: string;
  warehouseId: string;
  pickupName: string;
  warehouseAddress: {
    line1: string;
    line2?: string | null;
    city: string;
    state: string;
    pincode: string;
    phone?: string | null;
  };
  shipping: {
    name: string;
    line1: string;
    line2?: string | null;
    city: string;
    state: string;
    pincode: string;
    phone?: string | null;
  };
  weightKg?: number;
};

export type ProviderShipmentResult = {
  externalShipmentId: string;
  awbCode: string;
  courierName: string;
  labelHtml: string;
  status: ShipmentStatus;
};

export interface ShippingProvider {
  readonly name: string;
  createShipment(input: CreateShipmentInput): Promise<ProviderShipmentResult>;
  schedulePickup(params: {
    externalShipmentId: string;
    awbCode: string;
    pickupName: string;
  }): Promise<{ pickupScheduledAt: Date }>;
}
