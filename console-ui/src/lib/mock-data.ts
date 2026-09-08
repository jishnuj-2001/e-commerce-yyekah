export type StaffRole = "OWNER" | "ADMIN" | "OPS" | "VIEWER";

export type OrderStatus =
  | "PENDING_PAYMENT"
  | "PAID"
  | "CONFIRMED"
  | "CANCEL_REQUESTED"
  | "PACKED"
  | "PARTIALLY_SHIPPED"
  | "SHIPPED"
  | "DELIVERED"
  | "CANCELLED"
  | "FAILED_PAYMENT";

export type ProductStatus = "DRAFT" | "PUBLISHED" | "ARCHIVED";

export type MockOrder = {
  id: string;
  orderNumber: string;
  customer: string;
  email: string;
  phone: string;
  status: OrderStatus;
  total: number;
  items: { name: string; size: string; qty: number; price: number }[];
  city: string;
  state: string;
  pincode: string;
  address: string;
  createdAt: string;
  payment: "Prepaid" | "COD";
  tracking?: string;
  courier?: string;
  notes?: string;
};

export type MockProduct = {
  id: string;
  name: string;
  slug: string;
  category: string;
  status: ProductStatus;
  price: number;
  compareAt?: number;
  isOriginal: boolean;
  fabric: string;
  image: string;
  stockTotal: number;
};

export type MockSku = {
  sku: string;
  product: string;
  size: string;
  onHand: number;
  reserved: number;
  lowStockAt: number;
};

export type MockCustomer = {
  id: string;
  name: string;
  email: string;
  phone: string;
  orders: number;
  spent: number;
  city: string;
  note?: string;
};

const img = (id: string) =>
  `https://images.unsplash.com/${id}?auto=format&fit=crop&w=400&q=80`;

export const MOCK_ORDERS: MockOrder[] = [
  {
    id: "o1",
    orderNumber: "YYK-1042",
    customer: "Ananya Mehta",
    email: "ananya@email.com",
    phone: "+91 98765 43210",
    status: "PAID",
    total: 5499,
    items: [{ name: "Warm Sand Linen Kurta Set", size: "M", qty: 1, price: 5499 }],
    city: "Mumbai",
    state: "MH",
    pincode: "400001",
    address: "12 Marine Drive, Apt 4B",
    createdAt: "2026-08-22T08:12:00",
    payment: "Prepaid",
    notes: "Gift wrap if possible",
  },
  {
    id: "o2",
    orderNumber: "YYK-1041",
    customer: "Priya Rao",
    email: "priya@email.com",
    phone: "+91 98111 22334",
    status: "CONFIRMED",
    total: 6299,
    items: [{ name: "Indigo Khadi Co-ord", size: "S", qty: 1, price: 6299 }],
    city: "Hyderabad",
    state: "TS",
    pincode: "500081",
    address: "88 Jubilee Hills Road",
    createdAt: "2026-08-22T07:40:00",
    payment: "Prepaid",
  },
  {
    id: "o3",
    orderNumber: "YYK-1040",
    customer: "Meera Kapoor",
    email: "meera@email.com",
    phone: "+91 99000 11223",
    status: "PACKED",
    total: 11798,
    items: [
      { name: "Warm Sand Linen Kurta Set", size: "L", qty: 1, price: 5499 },
      { name: "Indigo Khadi Co-ord", size: "M", qty: 1, price: 6299 },
    ],
    city: "Delhi",
    state: "DL",
    pincode: "110001",
    address: "4 Khan Market Lane",
    createdAt: "2026-08-21T18:05:00",
    payment: "COD",
  },
  {
    id: "o4",
    orderNumber: "YYK-1039",
    customer: "Rhea Sen",
    email: "rhea@email.com",
    phone: "+91 97654 32109",
    status: "SHIPPED",
    total: 5499,
    items: [{ name: "Warm Sand Linen Kurta Set", size: "XS", qty: 1, price: 5499 }],
    city: "Bengaluru",
    state: "KA",
    pincode: "560001",
    address: "21 Indiranagar 100 Feet Rd",
    createdAt: "2026-08-21T11:22:00",
    payment: "Prepaid",
    tracking: "DLV928374651",
    courier: "Delhivery",
  },
  {
    id: "o5",
    orderNumber: "YYK-1038",
    customer: "Sana Iqbal",
    email: "sana@email.com",
    phone: "+91 91234 56780",
    status: "DELIVERED",
    total: 6299,
    items: [{ name: "Indigo Khadi Co-ord", size: "L", qty: 1, price: 6299 }],
    city: "Pune",
    state: "MH",
    pincode: "411001",
    address: "5 Koregaon Park",
    createdAt: "2026-08-20T09:15:00",
    payment: "Prepaid",
    tracking: "SHP44112009",
    courier: "Shiprocket",
  },
  {
    id: "o6",
    orderNumber: "YYK-1037",
    customer: "Isha Nair",
    email: "isha@email.com",
    phone: "+91 99887 66554",
    status: "PENDING_PAYMENT",
    total: 5499,
    items: [{ name: "Warm Sand Linen Kurta Set", size: "S", qty: 1, price: 5499 }],
    city: "Chennai",
    state: "TN",
    pincode: "600001",
    address: "9 Besant Nagar",
    createdAt: "2026-08-22T09:01:00",
    payment: "Prepaid",
  },
];

