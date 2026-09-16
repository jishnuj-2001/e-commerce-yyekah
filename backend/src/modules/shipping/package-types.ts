export type PackageKind = 'plastic' | 'box';

export type PackageTypeId =
  | 'FLYER_S'
  | 'FLYER_M'
  | 'FLYER_L'
  | 'CARTON_S'
  | 'CARTON_M'
  | 'CARTON_L'
  | 'CUSTOM';

export type PackageTypeDef = {
  id: PackageTypeId;
  label: string;
  kind: PackageKind;
  lengthCm: number | null;
  widthCm: number | null;
  heightCm: number | null;
};

export const DEFAULT_PACKAGE_TYPE: PackageTypeId = 'FLYER_M';

export const PACKAGE_TYPES: PackageTypeDef[] = [
  { id: 'FLYER_S', label: 'Flyer S', kind: 'plastic', lengthCm: 25, widthCm: 35, heightCm: 1 },
  { id: 'FLYER_M', label: 'Flyer M', kind: 'plastic', lengthCm: 30, widthCm: 40, heightCm: 1 },
  { id: 'FLYER_L', label: 'Flyer L', kind: 'plastic', lengthCm: 35, widthCm: 45, heightCm: 2 },
  { id: 'CARTON_S', label: 'Carton S', kind: 'box', lengthCm: 30, widthCm: 25, heightCm: 8 },
  { id: 'CARTON_M', label: 'Carton M', kind: 'box', lengthCm: 35, widthCm: 30, heightCm: 12 },
  { id: 'CARTON_L', label: 'Carton L', kind: 'box', lengthCm: 40, widthCm: 35, heightCm: 15 },
  { id: 'CUSTOM', label: 'Custom', kind: 'box', lengthCm: null, widthCm: null, heightCm: null },
];

const BY_ID = new Map(PACKAGE_TYPES.map((t) => [t.id, t]));

export function resolvePackageType(id?: string | null): PackageTypeDef {
  if (id && BY_ID.has(id as PackageTypeId)) return BY_ID.get(id as PackageTypeId)!;
  return BY_ID.get(DEFAULT_PACKAGE_TYPE)!;
}

export function packageTypeLabel(
  id?: string | null,
  custom?: string | null,
): string {
  const t = resolvePackageType(id);
  if (t.id === 'CUSTOM') {
    const name = custom?.trim();
    return name || 'Custom';
  }
  return t.label;
}

export function isPlasticPackage(id?: string | null): boolean {
  return resolvePackageType(id).kind === 'plastic';
}

export function packDeliveryNo(
  warehouseCode: string,
  orderNumber: string,
  packSequence: number,
  packCount: number,
): string {
  const code = (warehouseCode || 'WH').replace(/\s+/g, '');
  const order = (orderNumber || 'ORDER').trim();
  if (packCount > 1) return `${code}-${order}-P${packSequence}`;
  return `${code}-${order}`;
}

export function formatWeightLabel(weightG?: number | null, weightKg?: number | null): string {
  if (weightG != null && Number.isFinite(weightG) && weightG > 0) {
    return `${Math.round(weightG)} g`;
  }
  if (weightKg != null && Number.isFinite(weightKg) && weightKg > 0) {
    const g = Math.round(weightKg * 1000);
    return `${g} g`;
  }
  return '';
}
