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
    email?: string | null;
    contactPersonName?: string | null;
    registeredName?: string | null;
    returnSameAsPickup?: boolean;
    returnLine1?: string | null;
    returnPincode?: string | null;
    returnCity?: string | null;
    returnState?: string | null;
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
  lengthCm?: number;
  widthCm?: number;
  heightCm?: number;
  totalAmountInr?: number;
  productDescription?: string;
};

export type ProviderShipmentResult = {
  externalShipmentId: string;
  awbCode: string;
  courierName: string;
  labelHtml: string;
  status: ShipmentStatus;
};

export type ProviderPickupResult = {
  pickupScheduledAt: Date;
  pickupId?: string;
};

export interface ShippingProvider {
  readonly name: string;
  createShipment(input: CreateShipmentInput): Promise<ProviderShipmentResult>;
  schedulePickup(params: {
    externalShipmentId: string;
    awbCode: string;
    pickupName: string;
    expectedPackageCount?: number;
  }): Promise<ProviderPickupResult>;
}