export const MOCK_PRODUCTS: MockProduct[] = [
  {
    id: "p1",
    name: "Warm Sand Linen Kurta Set",
    slug: "warm-sand-linen-kurta-set",
    category: "Kurta Sets",
    status: "PUBLISHED",
    price: 5499,
    compareAt: 6999,
    isOriginal: true,
    fabric: "Handloom Linen",
    image: img("photo-1490481651871-ab68de25d43d"),
    stockTotal: 33,
  },
  {
    id: "p2",
    name: "Indigo Khadi Co-ord",
    slug: "indigo-khadi-co-ord",
    category: "Co-ords",
    status: "PUBLISHED",
    price: 6299,
    compareAt: 7999,
    isOriginal: false,
    fabric: "Khadi Cotton",
    image: img("photo-1558171813-4c088753af8f"),
    stockTotal: 19,
  },
  {
    id: "p3",
    name: "Olive Block-Print Tunic",
    slug: "olive-block-print-tunic",
    category: "Tunics",
    status: "DRAFT",
    price: 3899,
    isOriginal: false,
    fabric: "Hand Block Cotton",
    image: img("photo-1434389677669-e08b4cac3105"),
    stockTotal: 0,
  },
  {
    id: "p4",
    name: "Ivory Whisper Scarf",
    slug: "ivory-whisper-scarf",
    category: "Accessories",
    status: "PUBLISHED",
    price: 1899,
    isOriginal: true,
    fabric: "Handloom Cotton",
    image: img("photo-1601925260368-ae2f83cf8b7f"),
    stockTotal: 1,
  },
];

export const MOCK_SKUS: MockSku[] = [
  { sku: "WS-KURTA-XS", product: "Warm Sand Linen Kurta Set", size: "XS", onHand: 5, reserved: 1, lowStockAt: 2 },
  { sku: "WS-KURTA-S", product: "Warm Sand Linen Kurta Set", size: "S", onHand: 8, reserved: 0, lowStockAt: 2 },
  { sku: "WS-KURTA-M", product: "Warm Sand Linen Kurta Set", size: "M", onHand: 10, reserved: 2, lowStockAt: 2 },
  { sku: "WS-KURTA-L", product: "Warm Sand Linen Kurta Set", size: "L", onHand: 6, reserved: 0, lowStockAt: 2 },
  { sku: "WS-KURTA-XL", product: "Warm Sand Linen Kurta Set", size: "XL", onHand: 4, reserved: 0, lowStockAt: 2 },
  { sku: "IND-COORD-XS", product: "Indigo Khadi Co-ord", size: "XS", onHand: 0, reserved: 0, lowStockAt: 2 },
  { sku: "IND-COORD-S", product: "Indigo Khadi Co-ord", size: "S", onHand: 4, reserved: 1, lowStockAt: 2 },
  { sku: "IND-COORD-M", product: "Indigo Khadi Co-ord", size: "M", onHand: 7, reserved: 0, lowStockAt: 2 },
  { sku: "IND-COORD-L", product: "Indigo Khadi Co-ord", size: "L", onHand: 5, reserved: 0, lowStockAt: 2 },
  { sku: "SCARF-IVORY", product: "Ivory Whisper Scarf", size: "OS", onHand: 1, reserved: 0, lowStockAt: 1 },
];

export const MOCK_CUSTOMERS: MockCustomer[] = [
  { id: "c1", name: "Ananya Mehta", email: "ananya@email.com", phone: "+91 98765 43210", orders: 4, spent: 21496, city: "Mumbai", note: "Prefers M / warm tones" },
  { id: "c2", name: "Priya Rao", email: "priya@email.com", phone: "+91 98111 22334", orders: 2, spent: 11798, city: "Hyderabad" },
  { id: "c3", name: "Meera Kapoor", email: "meera@email.com", phone: "+91 99000 11223", orders: 6, spent: 38990, city: "Delhi", note: "VIP — early drop access" },
  { id: "c4", name: "Rhea Sen", email: "rhea@email.com", phone: "+91 97654 32109", orders: 1, spent: 5499, city: "Bengaluru" },
];

export const MOCK_COUPONS = [
  { code: "SLOW10", type: "%", value: 10, uses: 42, limit: 100, active: true },
  { code: "WELCOME500", type: "₹", value: 500, uses: 18, limit: 50, active: true },
  { code: "MONSOON", type: "%", value: 15, uses: 91, limit: 91, active: false },
];

/** Display INR with exact paise (always 2 fraction digits). `n` is rupees. */
export function formatINR(n: number) {
  return formatMoney(n, "INR");
}

/** Display major-unit amount in the given ISO currency (defaults INR). */
export function formatMoney(n: number, currency = "INR") {
  const value = Number.isFinite(n) ? n : 0;
  const code = (currency || "INR").toUpperCase();
  try {
    return new Intl.NumberFormat(code === "INR" ? "en-IN" : "en", {
      style: "currency",
      currency: code,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value);
  } catch {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value);
  }
}

export function formatDate(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

export const STATUS_LABEL: Record<OrderStatus, string> = {
  PENDING_PAYMENT: "Awaiting payment",
  PAID: "Paid",
  CONFIRMED: "Confirmed",
  CANCEL_REQUESTED: "Cancel requested",
  PACKED: "Packed",
  PARTIALLY_SHIPPED: "Partially shipped",
  SHIPPED: "Shipped",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
  FAILED_PAYMENT: "Payment failed",
};

/** Pack badges — do not reuse order “Confirmed”; packs pick independently. */
export const PACK_STATUS_LABEL: Record<string, string> = {
  PLANNED: "To pick",
  PICKING: "Picking",
  PACKING: "Packing",
  PACKED: "Packed",
  LABELLED: "Labelled",
  SHIPPED: "Shipped",
  DELIVERED: "Delivered",
  EXCEPTION: "Failed",
  CANCELLED: "Cancelled",
};

export function packStatusLabel(status: string) {
  return PACK_STATUS_LABEL[status] || status;
}
