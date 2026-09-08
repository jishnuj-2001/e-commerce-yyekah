export interface Size {
  value: string;
  label: string;
  sku?: string;
}

export interface Shade {
  name: string;
  hex: string;
}

export interface Product {
  id: string;
  name: string;
  description: string;
  price: number;
  compareAtPrice?: number;
  /** Presentment currency for `price` / `compareAtPrice` (from ?market=). */
  currencyCode?: string;
  images: string[];
  category: string;
  collection?: string;
  occasion?: string;
  sizes: Size[];
  stock: { [size: string]: number };
  badge?: string;
  badges?: string[];
  onOffer?: boolean;
  craftBadges?: { slug: string; label: string; iconUrl: string | null }[];
  models?: {
    id: string;
    name: string;
    imageUrl: string | null;
    description?: string | null;
    heightLabel?: string | null;
    heightCm?: number | null;
    wearingSize: string | null;
    fitNote?: string | null;
    badgeLabel?: string | null;
    presentation?: string | null;
    profileJson?: {
      chest?: string;
      waist?: string;
      hips?: string;
      [key: string]: unknown;
    } | null;
    customFieldsJson?:
      | { key: string; value: string }[]
      | Record<string, unknown>
      | null;
    useGenericAvatar?: boolean | null;
  }[];
  metaobjects?: {
    id: string;
    handle: string;
    title: string;
    type: string;
    typeLabel: string;
    imageUrl: string | null;
    fields: Record<string, unknown>;
  }[];
  rating: number;
  reviewCount: number;
  fabric: string;
  color: string;
  colorHex?: string;
  shades: Shade[];
  care?: string;
  measurements?: {
    unit?: string;
    displayMode?: "rounded" | "auto";
    kind?: string;
    fitNote?: string;
    presetName?: string;
    bySize?: Record<string, Record<string, string>>;
    [size: string]: unknown;
  };
  /** Ordered ids for PDP “Complete the style” */
  lookProductIds?: string[];
  attributes?: {
    key: string;
    label: string;
    values: string[];
    group?: string | null;
    showOnPdp?: boolean;
    showOnCard?: boolean;
    uiType?: string;
  }[];
  isOriginal?: boolean;
}

export interface CartItem {
  productId: string;
  product: Product;
  size: string;
  quantity: number;
}

export interface Address {
  id?: string;
  fullName: string;
  phone: string;
  addressLine1: string;
  addressLine2?: string;
  city: string;
  state: string;
  pincode: string;
  type?: "Home" | "Work" | "Other";
  isDefault?: boolean;
}
