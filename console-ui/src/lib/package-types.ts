export type PackageKind = "plastic" | "box";

export type PackageTypeId =
  | "FLYER_S"
  | "FLYER_M"
  | "FLYER_L"
  | "CARTON_S"
  | "CARTON_M"
  | "CARTON_L"
  | "CUSTOM";

export type PackageTypeDef = {
  id: PackageTypeId;
  label: string;
  kind: PackageKind;
  lengthCm: number | null;
  widthCm: number | null;
  heightCm: number | null;
};

export const DEFAULT_PACKAGE_TYPE: PackageTypeId = "FLYER_M";

export const PACKAGE_TYPES: PackageTypeDef[] = [
  { id: "FLYER_S", label: "Flyer S", kind: "plastic", lengthCm: 25, widthCm: 35, heightCm: 1 },
  { id: "FLYER_M", label: "Flyer M", kind: "plastic", lengthCm: 30, widthCm: 40, heightCm: 1 },
  { id: "FLYER_L", label: "Flyer L", kind: "plastic", lengthCm: 35, widthCm: 45, heightCm: 2 },
  { id: "CARTON_S", label: "Carton S", kind: "box", lengthCm: 30, widthCm: 25, heightCm: 8 },
  { id: "CARTON_M", label: "Carton M", kind: "box", lengthCm: 35, widthCm: 30, heightCm: 12 },
  { id: "CARTON_L", label: "Carton L", kind: "box", lengthCm: 40, widthCm: 35, heightCm: 15 },
  { id: "CUSTOM", label: "Custom", kind: "box", lengthCm: null, widthCm: null, heightCm: null },
];

export function resolvePackageType(
  id?: string | null,
  list: PackageTypeDef[] = PACKAGE_TYPES,
): PackageTypeDef {
  return list.find((t) => t.id === id) ?? list.find((t) => t.id === DEFAULT_PACKAGE_TYPE) ?? list[0];
}
