export interface Size {
  value: string;
  label: string;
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
  images: string[];
  category: string;
  collection?: string;
  occasion?: string;
  sizes: Size[];
  stock: { [size: string]: number };
  badge?: string;
  badges?: string[];
  rating: number;
  reviewCount: number;
  fabric: string;
  color: string;
  colorHex?: string;
  shades: Shade[];
  care?: string;
  measurements?: {
    unit?: string;
    kind?: string;
    fitNote?: string;
    bySize?: Record<string, Record<string, string>>;
    [size: string]: unknown;
  };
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
