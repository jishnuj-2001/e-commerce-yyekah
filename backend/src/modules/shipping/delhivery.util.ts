/** Delhivery facility names are case-sensitive; preserve spaces (e.g. Test Warehouse). */
export function normalizeDelhiveryPickupName(name: string): string {
  return name.trim();
}

export type DelhiveryWarehouseFields = {
  shiprocketPickupName: string;
  line1: string;
  line2?: string | null;
  city: string;
  state: string;
  pincode: string;
  country: string;
  phone?: string | null;
  email?: string | null;
  contactPersonName?: string | null;
  registeredName?: string | null;
  returnSameAsPickup: boolean;
  returnLine1?: string | null;
  returnPincode?: string | null;
  returnCity?: string | null;
  returnState?: string | null;
};

export function resolveReturnAddress(wh: DelhiveryWarehouseFields) {
  if (wh.returnSameAsPickup) {
    return {
      line1: wh.line1,
      line2: wh.line2 ?? null,
      city: wh.city,
      state: wh.state,
      pincode: wh.pincode,
    };
  }
  return {
    line1: wh.returnLine1 || wh.line1,
    line2: wh.line2 ?? null,
    city: wh.returnCity || wh.city,
    state: wh.returnState || wh.state,
    pincode: wh.returnPincode || wh.pincode,
  };
}
