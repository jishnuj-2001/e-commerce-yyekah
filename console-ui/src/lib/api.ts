import {
  authHeaders,
  API_CREDENTIALS,
  refreshConsoleSession,
} from "@/lib/auth";
import { getApiUrl } from "@/lib/runtime-config";

async function parseApiError(res: Response) {
  const err = await res.json().catch(() => ({}));
  const msg =
    typeof err.message === "string"
      ? err.message
      : Array.isArray(err.message)
        ? err.message.join(", ")
        : `Request failed (${res.status})`;
  const e = new Error(msg) as ApiRequestError;
  e.status = res.status;
  if (typeof err.code === "string") e.code = err.code;
  if (typeof err.detail === "string") e.detail = err.detail;
  if (typeof err.razorpayRefundId === "string") {
    e.razorpayRefundId = err.razorpayRefundId;
  }
  if (typeof err.retryable === "boolean") e.retryable = err.retryable;
  throw e;
}

/** Structured API error body from Nest commerce exceptions. */
export type ApiRequestError = Error & {
  status?: number;
  code?: string;
  detail?: string;
  razorpayRefundId?: string;
  retryable?: boolean;
};

export function formatApiError(err: unknown): string {
  const e = err as ApiRequestError;
  const parts = [e.message || "Request failed"];
  if (e.detail) parts.push(e.detail);
  if (e.razorpayRefundId) {
    parts.push(`Razorpay refund ${e.razorpayRefundId}`);
  }
  return parts.join(" — ");
}

function filenameFromDisposition(
  header: string | null,
  fallback: string,
): string {
  if (!header) return fallback;
  const star = header.match(/filename\*=(?:UTF-8'')?([^;]+)/i);
  if (star?.[1]) {
    try {
      return decodeURIComponent(star[1].replace(/['"]/g, "").trim());
    } catch {
      /* ignore */
    }
  }
  const plain = header.match(/filename="?([^";]+)"?/i);
  return plain?.[1]?.trim() || fallback;
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2_000);
}

/** Print HTML once via a hidden iframe. Title is used for Save as PDF. */
function escapePrintTitle(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function htmlWithPrintTitle(html: string, title: string): string {
  const tag = `<title>${escapePrintTitle(title)}</title>`;
  if (/<title\b[^>]*>[\s\S]*?<\/title>/i.test(html)) {
    return html.replace(/<title\b[^>]*>[\s\S]*?<\/title>/i, tag);
  }
  if (/<head\b[^>]*>/i.test(html)) {
    return html.replace(/<head\b[^>]*>/i, (open) => `${open}${tag}`);
  }
  return `<!DOCTYPE html><html><head>${tag}</head><body>${html}</body></html>`;
}

function printHtmlInFrame(html: string, title?: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const iframe = document.createElement("iframe");
    iframe.setAttribute("title", title || "Print waybill");
    iframe.style.cssText =
      "position:fixed;top:0;left:0;width:100vw;height:100vh;border:0;z-index:2147483646;opacity:0;pointer-events:none";
    document.body.appendChild(iframe);

    let settled = false;
    const finish = (err?: Error) => {
      if (settled) return;
      settled = true;
      setTimeout(() => {
        try {
          iframe.remove();
        } catch {
          /* ignore */
        }
      }, 1500);
      if (err) reject(err);
      else resolve();
    };

    try {
      const doc = iframe.contentDocument;
      const win = iframe.contentWindow;
      if (!doc || !win) {
        finish(new Error("Could not open print frame"));
        return;
      }

      const printHtml = title ? htmlWithPrintTitle(html, title) : html;
      doc.open();
      doc.write(printHtml);
      doc.close();
      if (title) {
        try {
          doc.title = title;
        } catch {
          /* ignore */
        }
      }

      const delayMs = /JsBarcode/i.test(html) ? 900 : 350;
      setTimeout(() => {
        const prevTitle = document.title;
        let restored = false;
        const restoreTitle = () => {
          if (restored) return;
          restored = true;
          if (title) document.title = prevTitle;
          try {
            win.removeEventListener("afterprint", restoreTitle);
          } catch {
            /* ignore */
          }
        };
        try {
          if (title) document.title = title;
          win.addEventListener("afterprint", restoreTitle);
          win.focus();
          win.print();
          setTimeout(restoreTitle, 2500);
          finish();
        } catch (e) {
          restoreTitle();
          finish(e instanceof Error ? e : new Error("Print failed"));
        }
      }, delayMs);
    } catch (e) {
      finish(e instanceof Error ? e : new Error("Print failed"));
    }
  });
}

async function api<T>(
  path: string,
  init?: RequestInit & { json?: unknown },
): Promise<T> {
  const doFetch = () => {
    const headers: HeadersInit = {
      ...authHeaders(),
      ...(init?.json ? { "Content-Type": "application/json" } : {}),
      ...init?.headers,
    };
    return fetch(`${getApiUrl()}${path}`, {
      ...init,
      ...API_CREDENTIALS,
      headers,
      body: init?.json !== undefined ? JSON.stringify(init.json) : init?.body,
    });
  };

  let res = await doFetch();
  if (res.status === 401) {
    const refreshed = await refreshConsoleSession();
    if (refreshed) {
      res = await doFetch();
    }
  }

  if (!res.ok) await parseApiError(res);
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

export type OrderTimelineEvent = {
  status: string;
  label: string;
  detail: string;
  at: string;
};

export type ApiShipmentScan = {
  status: string;
  statusType: string | null;
  location: string | null;
  instructions: string | null;
  at: string;
  source: string;
};

export type ApiSimAwaiting = {
  id: string;
  orderId: string;
  awbCode: string | null;
  courierName: string | null;
  status: string;
  createdAt: string;
  order?: { id: string; orderNumber: string };
  warehouse?: { code: string; name: string };
};

export type ApiShippingBoardItem = {
  packId: string;
  packLabel: string;
  packStatus: string;
  lane?: "transit" | "returned";
  exceptionNote?: string | null;
  orderId: string;
  orderNumber: string;
  customerName: string | null;
  customerEmail: string | null;
  city: string | null;
  warehouseCode: string;
  awbCode: string | null;
  courierName: string | null;
  shipmentStatus: string | null;
  latestScan: ApiShipmentScan | null;
  scans: ApiShipmentScan[];
};

export type ApiDeliverySim = {
  id: string;
  shipmentId: string | null;
  ticketId?: string | null;
  kind?: "FORWARD" | "RVP" | string;
  awbCode: string;
  stepIndex: number;
  stepLabel?: string;
  totalSteps?: number;
  status: string;
  startedAt: string;
  completedAt: string | null;
  lastError: string | null;
  scans?: ApiShipmentScan[];
  ticket?: {
    id: string;
    ticketNumber: string;
    rvpStatus?: string;
    returnLabelAwb?: string | null;
    order?: { orderNumber: string };
  };
  shipment?: {
    id: string;
    orderId: string;
    awbCode: string | null;
    courierName?: string | null;
    status?: string;
    pickupScheduledAt?: string | null;
    warehouse?: { code: string; name: string };
    order?: {
      orderNumber: string;
      id?: string;
      shippingCity?: string | null;
      shippingPincode?: string | null;
    };
    scans?: ApiShipmentScan[];
  };
};

export type ApiFulfillmentSession = {
  id: string | null;
  orderId: string;
  packId?: string;
  phase: string | null;
  startedAt?: string;
  updatedAt?: string;
  lines: {
    id: string;
    orderItemId: string;
    pickedQty: number;
    packedQty: number;
    pickedAt: string | null;
    packedAt: string | null;
  }[];
  pack?: {
    id: string;
    sequence: number;
    status: string;
    warehouseId: string;
  };
  order?: {
    id: string;
    orderNumber: string;
    status: string;
    items: {
      id: string;
      productName: string;
      imageUrl: string | null;
      size: string;
      quantity: number;
    }[];
  };
};

export type ApiDeskPack = {
  packId: string;
  sequence: number;
  label: string;
  status: string;
  awbCode: string | null;
  warehouseId: string;
  warehouse: {
    id: string;
    code: string;
    city: string;
    pincode: string;
  };
  sessionPhase: string | null;
  shipment: {
    id: string;
    status: string;
    awbCode: string | null;
    courierName: string | null;
  } | null;
  failIntentAt: string | null;
  exceptionNote: string | null;
  items: {
    id: string;
    productName: string;
    imageUrl: string | null;
    size: string;
    quantity: number;
    failedQty?: number;
    failReason?: string | null;
  }[];
  order: {
    id: string;
    orderNumber: string;
    status: string;
    shippingName: string | null;
    shippingCity: string | null;
    shippingPincode: string | null;
    createdAt: string;
  };
};

export type ApiOrder = {
  id: string;
  orderNumber: string;
  email: string;
  phone: string | null;
  status: string;
  paymentMethod: string | null;
  paymentLabel: string;
  razorpayPaymentId?: string | null;
  razorpayOrderId?: string | null;
  marketId?: string | null;
  marketName?: string | null;
  presentmentCurrency?: string | null;
  subtotalPaise: number;
  shippingListPaise?: number;
  shippingPaise: number;
  shippingDiscountPaise?: number;
  discountPaise: number;
  totalPaise: number;
  timeline: OrderTimelineEvent[];
  shipping: {
    name: string | null;
    line1: string | null;
    line2: string | null;
    city: string | null;
    state: string | null;
    pincode: string | null;
  };
  trackingNumber: string | null;
  courier: string | null;
  fulfillmentWarehouseId?: string | null;
  fulfillmentWarehouse?: {
    id: string;
    code: string;
    name: string;
    city: string;
    pincode: string;
    shiprocketPickupName?: string | null;
  } | null;
  estimatedDeliveryDays?: number | null;
  shipment?: {
    id: string;
    status: string;
    awbCode: string | null;
    courierName: string | null;
    pickupScheduledAt: string | null;
    pickupExternalId?: string | null;
    provider: string;
    scans?: ApiShipmentScan[];
  } | null;
  scans?: ApiShipmentScan[];
  trackingUrl?: string | null;
  warehouseReassignments?: {
    id: string;
    reason: string;
    createdAt: string;
    createdBy: string | null;
    fromWarehouse: { id: string; code: string; name: string } | null;
    toWarehouse: { id: string; code: string; name: string };
  }[];
  notes: string | null;
  paymentLinkUrl?: string | null;
  paidAt: string | null;
  deliveredAt?: string | null;
  invoiceUrl?: string | null;
  refundStatus?: string | null;
  refundAmountPaise?: number | null;
  refundedAt?: string | null;
  couponCode?: string | null;
  createdAt: string;
  items: {
    id: string;
    productId?: string | null;
    productName: string;
    imageUrl?: string | null;
    size: string;
    quantity: number;
    unitPaise: number;
    compareAtPaise?: number | null;
    variantId: string | null;
  }[];
  packs?: {
    id: string;
    sequence: number;
    label: string;
    status: string;
    estimatedDays: number | null;
    shippingListPaise: number;
    shippingPaise: number;
    awbCode: string | null;
    exceptionNote: string | null;
    packageType?: string | null;
    packageTypeCustom?: string | null;
    packageWeightG?: number | null;
    packageLengthCm?: number | null;
    packageWidthCm?: number | null;
    packageHeightCm?: number | null;
    failIntentReason?: string | null;
    failIntentAt?: string | null;
    failIntentRestock?: { orderItemId: string; quantity: number }[] | null;
    warehouse: {
      id: string;
      code: string;
      name: string;
      city: string;
      pincode: string;
    };
    shipment: {
      id: string;
      status: string;
      awbCode: string | null;
      courierName: string | null;
      pickupScheduledAt: string | null;
      scans?: ApiShipmentScan[];
    } | null;
    items: {
      id: string;
      productId?: string | null;
      productName: string;
      imageUrl?: string | null;
      size: string;
      quantity: number;
      failedQty?: number;
      failReason?: string | null;
      unitPaise: number;
      variantId: string | null;
    }[];
  }[];
  care?: {
    returnOpen?: boolean;
    refundOpen?: boolean;
    cancelRequested?: boolean;
  };
};

export type ApiWarehouse = {
  id: string;
  code: string;
  name: string;
  isActive: boolean;
  isPrimary: boolean;
  phone: string | null;
  email: string | null;
  line1: string;
  line2: string | null;
  city: string;
  state: string;
  pincode: string;
  country: string;
  shiprocketPickupName: string | null;
  contactPersonName?: string | null;
  registeredName?: string | null;
  returnSameAsPickup?: boolean;
  returnLine1?: string | null;
  returnPincode?: string | null;
  returnCity?: string | null;
  returnState?: string | null;
};

export type Paginated<T> = {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
};

export type ApiProduct = {
  id: string;
  slug: string;
  name: string;
  description: string;
  category: string;
  collection: string | null;
  occasion: string | null;
  fabric: string | null;
  color: string | null;
  audience?: string | null;
  fit?: string | null;
  categories?: string[];
  collections?: string[];
  occasions?: string[];
  colors?: string[];
  fabrics?: string[];
  audiences?: string[];
  fits?: string[];
  badge: string | null;
  badges: string[];
  care: string | null;
  measurementsJson: unknown;
  isOriginal: boolean;
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  pricePaise: number;
  compareAtPaise: number | null;
  hsnCode?: string | null;
  gstRateBps?: number;
  shadesJson?: unknown;
  createdAt: string;
  updatedAt: string;
  images: { id: string; url: string; alt: string | null; sortOrder: number }[];
  variants: {
    id: string;
    sku: string;
    size: string;
    onHand: number;
    reserved: number;
    lowStockAt: number;
  }[];
  attributes?: {
    key: string;
    label: string;
    multi: boolean;
    values: string[];
  }[];
  modelLinks?: {
    id: string;
    modelId: string;
    wearingSize: string | null;
    fitNote?: string | null;
    sortOrder: number;
    model: ApiModelProfile;
  }[];
  badgeLinks?: {
    id: string;
    badgeId: string;
    badge: ApiBadgeDef;
  }[];
  metaobjectLinks?: {
    id: string;
    metaobjectId: string;
    sortOrder: number;
    metaobject: ApiMetaobject;
  }[];
  collectionLinks?: {
    id?: string;
    collectionId: string;
    sortOrder?: number;
    collection?: {
      id: string;
      slug: string;
      title: string;
      status?: string;
      periodCode?: string | null;
    };
  }[];
  lookProductIds?: string[] | null;
  hasPendingDraft?: boolean;
  /** Pending content snapshot while live status is PUBLISHED */
  draft?: {
    name?: string;
    slug?: string;
    description?: string;
    categories?: string[];
    care?: string | null;
    measurementsJson?: unknown;
    pricePaise?: number;
    compareAtPaise?: number | null;
    hsnCode?: string | null;
    gstRateBps?: number;
    isOriginal?: boolean;
    metaobjectIds?: string[];
    editionIds?: string[];
    modelLinks?: {
      modelId: string;
      wearingSize?: string | null;
      fitNote?: string | null;
      sortOrder?: number;
    }[];
    lookProductIds?: string[] | null;
    imageUrls?: { url: string; sortOrder?: number; alt?: string }[];
  } | null;
};

export type CatalogOption = {
  id: string;
  type:
    | "CATEGORY"
    | "COLLECTION"
    | "OCCASION"
    | "FABRIC"
    | "COLOR"
    | "SIZE"
    | "FIT"
    | "AUDIENCE";
  label: string;
  hex: string | null;
  sortOrder: number;
  active: boolean;
};

export type AttributeOption = {
  id: string;
  definitionId: string;
  label: string;
  value: string;
  hex: string | null;
  sortOrder: number;
  active: boolean;
};

export type AttributeDef = {
  id: string;
  key: string;
  label: string;
  multi: boolean;
  sortOrder: number;
  active: boolean;
  filterable?: boolean;
  facetable?: boolean;
  showOnPdp?: boolean;
  showOnCard?: boolean;
  primaryFacet?: boolean;
  uiType?: "TEXT" | "SELECT" | "MULTI_SELECT" | "SWATCH" | "BOOLEAN";
  group?: string | null;
  options?: AttributeOption[];
};

export type MeasurementFieldDef = {
  id: string;
  key: string;
  label: string;
  sortOrder: number;
  active: boolean;
};

export type SizeChartPreset = {
  id: string;
  name: string;
  unit: string;
  active: boolean;
  valuesJson: Record<string, Record<string, string>>;
};

export type ApiInventoryRow = {
  id: string;
  sku: string;
  size: string;
  onHand: number;
  reserved: number;
  available: number;
  lowStockAt: number;
  isLow: boolean;
  imageUrl?: string | null;
  product: {
    id: string;
    name: string;
    slug: string;
    status: string;
    isOriginal?: boolean;
  };
};

export type MediaItem = {
  key: string;
  url: string;
  lastModified: string | null;
};

export type InventoryAdjustment = {
  id: string;
  variantId: string;
  warehouseId?: string | null;
  warehouseCode?: string | null;
  sku: string;
  size: string;
  productName: string;
  delta: number;
  reason: string;
  note: string | null;
  createdBy: string | null;
  createdAt: string;
};

export type ApiInwardLine = {
  id: string;
  variantId: string;
  quantity: number;
  orderItemId?: string | null;
  qaResult?: "PASS" | "FAIL" | null;
  failReason?: string | null;
  variant?: {
    id: string;
    sku: string;
    size: string;
    product?: {
      id: string;
      name: string;
      images?: { url: string }[];
    };
  };
  orderItem?: {
    id: string;
    productName: string;
    imageUrl: string | null;
    size: string;
  } | null;
};

export type ApiInwardReceipt = {
  id: string;
  number: string;
  source: "PURCHASE" | "RETURN" | "RTO" | "OTHER" | string;
  status:
    | "DRAFT"
    | "RECEIVED"
    | "QA_PASSED"
    | "QA_FAILED"
    | "POSTED"
    | "CANCELLED"
    | string;
  warehouseId: string;
  supportTicketId?: string | null;
  orderId?: string | null;
  note?: string | null;
  qaNote?: string | null;
  qaBy?: string | null;
  postedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  warehouse?: {
    id: string;
    code: string;
    name: string;
    pincode?: string;
  };
  supportTicket?: {
    id: string;
    ticketNumber: string;
    status: string;
    type: string;
    refundAmountPaise?: number | null;
  } | null;
  order?: { id: string; orderNumber: string } | null;
  lines: ApiInwardLine[];
};

export const consoleApi = {
  listOrders: (params?: {
    status?: string;
    statuses?: string[];
    q?: string;
    page?: number;
    pageSize?: number;
    sort?: string;
    warehouseId?: string;
    unassigned?: boolean;
    dateFrom?: string;
    dateTo?: string;
    paymentStatus?: "paid" | "unpaid" | "refunded";
    marketId?: string;
  }) => {
    const qs = new URLSearchParams();
    if (params?.statuses?.length) qs.set("statuses", params.statuses.join(","));
    else if (params?.status) qs.set("status", params.status);
    if (params?.q) qs.set("q", params.q);
    if (params?.page) qs.set("page", String(params.page));
    if (params?.pageSize) qs.set("pageSize", String(params.pageSize));
    if (params?.sort) qs.set("sort", params.sort);
    if (params?.warehouseId) qs.set("warehouseId", params.warehouseId);
    if (params?.unassigned) qs.set("unassigned", "1");
    if (params?.dateFrom) qs.set("dateFrom", params.dateFrom);
    if (params?.dateTo) qs.set("dateTo", params.dateTo);
    if (params?.paymentStatus) qs.set("paymentStatus", params.paymentStatus);
    if (params?.marketId) qs.set("marketId", params.marketId);
    const q = qs.toString();
    return api<Paginated<ApiOrder>>(`/admin/orders${q ? `?${q}` : ""}`);
  },
  exportOrdersCsv: async (params?: {
    status?: string;
    statuses?: string[];
    q?: string;
    dateFrom?: string;
    dateTo?: string;
    paymentStatus?: "paid" | "unpaid" | "refunded";
    marketId?: string;
    warehouseId?: string;
  }) => {
    const qs = new URLSearchParams();
    if (params?.statuses?.length) qs.set("statuses", params.statuses.join(","));
    else if (params?.status) qs.set("status", params.status);
    if (params?.q) qs.set("q", params.q);
    if (params?.dateFrom) qs.set("dateFrom", params.dateFrom);
    if (params?.dateTo) qs.set("dateTo", params.dateTo);
    if (params?.paymentStatus) qs.set("paymentStatus", params.paymentStatus);
    if (params?.marketId) qs.set("marketId", params.marketId);
    if (params?.warehouseId) qs.set("warehouseId", params.warehouseId);
    const res = await fetch(
      `${getApiUrl()}/admin/orders/export.csv${qs.toString() ? `?${qs}` : ""}`,
      { ...API_CREDENTIALS, headers: authHeaders() },
    );
    if (!res.ok) await parseApiError(res);
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "orders-export.csv";
    a.click();
    URL.revokeObjectURL(url);
  },
  getOrder: (id: string) => api<ApiOrder>(`/admin/orders/${id}`),
  createStaffOrder: (body: {
    items: {
      productId: string;
      size: string;
      quantity: number;
      unitPaise?: number;
    }[];
    email: string;
    phone: string;
    shipping: {
      name: string;
      line1: string;
      line2?: string;
      city: string;
      state: string;
      pincode: string;
      countryCode?: string;
    };
    couponCode?: string;
    notes?: string;
    markPaidImmediately?: boolean;
    paymentMethod?: string;
    paymentReference?: string;
    createPaymentLink?: boolean;
  }) =>
    api<{ order: ApiOrder; paymentLinkUrl: string | null }>("/admin/orders", {
      method: "POST",
      json: body,
    }),
  markOrderPaid: (
    id: string,
    body?: { paymentMethod?: string; paymentReference?: string },
  ) =>
    api<ApiOrder>(`/admin/orders/${id}/mark-paid`, {
      method: "POST",
      json: body ?? {},
    }),
  createOrderPaymentLink: (id: string) =>
    api<{ paymentLinkUrl: string; order: ApiOrder }>(
      `/admin/orders/${id}/payment-link`,
      { method: "POST" },
    ),
  openPackingSlip: async (orderId: string, opts?: { orderNumber?: string }) => {
    const doFetch = () =>
      fetch(`${getApiUrl()}/admin/orders/${orderId}/packing-slip`, {
        ...API_CREDENTIALS,
        headers: authHeaders(),
      });

    let res = await doFetch();
    if (res.status === 401) {
      const refreshed = await refreshConsoleSession();
      if (refreshed) {
        res = await doFetch();
      }
    }

    if (!res.ok) await parseApiError(res);
    const html = await res.text();
    await printHtmlInFrame(
      html,
      opts?.orderNumber
        ? `YYEKAH-${opts.orderNumber}-packing-slip`
        : "Packing slip",
    );
  },
  /** Fetch label and download (PDF) or print once (HTML). */
  printShippingLabel: async (
    orderId: string,
    packId?: string,
    opts?: { orderNumber?: string; awb?: string; paper?: "a4" | "4x6" },
  ) => {
    const params = new URLSearchParams();
    if (packId) params.set("packId", packId);
    params.set("paper", opts?.paper === "4x6" ? "4x6" : "a4");
    const qs = `?${params.toString()}`;
    const doFetch = () =>
      fetch(`${getApiUrl()}/admin/shipping/orders/${orderId}/label${qs}`, {
        ...API_CREDENTIALS,
        headers: authHeaders(),
      });
    let res = await doFetch();
    if (res.status === 401) {
      const refreshed = await refreshConsoleSession();
      if (refreshed) res = await doFetch();
    }
    if (!res.ok) await parseApiError(res);
    const safe = (s: string) =>
      s.replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "") || "order";
    const thermal = opts?.paper === "4x6" ? "-Thermal" : "";
    const awbPart = opts?.awb ? `-${safe(opts.awb)}` : "";
    const fallback = opts?.orderNumber
      ? `YYEKAH-${safe(opts.orderNumber)}-Label${thermal}${awbPart}.pdf`
      : "YYEKAH-Label.pdf";
    const filename = filenameFromDisposition(
      res.headers.get("content-disposition"),
      fallback,
    );
    const type = res.headers.get("content-type") || "";
    if (type.includes("pdf")) {
      downloadBlob(await res.blob(), filename);
      return;
    }
    const html = await res.text();
    if (!html.trim()) {
      throw new Error("Label was empty — try Generate waybill again");
    }
    await printHtmlInFrame(html, filename.replace(/\.pdf$/i, ""));
  },
  openShippingLabel: async (
    orderId: string,
    opts?: { orderNumber?: string; awb?: string },
  ) => {
    await consoleApi.printShippingLabel(orderId, undefined, opts);
  },
  generateWaybill: (
    orderId: string,
    parcel?: {
      weightG?: number;
      lengthCm?: number;
      widthCm?: number;
      heightCm?: number;
      packId?: string;
      packageType?: string;
      packageTypeCustom?: string;
      plasticPackaging?: boolean;
    },
  ) =>
    api(`/admin/shipping/orders/${orderId}/waybill`, {
      method: "POST",
      json: parcel ?? {},
    }),
  readyForPickup: (orderId: string, opts?: { packId?: string }) =>
    api<{
      id: string;
      status: string;
      pickupExternalId?: string | null;
      simulation?: { started: boolean; runId?: string; reason?: string };
    }>(`/admin/shipping/orders/${orderId}/ready-for-pickup`, {
      method: "POST",
      json: opts ?? {},
    }),
  cancelPickup: (orderId: string, opts?: { packId?: string }) =>
    api<{
      id: string;
      status: string;
      pickupScheduledAt?: string | null;
    }>(`/admin/shipping/orders/${orderId}/cancel-pickup`, {
      method: "POST",
      json: opts ?? {},
    }),
  shippingMeta: () =>
    api<{
      provider: string;
      simAfterPickup: boolean;
      simPickup?: boolean;
      delayScale?: number;
      packageTypes?: {
        id: string;
        label: string;
        kind: string;
        lengthCm: number | null;
        widthCm: number | null;
        heightCm: number | null;
      }[];
      defaultPackageType?: string;
      stages?: {
        status: string;
        location?: string;
        instructions?: string;
        delayMs: number;
      }[];
      rvpStages?: {
        status: string;
        location?: string;
        instructions?: string;
        delayMs: number;
      }[];
      rtoStages?: {
        status: string;
        location?: string;
        instructions?: string;
        delayMs: number;
      }[];
      rvpFailStages?: {
        status: string;
        location?: string;
        instructions?: string;
        delayMs: number;
      }[];
      baseUrl: string;
    }>("/admin/shipping/meta"),
  shippingBoard: () =>
    api<{
      live: boolean;
      provider: string;
      simAfterPickup: boolean;
      items: ApiShippingBoardItem[];
    }>("/admin/shipping/board"),
  listDeliverySims: () => api<ApiDeliverySim[]>("/admin/shipping/simulations"),
  listCompletedDeliverySims: () =>
    api<ApiDeliverySim[]>("/admin/shipping/simulations/completed"),
  listAwaitingPickupSims: () =>
    api<ApiSimAwaiting[]>("/admin/shipping/simulations/awaiting-pickup"),
  getDeliverySim: (id: string) =>
    api<ApiDeliverySim>(`/admin/shipping/simulations/${id}`),
  forceSimNext: (id: string) =>
    api<ApiDeliverySim>(`/admin/shipping/simulations/${id}/force-next`, {
      method: "POST",
    }),
  forceSimComplete: (id: string) =>
    api<ApiDeliverySim>(`/admin/shipping/simulations/${id}/force-complete`, {
      method: "POST",
    }),
  forceSimRto: (id: string) =>
    api<ApiDeliverySim>(`/admin/shipping/simulations/${id}/force-rto`, {
      method: "POST",
    }),
  forceSimRvpFail: (id: string) =>
    api<ApiDeliverySim>(`/admin/shipping/simulations/${id}/force-rvp-fail`, {
      method: "POST",
    }),
  assignOrderWarehouse: (
    orderId: string,
    warehouseId: string,
    reason: string,
  ) =>
    api<ApiOrder>(`/admin/orders/${orderId}/warehouse`, {
      method: "PATCH",
      json: { warehouseId, reason },
    }),
  updateOrder: (
    id: string,
    body: {
      status?: string;
      trackingNumber?: string;
      courier?: string;
      notes?: string;
    },
  ) => api<ApiOrder>(`/admin/orders/${id}`, { method: "PATCH", json: body }),

  startPick: (orderId: string, packId: string) =>
    api<ApiFulfillmentSession>(
      `/admin/orders/${orderId}/packs/${packId}/fulfillment/start-pick`,
      { method: "POST" },
    ),
  getFulfillmentSession: (orderId: string, packId: string) =>
    api<ApiFulfillmentSession>(
      `/admin/orders/${orderId}/packs/${packId}/fulfillment`,
    ),
  pickLine: (orderId: string, packId: string, itemId: string, qty?: number) =>
    api<ApiFulfillmentSession>(
      `/admin/orders/${orderId}/packs/${packId}/fulfillment/pick-line/${itemId}`,
      {
        method: "POST",
        json: qty != null ? { qty } : {},
      },
    ),
  unpickLine: (orderId: string, packId: string, itemId: string) =>
    api<ApiFulfillmentSession>(
      `/admin/orders/${orderId}/packs/${packId}/fulfillment/pick-line/${itemId}`,
      { method: "POST", json: { qty: 0 } },
    ),
  completePick: (orderId: string, packId: string) =>
    api<ApiFulfillmentSession>(
      `/admin/orders/${orderId}/packs/${packId}/fulfillment/complete-pick`,
      { method: "POST" },
    ),
  startPack: (orderId: string, packId: string) =>
    api<ApiFulfillmentSession>(
      `/admin/orders/${orderId}/packs/${packId}/fulfillment/start-pack`,
      { method: "POST" },
    ),
  packLine: (orderId: string, packId: string, itemId: string, qty?: number) =>
    api<ApiFulfillmentSession>(
      `/admin/orders/${orderId}/packs/${packId}/fulfillment/pack-line/${itemId}`,
      {
        method: "POST",
        json: qty != null ? { qty } : {},
      },
    ),
  unpackLine: (orderId: string, packId: string, itemId: string) =>
    api<ApiFulfillmentSession>(
      `/admin/orders/${orderId}/packs/${packId}/fulfillment/pack-line/${itemId}`,
      { method: "POST", json: { qty: 0 } },
    ),
  completePack: (
    orderId: string,
    packId: string,
    body?: { allowIncomplete?: boolean },
  ) =>
    api<ApiFulfillmentSession>(
      `/admin/orders/${orderId}/packs/${packId}/fulfillment/complete-pack`,
      { method: "POST", json: body ?? {} },
    ),
  listFulfillmentDesk: (params: {
    stage: "to_pick" | "packing" | "waybill" | "ready" | "out" | "failed";
    warehouseId?: string;
    q?: string;
    page?: number;
    pageSize?: number;
  }) => {
    const qs = new URLSearchParams();
    qs.set("stage", params.stage);
    if (params.warehouseId) qs.set("warehouseId", params.warehouseId);
    if (params.q) qs.set("q", params.q);
    if (params.page) qs.set("page", String(params.page));
    if (params.pageSize) qs.set("pageSize", String(params.pageSize));
    return api<{
      items: ApiDeskPack[];
      total: number;
      page: number;
      pageSize: number;
    }>(`/admin/fulfillment/desk?${qs}`);
  },
  fulfillmentDeskCounts: (params?: { warehouseId?: string; q?: string }) => {
    const qs = new URLSearchParams();
    if (params?.warehouseId) qs.set("warehouseId", params.warehouseId);
    if (params?.q) qs.set("q", params.q);
    const suffix = qs.toString() ? `?${qs}` : "";
    return api<
      Partial<
        Record<
          "to_pick" | "packing" | "waybill" | "ready" | "out" | "failed",
          number
        >
      >
    >(`/admin/fulfillment/desk/counts${suffix}`);
  },
  stageFailIntent: (
    orderId: string,
    packId: string,
    body?: {
      reason?: string;
      restock?: { orderItemId: string; quantity: number }[];
    },
  ) =>
    api<{
      packId: string;
      packLabel: string;
      staged: boolean;
      failIntentReason: string | null;
      failIntentAt: string | null;
    }>(`/admin/orders/${orderId}/packs/${packId}/fail-intent`, {
      method: "POST",
      json: body ?? {},
    }),

  clearFailIntent: (orderId: string, packId: string) =>
    api<{ packId: string; packLabel: string; staged: boolean }>(
      `/admin/orders/${orderId}/packs/${packId}/fail-intent`,
      { method: "DELETE" },
    ),

  failPack: (
    orderId: string,
    packId: string,
    body?: {
      reason?: string;
      restock?: { orderItemId: string; quantity: number }[];
    },
  ) =>
    api<{
      packId: string;
      packLabel: string;
      status: string;
      exceptionNote: string;
      restocked: boolean;
      refundTicketNumber: string;
      refundAmountPaise: number;
      orderStatus: string;
      restockSummary?: string[];
    }>(`/admin/orders/${orderId}/packs/${packId}/fail`, {
      method: "POST",
      json: body ?? {},
    }),

  shortPick: (
    orderId: string,
    packId: string,
    body: {
      orderItemId: string;
      quantity?: number;
      reason?: string;
      restockQty?: number;
    },
  ) =>
    api<{
      packId: string;
      packLabel: string;
      orderItemId: string;
      shortQty: number;
      remainingShippable: number;
      restocked: boolean;
      refundTicketNumber: string | null;
      refundAmountPaise: number;
      orderStatus: string;
      packStatus: string;
    }>(`/admin/orders/${orderId}/packs/${packId}/short-pick`, {
      method: "POST",
      json: body,
    }),

  listWarehouses: (params?: { activeOnly?: boolean }) => {
    const qs = new URLSearchParams();
    if (params?.activeOnly) qs.set("activeOnly", "1");
    const q = qs.toString();
    return api<ApiWarehouse[]>(`/admin/warehouses${q ? `?${q}` : ""}`);
  },
  createWarehouse: (body: Record<string, unknown>) =>
    api<ApiWarehouse>("/admin/warehouses", { method: "POST", json: body }),
  updateWarehouse: (id: string, body: Record<string, unknown>) =>
    api<ApiWarehouse>(`/admin/warehouses/${id}`, {
      method: "PATCH",
      json: body,
    }),
  syncWarehouseDelhivery: (id: string) =>
    api<{
      warehouse: ApiWarehouse;
      delhivery: {
        pickupName: string;
        action: "created" | "updated" | "exists";
      };
    }>(`/admin/warehouses/${id}/delhivery`, { method: "POST" }),
  activateWarehouse: (id: string) =>
    api<{
      warehouse: ApiWarehouse;
      leftoverByWarehouse: { code: string; available: number }[];
    }>(`/admin/warehouses/${id}/activate`, { method: "POST" }),
  orderCounts: (params?: {
    warehouseId?: string;
    marketId?: string;
    dateFrom?: string;
    dateTo?: string;
  }) => {
    const qs = new URLSearchParams();
    if (params?.warehouseId) qs.set("warehouseId", params.warehouseId);
    if (params?.marketId) qs.set("marketId", params.marketId);
    if (params?.dateFrom) qs.set("dateFrom", params.dateFrom);
    if (params?.dateTo) qs.set("dateTo", params.dateTo);
    const q = qs.toString();
    return api<Record<string, number>>(
      `/admin/orders/counts${q ? `?${q}` : ""}`,
    );
  },
  listProducts: (params?: {
    status?: string;
    q?: string;
    category?: string;
    collection?: string;
    isOriginal?: boolean;
    page?: number;
    pageSize?: number;
    sort?: string;
  }) => {
    const qs = new URLSearchParams();
    if (params?.status) qs.set("status", params.status);
    if (params?.q) qs.set("q", params.q);
    if (params?.category) qs.set("category", params.category);
    if (params?.collection) qs.set("collection", params.collection);
    if (typeof params?.isOriginal === "boolean") {
      qs.set("isOriginal", String(params.isOriginal));
    }
    if (params?.page) qs.set("page", String(params.page));
    if (params?.pageSize) qs.set("pageSize", String(params.pageSize));
    if (params?.sort) qs.set("sort", params.sort);
    const q = qs.toString();
    return api<Paginated<ApiProduct>>(
      `/admin/catalog/products${q ? `?${q}` : ""}`,
    );
  },
  createProduct: (body: Record<string, unknown>) =>
    api<ApiProduct>("/admin/catalog/products", { method: "POST", json: body }),
  getProduct: (id: string) => api<ApiProduct>(`/admin/catalog/products/${id}`),
  updateProduct: (id: string, body: Record<string, unknown>) =>
    api<ApiProduct>(`/admin/catalog/products/${id}`, {
      method: "PATCH",
      json: body,
    }),
  saveProductDraft: (id: string, body: Record<string, unknown>) =>
    api<ApiProduct>(`/admin/catalog/products/${id}/draft`, {
      method: "POST",
      json: body,
    }),
  publishProduct: (id: string) =>
    api<ApiProduct>(`/admin/catalog/products/${id}/publish`, {
      method: "POST",
    }),
  resetProductDraft: (id: string) =>
    api<ApiProduct>(`/admin/catalog/products/${id}/draft/reset`, {
      method: "POST",
    }),
  deleteProduct: (id: string) =>
    api<{ ok: true; id: string; deleted: true }>(
      `/admin/catalog/products/${id}`,
      { method: "DELETE" },
    ),
  bulkSetProductStatus: (body: {
    ids: string[];
    status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  }) =>
    api<{ updated: number }>("/admin/catalog/products/bulk-status", {
      method: "POST",
      json: body,
    }),
  listCatalogOptions: (type?: string, all?: boolean) => {
    const qs = new URLSearchParams();
    if (type) qs.set("type", type);
    if (all) qs.set("all", "1");
    const q = qs.toString();
    return api<CatalogOption[]>(`/admin/catalog/options${q ? `?${q}` : ""}`);
  },
  createCatalogOption: (body: { type: string; label: string; hex?: string }) =>
    api<CatalogOption>("/admin/catalog/options", {
      method: "POST",
      json: body,
    }),
  updateCatalogOption: (
    id: string,
    body: Partial<{
      label: string;
      hex: string | null;
      active: boolean;
      sortOrder: number;
    }>,
  ) =>
    api<CatalogOption>(`/admin/catalog/options/${id}`, {
      method: "PATCH",
      json: body,
    }),
  listAttributeDefs: (all?: boolean) =>
    api<AttributeDef[]>(`/admin/catalog/attribute-defs${all ? "?all=1" : ""}`),
  createAttributeDef: (body: {
    key?: string;
    label: string;
    multi?: boolean;
    uiType?: AttributeDef["uiType"];
    group?: string;
    filterable?: boolean;
    facetable?: boolean;
    showOnPdp?: boolean;
    showOnCard?: boolean;
    primaryFacet?: boolean;
  }) =>
    api<AttributeDef>("/admin/catalog/attribute-defs", {
      method: "POST",
      json: body,
    }),
  updateAttributeDef: (
    id: string,
    body: Partial<{
      label: string;
      multi: boolean;
      active: boolean;
      sortOrder: number;
      uiType: AttributeDef["uiType"];
      group: string | null;
      filterable: boolean;
      facetable: boolean;
      showOnPdp: boolean;
      showOnCard: boolean;
      primaryFacet: boolean;
    }>,
  ) =>
    api<AttributeDef>(`/admin/catalog/attribute-defs/${id}`, {
      method: "PATCH",
      json: body,
    }),
  listAttributeOptions: (definitionId: string, all?: boolean) =>
    api<AttributeOption[]>(
      `/admin/catalog/attribute-defs/${definitionId}/options${all ? "?all=1" : ""}`,
    ),
  createAttributeOption: (body: {
    definitionId: string;
    label: string;
    value?: string;
    hex?: string;
    sortOrder?: number;
  }) =>
    api<AttributeOption>("/admin/catalog/attribute-options", {
      method: "POST",
      json: body,
    }),
  updateAttributeOption: (
    id: string,
    body: Partial<{
      label: string;
      hex: string | null;
      active: boolean;
      sortOrder: number;
    }>,
  ) =>
    api<AttributeOption>(`/admin/catalog/attribute-options/${id}`, {
      method: "PATCH",
      json: body,
    }),
  backfillAttributes: () =>
    api<{ updated: number }>("/admin/catalog/attributes/backfill", {
      method: "POST",
    }),
  listMeasurementFields: (all?: boolean) =>
    api<MeasurementFieldDef[]>(
      `/admin/catalog/measurement-fields${all ? "?all=1" : ""}`,
    ),
  createMeasurementField: (body: { key?: string; label: string }) =>
    api<MeasurementFieldDef>("/admin/catalog/measurement-fields", {
      method: "POST",
      json: body,
    }),
  updateMeasurementField: (
    id: string,
    body: Partial<{ label: string; active: boolean; sortOrder: number }>,
  ) =>
    api<MeasurementFieldDef>(`/admin/catalog/measurement-fields/${id}`, {
      method: "PATCH",
      json: body,
    }),
  listSizeCharts: (all?: boolean) =>
    api<SizeChartPreset[]>(`/admin/catalog/size-charts${all ? "?all=1" : ""}`),
  createSizeChart: (body: {
    name: string;
    unit: string;
    valuesJson: unknown;
  }) =>
    api<SizeChartPreset>("/admin/catalog/size-charts", {
      method: "POST",
      json: body,
    }),
  updateSizeChart: (
    id: string,
    body: Partial<{
      name: string;
      unit: string;
      valuesJson: unknown;
      active: boolean;
    }>,
  ) =>
    api<SizeChartPreset>(`/admin/catalog/size-charts/${id}`, {
      method: "PATCH",
      json: body,
    }),
  upsertVariant: (
    productId: string,
    body: {
      id?: string;
      sku?: string;
      size: string;
      onHand?: number;
      lowStockAt?: number;
    },
  ) =>
    api(`/admin/catalog/products/${productId}/variants`, {
      method: "POST",
      json: body,
    }),
  deleteVariant: (productId: string, variantId: string) =>
    api<{ ok: true; id: string }>(
      `/admin/catalog/products/${productId}/variants/${variantId}`,
      { method: "DELETE" },
    ),
  setImages: (
    productId: string,
    images: { url: string; alt?: string; sortOrder?: number }[],
  ) =>
    api<ApiProduct>(`/admin/catalog/products/${productId}/images`, {
      method: "PUT",
      json: { images },
    }),
  presignMedia: (body: {
    contentType: string;
    folder?: string;
    filename?: string;
  }) =>
    api<{
      key: string;
      publicUrl: string;
      uploadUrl: string | null;
      mock?: boolean;
      message?: string;
    }>("/admin/media/presign", { method: "POST", json: body }),
  listMedia: (params?: { prefix?: string; limit?: number }) => {
    const qs = new URLSearchParams();
    if (params?.prefix) qs.set("prefix", params.prefix);
    if (params?.limit) qs.set("limit", String(params.limit));
    const q = qs.toString();
    return api<{
      items: MediaItem[];
      mock?: boolean;
      message?: string;
    }>(`/admin/media${q ? `?${q}` : ""}`);
  },

  listInventory: (params?: {
    lowStock?: boolean;
    q?: string;
    page?: number;
    pageSize?: number;
    sort?: string;
    warehouseId?: string;
  }) => {
    const qs = new URLSearchParams();
    if (params?.lowStock) qs.set("lowStock", "1");
    if (params?.q) qs.set("q", params.q);
    if (params?.page) qs.set("page", String(params.page));
    if (params?.pageSize) qs.set("pageSize", String(params.pageSize));
    if (params?.sort) qs.set("sort", params.sort);
    if (params?.warehouseId) qs.set("warehouseId", params.warehouseId);
    const q = qs.toString();
    return api<Paginated<ApiInventoryRow>>(
      `/admin/inventory${q ? `?${q}` : ""}`,
    );
  },
  adjustInventory: (body: {
    variantId: string;
    delta: number;
    reason: string;
    /** Values shown in the UI when drafting — server rejects if stock moved. */
    expectedOnHand: number;
    expectedReserved: number;
    note?: string;
    warehouseId?: string;
  }) => api("/admin/inventory/adjust", { method: "POST", json: body }),
  transferInventory: (body: {
    fromWarehouseId: string;
    toWarehouseId: string;
    mode: "all" | "selected";
    lines?: { variantId: string; quantity: number }[];
    activateTo?: boolean;
  }) =>
    api<{
      from: { id: string; code: string };
      to: { id: string; code: string };
      moved: { variantId: string; quantity: number; sku: string }[];
      units: number;
      activated: boolean;
    }>("/admin/inventory/transfer", { method: "POST", json: body }),
  listInventoryAdjustments: (params?: {
    variantId?: string;
    warehouseId?: string;
    page?: number;
    pageSize?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params?.variantId) qs.set("variantId", params.variantId);
    if (params?.warehouseId) qs.set("warehouseId", params.warehouseId);
    if (params?.page) qs.set("page", String(params.page));
    if (params?.pageSize) qs.set("pageSize", String(params.pageSize));
    const q = qs.toString();
    return api<Paginated<InventoryAdjustment>>(
      `/admin/inventory/adjustments${q ? `?${q}` : ""}`,
    );
  },

  listInwards: (params?: {
    status?: string;
    source?: string;
    q?: string;
    page?: number;
    pageSize?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params?.status) qs.set("status", params.status);
    if (params?.source) qs.set("source", params.source);
    if (params?.q) qs.set("q", params.q);
    if (params?.page) qs.set("page", String(params.page));
    if (params?.pageSize) qs.set("pageSize", String(params.pageSize));
    const q = qs.toString();
    return api<Paginated<ApiInwardReceipt>>(
      `/admin/inventory/inwards${q ? `?${q}` : ""}`,
    );
  },
  getInward: (id: string) =>
    api<ApiInwardReceipt>(`/admin/inventory/inwards/${id}`),
  createInward: (body: {
    warehouseId: string;
    note?: string;
    lines: { variantId: string; quantity: number }[];
  }) =>
    api<ApiInwardReceipt>("/admin/inventory/inwards", {
      method: "POST",
      json: body,
    }),
  confirmInwardReceive: (id: string) =>
    api<ApiInwardReceipt>(`/admin/inventory/inwards/${id}/confirm-receive`, {
      method: "POST",
    }),
  qaInward: (
    id: string,
    body: {
      result: "PASS" | "FAIL";
      note?: string;
      lineResults?: {
        lineId: string;
        result: "PASS" | "FAIL";
        failReason?: string;
      }[];
    },
  ) =>
    api<ApiInwardReceipt>(`/admin/inventory/inwards/${id}/qa`, {
      method: "POST",
      json: body,
    }),
  postInward: (id: string) =>
    api<ApiInwardReceipt>(`/admin/inventory/inwards/${id}/post`, {
      method: "POST",
    }),

  dashboard: () =>
    api<{
      ordersInMotion: number;
      revenuePaise: number;
      toPack: number;
      lowStock: number;
      openReturns?: number;
      failedAnnounceDeliveries?: number;
      revenueSparkline?: { date: string; revenuePaise: number }[];
      recent: {
        id: string;
        orderNumber: string;
        email: string;
        name: string | null;
        status: string;
        totalPaise: number;
        createdAt: string;
        itemCount: number;
        imageUrl?: string | null;
        productImages?: string[];
      }[];
    }>("/admin/dashboard/summary"),

  analytics: (opts?: {
    range?: "7" | "30" | "90" | "24h";
    from?: string;
    to?: string;
  }) => {
    const params = new URLSearchParams();
    if (opts?.range === "24h") {
      params.set("range", "24h");
    } else if (opts?.from && opts?.to) {
      params.set("from", opts.from);
      params.set("to", opts.to);
    } else if (opts?.range) {
      params.set("range", opts.range);
    }
    const qs = params.toString() ? `?${params.toString()}` : "";
    return api<{
      rangeDays: number;
      granularity?: "hour" | "day";
      from?: string;
      to?: string;
      kpis: {
        revenuePaise: number;
        orderCount: number;
        aovPaise: number;
        paidVsCreatedPct: number;
        toPack: number;
        inFulfillment: number;
        lowStock: number;
        openTickets: { type: string; count: number }[];
        refundCount: number;
        refundPaise: number;
        newCustomers: number;
        expensePaise?: number;
        refundRatePct?: number;
        repeatRatePct?: number;
        pendingStuck?: number;
        returningCustomers?: number;
      };
      deltas?: {
        revenuePct?: number;
        ordersPct?: number;
        aovPct?: number;
        customersPct?: number;
        expensePct?: number;
        createdPct?: number;
      };
      insights?: string[];
      previous?: { from: string; to: string };
      charts: {
        revenueByDay: {
          date: string;
          revenuePaise: number;
          orders: number;
          expensePaise?: number;
        }[];
        usersByDay?: { date: string; newCustomers: number }[];
        byCategory?: { name: string; units: number; revenuePaise: number }[];
        byCollection?: { name: string; units: number; revenuePaise: number }[];
        byOccasion?: { name: string; units: number; revenuePaise: number }[];
        bySize?: {
          name: string;
          units: number;
          revenuePaise?: number;
          ordered?: number;
          cancelled?: number;
          returned?: number;
          orderedPct?: number;
          cancelledPct?: number;
          returnedPct?: number;
        }[];
        byPriceBand?: { name: string; units: number; revenuePaise: number }[];
        ordersByStatus: Record<string, number>;
        topProducts: {
          productId: string;
          name: string;
          units: number;
          revenuePaise: number;
          imageUrl?: string | null;
        }[];
        ticketTrend: { date: string; count: number }[];
      };
      tables: {
        topProducts: {
          productId: string;
          name: string;
          units: number;
          revenuePaise: number;
          imageUrl?: string | null;
        }[];
        highValueOrders: {
          id: string;
          orderNumber: string;
          email: string;
          totalPaise: number;
          status: string;
          createdAt: string;
        }[];
        lowStock: {
          variantId: string;
          sku: string;
          size: string;
          available: number;
          productId: string;
          productName: string;
          imageUrl?: string | null;
        }[];
      };
    }>(`/admin/analytics${qs}`);
  },

  listAnnouncementCampaigns: () =>
    api<
      {
        id: string;
        type: string;
        subject: string;
        status: string;
        total: number;
        sent: number;
        succeeded: number;
        failed: number;
        createdAt: string;
        completedAt: string | null;
      }[]
    >("/admin/announcements"),
  getAnnouncementAudience: (emails?: string[], couponId?: string) => {
    const q = new URLSearchParams();
    if (emails && emails.length) q.set("emails", emails.join(","));
    if (couponId) q.set("couponId", couponId);
    const qs = q.toString();
    return api<{
      customers: number;
      optedIn: number;
      optedInWithEmail: number;
      optedInNoEmail: number;
      optedOut: number;
      override: boolean;
      audienceLabel?: string;
      eligible: { userId: string; email: string }[];
      skipped: { email: string; reason: string }[];
    }>(`/admin/announcements/audience${qs ? `?${qs}` : ""}`);
  },
  getAnnouncementCampaign: (id: string) =>
    api<{
      id: string;
      type: string;
      subject: string;
      bodyText: string;
      status: string;
      total: number;
      sent: number;
      succeeded: number;
      failed: number;
      pending: number;
      createdAt: string;
      startedAt?: string | null;
      completedAt?: string | null;
      failures: {
        id: string;
        email: string;
        errorMessage: string | null;
        createdAt: string;
      }[];
    }>(`/admin/announcements/${id}`),
  previewAnnouncement: (body: {
    type: string;
    couponId?: string;
    saleWindowId?: string;
    collectionId?: string;
  }) =>
    api<{
      subject: string;
      bodyText: string;
      couponId: string | null;
      saleWindowId: string | null;
      collectionId?: string | null;
      ctaLabel?: string | null;
      ctaHref?: string | null;
    }>("/admin/announcements/preview", { method: "POST", json: body }),
  sendAnnouncement: (body: {
    type: string;
    subject: string;
    bodyText: string;
    couponId?: string | null;
    saleWindowId?: string | null;
    collectionId?: string | null;
    ctaLabel?: string | null;
    ctaHref?: string | null;
    emails?: string[] | null;
  }) => api("/admin/announcements/send", { method: "POST", json: body }),

  listStorefrontAnnouncements: () =>
    api<
      {
        id: string;
        kind: string;
        text: string;
        link: string | null;
        priority: number;
        active: boolean;
        startsAt: string | null;
        endsAt: string | null;
      }[]
    >("/admin/storefront-announcements"),
  previewStorefrontBar: () =>
    api<{
      lines: { text: string; href: string; kind: string; auto: boolean }[];
      auto?: {
        kind: string;
        text: string;
        href: string;
        scope?: "pieces" | "collections" | "whole_shop" | "invited";
        signedInOnly?: boolean;
      }[];
    }>("/admin/storefront-announcements/preview"),
  createStorefrontAnnouncement: (body: Record<string, unknown>) =>
    api("/admin/storefront-announcements", { method: "POST", json: body }),
  updateStorefrontAnnouncement: (id: string, body: Record<string, unknown>) =>
    api(`/admin/storefront-announcements/${id}`, {
      method: "PATCH",
      json: body,
    }),
  deleteStorefrontAnnouncement: (id: string) =>
    api(`/admin/storefront-announcements/${id}`, { method: "DELETE" }),

  getEmailSettings: () => consoleApi.getMessageSettings(),
  updateEmailSettings: (body: Record<string, unknown>) =>
    consoleApi.updateMessageSettings(body),
  getEmailAnalytics: (params?: {
    range?: string;
    from?: string;
    to?: string;
  }) => consoleApi.getMessageAnalytics(params),
  getEmailLogs: (params?: {
    limit?: number;
    category?: string;
    event?: string;
    outcome?: string;
    channel?: string;
  }) => consoleApi.getMessageLogs(params),

  getMessageSettings: () =>
    api<{
      categoryEnabled: Record<string, boolean>;
      eventEnabled: Record<string, boolean>;
      outboundPaused: boolean;
      fromName: string | null;
      fromAddress: string | null;
      fromAddresses?: Record<string, string>;
      logoUrl: string | null;
      requireTrackingForShipped: boolean;
      supportReplyEmailDefault: boolean;
      dailySoftCap: number;
      otpMaxPerHour?: number | null;
      otpMaxPerDay?: number | null;
      otpAlwaysOn?: boolean;
      catalog: {
        categories: {
          key: string;
          label: string;
          events: { key: string; label: string }[];
        }[];
      };
      transport: "mock" | "brevo";
      testOtpMode: boolean;
      resolvedFromByCategory?: Record<string, string>;
      updatedAt: string;
    }>("/admin/messages/settings"),
  updateMessageSettings: (body: Record<string, unknown>) =>
    api<{
      categoryEnabled: Record<string, boolean>;
      eventEnabled: Record<string, boolean>;
      outboundPaused: boolean;
      fromName: string | null;
      fromAddress: string | null;
      fromAddresses?: Record<string, string>;
      logoUrl: string | null;
      requireTrackingForShipped: boolean;
      supportReplyEmailDefault: boolean;
      dailySoftCap: number;
      otpMaxPerHour?: number | null;
      otpMaxPerDay?: number | null;
      otpAlwaysOn?: boolean;
      catalog: {
        categories: {
          key: string;
          label: string;
          events: { key: string; label: string }[];
        }[];
      };
      transport: "mock" | "brevo";
      testOtpMode: boolean;
      resolvedFromByCategory?: Record<string, string>;
      updatedAt: string;
    }>("/admin/messages/settings", { method: "PATCH", json: body }),
  getMessageAnalytics: (params?: {
    range?: string;
    from?: string;
    to?: string;
  }) => {
    const q = new URLSearchParams();
    if (params?.range) q.set("range", params.range);
    if (params?.from) q.set("from", params.from);
    if (params?.to) q.set("to", params.to);
    const qs = q.toString();
    return api<{
      range: { key: string; from: string; to: string };
      totals: {
        sent: number;
        failed: number;
        mock: number;
        skipped: number;
        total: number;
      };
      byCategory: {
        category: string;
        sent: number;
        failed: number;
        mock: number;
        skipped: number;
        total: number;
      }[];
      byEvent: {
        event: string;
        label: string;
        category: string;
        sent: number;
        failed: number;
        mock: number;
        skipped: number;
        total: number;
      }[];
      byChannel: {
        channel: string;
        sent: number;
        failed: number;
        mock: number;
        skipped: number;
        total: number;
      }[];
      series: {
        bucket: string;
        sent: number;
        failed: number;
        mock: number;
        skipped: number;
        total: number;
      }[];
      todaySent: number;
      dailySoftCap: number;
      transport: string;
      smsTransport: string;
      usingTestDomain: boolean;
    }>(`/admin/messages/analytics${qs ? `?${qs}` : ""}`);
  },
  getMessageLogs: (params?: {
    limit?: number;
    category?: string;
    event?: string;
    outcome?: string;
    channel?: string;
  }) => {
    const q = new URLSearchParams();
    if (params?.limit) q.set("limit", String(params.limit));
    if (params?.category) q.set("category", params.category);
    if (params?.event) q.set("event", params.event);
    if (params?.outcome) q.set("outcome", params.outcome);
    if (params?.channel) q.set("channel", params.channel);
    const qs = q.toString();
    return api<
      {
        id: string;
        category: string;
        event: string;
        channel: string;
        outcome: string;
        toEmailMasked: string;
        subject: string | null;
        error: string | null;
        createdAt: string;
      }[]
    >(`/admin/messages/logs${qs ? `?${qs}` : ""}`);
  },

  getProvidersStatus: (range?: string) => {
    const q = range ? `?range=${encodeURIComponent(range)}` : "";
    return api<{
      polledAt: string;
      runtime: {
        envClass: "dev" | "qa" | "prod";
        payments: { mode: "disabled" | "test" | "live"; enabled: boolean };
        shipping: { mode: "simulator" | "staging" | "live"; enabled: boolean };
        email: { mode: "paused" | "sandbox" | "live"; enabled: boolean };
        auth: { mode: "test" | "live"; enabled: boolean };
        breakGlassReason: string | null;
        updatedBy: string | null;
        updatedAt: string | null;
      };
      aws: {
        ecs: {
          cpuPct?: number;
          memoryPct?: number;
          desiredCount: number;
          taskCpu: number;
          taskMemoryMiB: number;
          p95LatencyMs?: number;
          unhealthyHosts?: number;
          configured: boolean;
          recommendation?: string;
          severity: string;
        };
        alb: {
          p95LatencyMs?: number;
          requestCount?: number;
          target5xx?: number;
          configured: boolean;
          severity: string;
        };
        s3: {
          bucket?: string;
          sizeBytes?: number;
          objectCount?: number;
          requests24h?: number;
          byPrefix?: { prefix: string; bytes: number; objects: number }[];
          configured: boolean;
          severity: string;
        };
        cognito: {
          signInSuccesses?: number;
          signUpSuccesses?: number;
          tokenRefreshSuccesses?: number;
          configured: boolean;
          severity: string;
        };
        cognitoStaff?: {
          signInSuccesses?: number;
          signUpSuccesses?: number;
          tokenRefreshSuccesses?: number;
          configured: boolean;
          severity: string;
        };
        cognitoCustomer?: {
          signInSuccesses?: number;
          signUpSuccesses?: number;
          tokenRefreshSuccesses?: number;
          configured: boolean;
          severity: string;
        };
        requestVolume?: {
          last15m: { staff: number; customer: number; public: number };
          last24h: { staff: number; customer: number; public: number };
        };
        cloudfront: Array<{
          label: string;
          distributionId?: string;
          requests24h?: number;
          bytesDownloaded?: number;
          errorRatePct?: number;
          configured: boolean;
          severity: string;
        }>;
        severity: string;
      };
      neon: {
        computeCuHours: number;
        computeLimit: number;
        storageGb: number;
        storageLimit: number;
        transferGb: number;
        transferLimit: number;
        cycleStart?: string;
        dbLatencyMs?: number;
        configured: boolean;
        planId?: string;
        severity: string;
      };
      brevo: {
        transport: "mock" | "brevo";
        configured: boolean;
        planType?: string;
        creditsRemaining?: number;
        creditsLimit?: number;
        relayEnabled?: boolean;
        sentLast24h?: number;
        delivered24h?: number;
        bounces24h?: number;
        complaints24h?: number;
        blocked24h?: number;
        sentLast30d?: number;
        domainAuthenticated?: boolean;
        domainVerified?: boolean;
        helloSenderActive?: boolean;
        keyKind?: "api" | "smtp" | "missing" | "unknown";
        lastPolledAt?: string;
        error?: string;
        severity: string;
      };
      emailAnalytics: Awaited<
        ReturnType<typeof consoleApi.getMessageAnalytics>
      >;
      outboundPaused: boolean;
      otpLimits: { perHour: number; perDay: number };
      otpSendsLast24h: number;
      overview?: {
        status: "healthy" | "watch" | "strained" | "action";
        headline: string;
        summary: string;
        findings: {
          provider: string;
          kind: string;
          status: "watch" | "strained" | "action";
          text: string;
          recommendation: string;
        }[];
      };
      thresholds: {
        ratioWarnPct: number;
        ratioHighPct: number;
        ratioCriticalPct: number;
        brevo: { bounceWarnPct: number; bounceMinSent: number };
        neon: { latencyWarnMs: number; latencyHighMs: number };
        ecs: { cpuWarn: number; cpuHigh: number; cpuCritical: number };
        alb: { p95WarnMs: number; fiveXxHigh: number; fiveXxCritical: number };
        cloudfront: { errorWarnPct: number; errorCriticalPct: number };
      };
      commerce: {
        razorpay: {
          payments24h: number;
          capturedPaise24h: number;
          failed24h: number;
          refunds24h: number;
          series: {
            date: string;
            payments?: number;
            capturedPaise?: number;
            failed?: number;
            refunds?: number;
          }[];
        };
        delhivery: {
          created24h: number;
          labelledOpen: number;
          inTransit: number;
          delivered24h: number;
          failed24h: number;
          series: {
            date: string;
            shipments?: number;
            delivered?: number;
          }[];
        };
      };
    }>(`/admin/providers/status${q}`);
  },
  setOutboundPaused: (paused: boolean) =>
    api<{ outboundPaused: boolean }>("/admin/providers/outbound-pause", {
      method: "POST",
      body: JSON.stringify({ paused }),
    }),
  updateProviderRuntime: (body: {
    payments?: { mode?: "disabled" | "test" | "live"; enabled?: boolean };
    shipping?: { mode?: "simulator" | "staging" | "live"; enabled?: boolean };
    email?: { mode?: "paused" | "sandbox" | "live"; enabled?: boolean };
    auth?: { mode?: "test" | "live"; enabled?: boolean };
    reason?: string;
  }) =>
    api<Awaited<ReturnType<typeof consoleApi.getProvidersStatus>>["runtime"]>(
      "/admin/providers/runtime",
      { method: "PATCH", body: JSON.stringify(body) },
    ),
  refreshProviders: (range?: string) => {
    const q = range ? `?range=${encodeURIComponent(range)}` : "";
    return api<Awaited<ReturnType<typeof consoleApi.getProvidersStatus>>>(
      `/admin/providers/refresh${q}`,
      { method: "POST" },
    );
  },
  getProvidersHistory: (limit = 24) =>
    api<{
      points: {
        polledAt: string;
        brevoSent24h?: number;
        brevoCredits?: number;
        brevoBounces24h?: number;
        neonCompute?: number;
        neonStorage?: number;
        neonTransfer?: number;
        neonLatencyMs?: number;
        ecsCpu?: number;
        ecsMem?: number;
        ecsP95?: number;
        albRequests?: number;
        alb5xx?: number;
        albP95?: number;
        s3Requests?: number;
        s3SizeBytes?: number;
        cognitoSignIn?: number;
        cognitoStaffSignIn?: number;
        cognitoCustomerSignIn?: number;
        cognitoStaffRefresh?: number;
        cognitoCustomerRefresh?: number;
        cfRequests?: number;
        cfErrorPct?: number;
        cfApiRequests?: number;
        cfMediaRequests?: number;
        cfApiErrorPct?: number;
        cfMediaErrorPct?: number;
        apiStaffReq?: number;
        apiCustomerReq?: number;
        apiPublicReq?: number;
        emailCatOrders?: number;
        emailCatAuth?: number;
        emailCatSupport?: number;
        emailCatAnnouncements?: number;
        emailCatCatalog?: number;
        s3ByPrefix?: { prefix: string; bytes: number; objects: number }[];
      }[];
      commerce: {
        razorpay: {
          date: string;
          payments?: number;
          capturedPaise?: number;
          failed?: number;
          refunds?: number;
        }[];
        delhivery: {
          date: string;
          shipments?: number;
          delivered?: number;
        }[];
      };
    }>(`/admin/providers/history?limit=${encodeURIComponent(String(limit))}`),
  getInfraThresholds: () =>
    api<{
      ratioWarnPct: number;
      ratioHighPct: number;
      ratioCriticalPct: number;
      brevo: { bounceWarnPct: number; bounceMinSent: number };
      neon: { latencyWarnMs: number; latencyHighMs: number };
      ecs: { cpuWarn: number; cpuHigh: number; cpuCritical: number };
      alb: { p95WarnMs: number; fiveXxHigh: number; fiveXxCritical: number };
      cloudfront: { errorWarnPct: number; errorCriticalPct: number };
    }>("/admin/providers/thresholds"),
  updateInfraThresholds: (body: Record<string, unknown>) =>
    api<{
      ratioWarnPct: number;
      ratioHighPct: number;
      ratioCriticalPct: number;
      brevo: { bounceWarnPct: number; bounceMinSent: number };
      neon: { latencyWarnMs: number; latencyHighMs: number };
      ecs: { cpuWarn: number; cpuHigh: number; cpuCritical: number };
      alb: { p95WarnMs: number; fiveXxHigh: number; fiveXxCritical: number };
      cloudfront: { errorWarnPct: number; errorCriticalPct: number };
    }>("/admin/providers/thresholds", { method: "PATCH", json: body }),
  getProviderLogs: (params?: {
    limit?: number;
    category?: string;
    event?: string;
    outcome?: string;
    channel?: string;
  }) => {
    const q = new URLSearchParams();
    if (params?.limit) q.set("limit", String(params.limit));
    if (params?.category) q.set("category", params.category);
    if (params?.event) q.set("event", params.event);
    if (params?.outcome) q.set("outcome", params.outcome);
    if (params?.channel) q.set("channel", params.channel);
    const qs = q.toString();
    return api<
      {
        id: string;
        category: string;
        event: string;
        channel: string;
        outcome: string;
        toEmailMasked: string;
        subject: string | null;
        error: string | null;
        createdAt: string;
      }[]
    >(`/admin/providers/logs${qs ? `?${qs}` : ""}`);
  },

  listCoupons: () =>
    api<
      {
        id: string;
        code: string;
        label: string | null;
        type: "PERCENT" | "FIXED";
        value: number;
        usedCount: number;
        usageLimit: number | null;
        active: boolean;
        autoApply: boolean;
        minSubtotalPaise: number;
        startsAt: string | null;
        endsAt: string | null;
        appliesTo?: "ALL" | "COLLECTION" | "PRODUCTS" | "CUSTOMERS";
        targetIds?: string[];
      }[]
    >("/admin/promotions/coupons"),
  createCoupon: (body: Record<string, unknown>) =>
    api<{
      id: string;
      code: string;
      label: string | null;
      type: "PERCENT" | "FIXED";
      value: number;
      usedCount: number;
      usageLimit: number | null;
      active: boolean;
      autoApply: boolean;
      minSubtotalPaise: number;
      startsAt: string | null;
      endsAt: string | null;
      appliesTo?: "ALL" | "COLLECTION" | "PRODUCTS" | "CUSTOMERS";
      targetIds?: string[];
      marketId?: string | null;
    }>("/admin/promotions/coupons", { method: "POST", json: body }),
  updateCoupon: (id: string, body: Record<string, unknown>) =>
    api(`/admin/promotions/coupons/${id}`, { method: "PATCH", json: body }),

  listBanners: (all?: boolean) =>
    api<
      {
        id: string;
        title: string;
        subtitle: string | null;
        imageUrl: string;
        ctaLabel: string | null;
        ctaHref: string | null;
        sortOrder: number;
        active: boolean;
        linkKind: "SALE" | "COUPON" | null;
        linkId: string | null;
      }[]
    >(`/admin/promotions/banners${all ? "?all=1" : ""}`),
  createBanner: (body: Record<string, unknown>) =>
    api("/admin/promotions/banners", { method: "POST", json: body }),
  updateBanner: (id: string, body: Record<string, unknown>) =>
    api(`/admin/promotions/banners/${id}`, { method: "PATCH", json: body }),
  deleteBanner: (id: string) =>
    api(`/admin/promotions/banners/${id}`, { method: "DELETE" }),

  listSales: () =>
    api<
      {
        id: string;
        name: string;
        label: string | null;
        scope: "ALL" | "COLLECTION" | "CATEGORY" | "OCCASION";
        target: string | null;
        percentOff: number;
        active: boolean;
        startsAt: string | null;
        endsAt: string | null;
      }[]
    >("/admin/promotions/sales"),
  createSale: (body: Record<string, unknown>) =>
    api("/admin/promotions/sales", { method: "POST", json: body }),
  updateSale: (id: string, body: Record<string, unknown>) =>
    api(`/admin/promotions/sales/${id}`, { method: "PATCH", json: body }),
  deleteSale: (id: string) =>
    api(`/admin/promotions/sales/${id}`, { method: "DELETE" }),

  listCustomers: (params?: {
    q?: string;
    page?: number;
    pageSize?: number;
    sort?: string;
  }) => {
    const qs = new URLSearchParams();
    if (params?.q) qs.set("q", params.q);
    if (params?.page) qs.set("page", String(params.page));
    if (params?.pageSize) qs.set("pageSize", String(params.pageSize));
    if (params?.sort) qs.set("sort", params.sort);
    const q = qs.toString();
    return api<
      Paginated<{
        email: string;
        name: string | null;
        phone: string | null;
        city: string | null;
        orders: number;
        spentPaise: number;
        lastOrderAt: string | null;
        userId: string | null;
        registered: boolean;
        emailVerified: boolean;
        announceEmailOptIn: boolean | null;
        source: "account" | "order_only" | "both";
      }>
    >(`/admin/customers${q ? `?${q}` : ""}`);
  },
  getCustomer: (email: string) =>
    api<{
      email: string;
      name: string | null;
      verifiedEmail: string | null;
      phone: string | null;
      announceEmailOptIn: boolean | null;
      otpQuota?: {
        usedHour: number;
        usedDay: number;
        maxHour: number;
        maxDay: number;
        remainingHour: number;
        remainingDay: number;
      } | null;
      orderCount: number;
      spentPaise: number;
      addresses?: {
        id: string;
        fullName: string;
        phone: string;
        line1: string;
        line2: string | null;
        city: string;
        state: string;
        pincode: string;
        countryCode: string;
        type: string;
        isDefault: boolean;
      }[];
      orders: {
        id: string;
        orderNumber: string;
        status: string;
        totalPaise: number;
        createdAt: string;
      }[];
      notes: {
        id: string;
        note: string;
        createdAt: string;
        createdBy: string | null;
      }[];
    }>(`/admin/customers/${encodeURIComponent(email)}`),
  addCustomerNote: (email: string, note: string) =>
    api(`/admin/customers/${encodeURIComponent(email)}/notes`, {
      method: "POST",
      json: { note },
    }),
  resetCustomerOtp: (email: string) =>
    api<{
      usedHour: number;
      usedDay: number;
      maxHour: number;
      maxDay: number;
      remainingHour: number;
      remainingDay: number;
    }>(`/admin/customers/${encodeURIComponent(email)}/otp-reset`, {
      method: "POST",
    }),

  listContent: () =>
    api<{ id: string; key: string; value: string }[]>("/admin/content"),
  upsertContent: (key: string, value: string) =>
    api("/admin/content", { method: "PUT", json: { key, value } }),
  bulkUpsertContent: (entries: { key: string; value: string }[]) =>
    api("/admin/content/bulk", { method: "PUT", json: { entries } }),

  listCollections: () => api<ApiCollection[]>("/admin/collections"),
  getCollection: (id: string) => api<ApiCollection>(`/admin/collections/${id}`),
  createCollection: (body: CollectionWriteBody) =>
    api<ApiCollection>("/admin/collections", { method: "POST", json: body }),
  updateCollection: (id: string, body: Partial<CollectionWriteBody>) =>
    api<ApiCollection>(`/admin/collections/${id}`, {
      method: "PATCH",
      json: body,
    }),
  deleteCollection: (id: string) =>
    api<{ ok: boolean }>(`/admin/collections/${id}`, { method: "DELETE" }),

  beginCollectionEditSession: (id: string) =>
    api<{
      id: string;
      editToken: string | null;
      editTokenAt: string | null;
      hasPendingDraft: boolean;
    }>(`/admin/collections/${id}/edit-session`, { method: "POST" }),
  saveCollectionDraft: (id: string, body: Record<string, unknown>) =>
    api<ApiCollection>(`/admin/collections/${id}/draft`, {
      method: "POST",
      json: body,
    }),
  republishCollection: (
    id: string,
    body?: { status?: CollectionStatus; publishAt?: string | null },
  ) =>
    api<ApiCollection>(`/admin/collections/${id}/republish`, {
      method: "POST",
      json: body || {},
    }),
  clearCollectionEdit: (id: string) =>
    api<ApiCollection>(`/admin/collections/${id}/clear-edit`, {
      method: "POST",
    }),
  importCollectionProductsCsv: (id: string, csv: string) =>
    api<{
      created: number;
      productIds: string[];
      missingImages: { id: string; name: string; slug: string }[];
      errors: { row: number; message: string }[];
    }>(`/admin/collections/${id}/products/import-csv`, {
      method: "POST",
      json: { csv },
    }),

  listModels: () => api<ApiModelProfile[]>("/admin/models"),
  createModel: (body: {
    name: string;
    imageUrl?: string | null;
    heightCm?: number | null;
    heightLabel?: string | null;
    customFieldsJson?: { key: string; value: string }[] | null;
    contactEmail?: string | null;
    contactPhone?: string | null;
  }) => api<ApiModelProfile>("/admin/models", { method: "POST", json: body }),
  updateModel: (
    id: string,
    body: {
      name?: string;
      imageUrl?: string | null;
      heightCm?: number | null;
      heightLabel?: string | null;
      customFieldsJson?: { key: string; value: string }[] | null;
      contactEmail?: string | null;
      contactPhone?: string | null;
    },
  ) =>
    api<ApiModelProfile>(`/admin/models/${id}`, {
      method: "PATCH",
      json: body,
    }),
  deleteModel: (id: string) =>
    api<{ ok: boolean }>(`/admin/models/${id}`, { method: "DELETE" }),

  listMetaobjectDefinitions: (all?: boolean) =>
    api<ApiMetaobjectDefinition[]>(
      `/admin/catalog/metaobject-definitions${all ? "?all=1" : ""}`,
    ),
  ensureMetaobjectDefinitions: () =>
    api<ApiMetaobjectDefinition[]>(
      "/admin/catalog/metaobject-definitions/ensure",
      { method: "POST" },
    ),
  createMetaobjectDefinition: (body: {
    type: string;
    label: string;
    fieldSchema?: unknown;
    sortOrder?: number;
    active?: boolean;
    facetKey?: string | null;
  }) =>
    api<ApiMetaobjectDefinition>("/admin/catalog/metaobject-definitions", {
      method: "POST",
      json: body,
    }),
  updateMetaobjectDefinition: (
    id: string,
    body: Partial<{
      label: string;
      fieldSchema: unknown;
      sortOrder: number;
      active: boolean;
      facetKey: string | null;
    }>,
  ) =>
    api<ApiMetaobjectDefinition>(
      `/admin/catalog/metaobject-definitions/${id}`,
      { method: "PATCH", json: body },
    ),
  listMetaobjects: (opts?: {
    definitionId?: string;
    type?: string;
    all?: boolean;
  }) => {
    const sp = new URLSearchParams();
    if (opts?.definitionId) sp.set("definitionId", opts.definitionId);
    if (opts?.type) sp.set("type", opts.type);
    if (opts?.all) sp.set("all", "1");
    const q = sp.toString();
    return api<ApiMetaobject[]>(
      `/admin/catalog/metaobjects${q ? `?${q}` : ""}`,
    );
  },
  createMetaobject: (body: {
    definitionId: string;
    handle: string;
    title: string;
    fieldsJson?: unknown;
    imageUrl?: string | null;
    sortOrder?: number;
    active?: boolean;
  }) =>
    api<ApiMetaobject>("/admin/catalog/metaobjects", {
      method: "POST",
      json: body,
    }),
  updateMetaobject: (
    id: string,
    body: Partial<{
      handle: string;
      title: string;
      fieldsJson: unknown;
      imageUrl: string | null;
      sortOrder: number;
      active: boolean;
    }>,
  ) =>
    api<ApiMetaobject>(`/admin/catalog/metaobjects/${id}`, {
      method: "PATCH",
      json: body,
    }),
  deleteMetaobject: (id: string) =>
    api<{ ok: boolean }>(`/admin/catalog/metaobjects/${id}`, {
      method: "DELETE",
    }),

  listBadges: () => api<ApiBadgeDef[]>("/admin/badges"),
  createBadge: (body: {
    label: string;
    slug?: string;
    iconUrl?: string | null;
    sortOrder?: number;
    active?: boolean;
  }) => api<ApiBadgeDef>("/admin/badges", { method: "POST", json: body }),
  updateBadge: (
    id: string,
    body: {
      label?: string;
      slug?: string;
      iconUrl?: string | null;
      sortOrder?: number;
      active?: boolean;
    },
  ) => api<ApiBadgeDef>(`/admin/badges/${id}`, { method: "PATCH", json: body }),
  deleteBadge: (id: string) =>
    api<{ ok: boolean }>(`/admin/badges/${id}`, { method: "DELETE" }),

  listDemand: () => api<ApiProductInterest[]>("/admin/demand"),

  demandSummary: (params?: {
    collectionId?: string;
    sort?: "interest" | "revenue" | "recent";
    q?: string;
  }) => {
    const qs = new URLSearchParams();
    if (params?.collectionId) qs.set("collectionId", params.collectionId);
    if (params?.sort) qs.set("sort", params.sort);
    if (params?.q) qs.set("q", params.q);
    const q = qs.toString();
    return api<{ items: ApiDemandSummaryRow[] }>(
      `/admin/demand/summary${q ? `?${q}` : ""}`,
    );
  },

  getSettings: () =>
    api<{
      id: string;
      storeName?: string | null;
      supportEmail: string | null;
      supportPhone: string | null;
      gstin: string | null;
      freeShippingMinPaise: number;
      flatShippingPaise: number;
      announcement: string | null;
      defaultCourier: string;
      returnWindowDays: number;
      returnShipBackDays: number;
      legalEntityName: string | null;
      registeredAddress: string | null;
      pan: string | null;
      grievanceOfficerName: string | null;
      grievanceOfficerDesignation: string | null;
      grievanceOfficerEmail: string | null;
      grievanceOfficerPhone: string | null;
      paymentMethods?: string | null;
      brandAccent?: string | null;
      brandBackground?: string | null;
      aboutBody?: string | null;
      navJson?: unknown;
      maintenanceMode?: boolean;
      checkoutPaused?: boolean;
      awbPaused?: boolean;
      showInterestEnabled?: boolean;
      reviewsEnabled?: boolean;
      cookieBannerEnabled?: boolean;
      backupMarketId?: string | null;
      backupMarket?: { id: string; handle: string; name: string } | null;
      invoiceNextSeq?: number;
    }>("/admin/settings"),
  getStorefrontBootstrap: () =>
    api<{
      reviewsEnabled?: boolean;
      showInterestEnabled?: boolean;
      cookieBannerEnabled?: boolean;
    }>("/storefront/bootstrap"),
  updateSettings: (body: Record<string, unknown>) =>
    api("/admin/settings", { method: "PATCH", json: body }),

  listSupportTickets: (params?: {
    type?: string;
    status?: string;
    statusIn?: string;
    category?: string;
    q?: string;
    page?: number;
    pageSize?: number;
    marketId?: string;
    dateFrom?: string;
    dateTo?: string;
    refundSource?: string;
  }) => {
    const qs = new URLSearchParams();
    if (params?.type) qs.set("type", params.type);
    if (params?.status) qs.set("status", params.status);
    if (params?.statusIn) qs.set("statusIn", params.statusIn);
    if (params?.category) qs.set("category", params.category);
    if (params?.q) qs.set("q", params.q);
    if (params?.page) qs.set("page", String(params.page));
    if (params?.pageSize) qs.set("pageSize", String(params.pageSize));
    if (params?.marketId) qs.set("marketId", params.marketId);
    if (params?.dateFrom) qs.set("dateFrom", params.dateFrom);
    if (params?.dateTo) qs.set("dateTo", params.dateTo);
    if (params?.refundSource) qs.set("refundSource", params.refundSource);
    const q = qs.toString();
    return api<{
      total: number;
      page: number;
      pageSize: number;
      statusCounts?: Record<string, number>;
      items: SupportTicketAdmin[];
    }>(`/admin/support/tickets${q ? `?${q}` : ""}`);
  },
  getSupportTicket: (id: string) =>
    api<SupportTicketAdmin>(`/admin/support/tickets/${id}`),
  confirmCancelTicket: (id: string) =>
    api<SupportTicketAdmin>(`/admin/support/tickets/${id}/confirm-cancel`, {
      method: "POST",
      json: {},
    }),
  replySupportTicket: (
    id: string,
    body: string,
    opts?: {
      attachments?: {
        name: string;
        contentType: string;
        dataUrl: string;
      }[];
      sendEmail?: boolean;
    },
  ) =>
    api<SupportTicketAdmin>(`/admin/support/tickets/${id}/reply`, {
      method: "POST",
      json: {
        body,
        attachments: opts?.attachments,
        sendEmail: opts?.sendEmail !== false,
      },
    }),
  updateSupportTicketStatus: (
    id: string,
    body: { status: string; note?: string },
  ) =>
    api<SupportTicketAdmin>(`/admin/support/tickets/${id}/status`, {
      method: "PATCH",
      json: body,
    }),
  approveReturn: (id: string) =>
    api<SupportTicketAdmin>(`/admin/support/tickets/${id}/approve-return`, {
      method: "POST",
      json: {},
    }),
  rejectSupportTicket: (id: string, reason: string) =>
    api<SupportTicketAdmin>(`/admin/support/tickets/${id}/reject`, {
      method: "POST",
      json: { reason },
    }),
  markReturnReceived: (id: string) =>
    api<SupportTicketAdmin>(`/admin/support/tickets/${id}/mark-received`, {
      method: "POST",
      json: {},
    }),
  issueReturnLabel: (id: string) =>
    api<SupportTicketAdmin>(`/admin/support/tickets/${id}/return-label`, {
      method: "POST",
      json: {},
    }),
  listReviews: (params?: { q?: string; hidden?: boolean; page?: number }) => {
    const qs = new URLSearchParams();
    if (params?.q) qs.set("q", params.q);
    if (typeof params?.hidden === "boolean")
      qs.set("hidden", String(params.hidden));
    if (params?.page) qs.set("page", String(params.page));
    const q = qs.toString();
    return api<{
      items: {
        id: string;
        authorName: string;
        rating: number;
        title: string | null;
        body: string;
        hidden: boolean;
        createdAt: string;
        product: { id: string; name: string; slug: string };
        images?: { id?: string; url: string; alt?: string | null }[];
      }[];
      total: number;
      page: number;
      pageSize: number;
    }>(`/admin/catalog/reviews${q ? `?${q}` : ""}`);
  },
  setReviewHidden: (id: string, hidden: boolean) =>
    api(`/admin/catalog/reviews/${id}`, {
      method: "PATCH",
      json: { hidden },
    }),
  listProductQuestions: (params?: {
    status?: "OPEN" | "ANSWERED" | "REJECTED";
    page?: number;
    pageSize?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params?.status) qs.set("status", params.status);
    if (params?.page) qs.set("page", String(params.page));
    if (params?.pageSize) qs.set("pageSize", String(params.pageSize));
    const q = qs.toString();
    return api<{
      items: ProductQuestionAdmin[];
      total: number;
      page: number;
      pageSize: number;
      totalPages: number;
    }>(`/admin/catalog/product-questions${q ? `?${q}` : ""}`);
  },
  answerProductQuestion: (
    id: string,
    body: {
      body: string;
      attachments?: { name: string; contentType: string; dataUrl: string }[];
    },
  ) =>
    api<ProductQuestionAdmin>(`/admin/catalog/product-questions/${id}/answer`, {
      method: "POST",
      json: body,
    }),
  rejectProductQuestion: (id: string) =>
    api<ProductQuestionAdmin>(`/admin/catalog/product-questions/${id}/reject`, {
      method: "POST",
      json: {},
    }),
  convertProductQuestionToSupport: (id: string, orderNumber: string) =>
    api<{
      ticketId: string;
      ticketNumber: string;
      question: ProductQuestionAdmin;
    }>(`/admin/catalog/product-questions/${id}/convert-to-support`, {
      method: "POST",
      json: { orderNumber },
    }),
  approveRefund: (id: string) =>
    api<SupportTicketAdmin>(`/admin/support/tickets/${id}/approve-refund`, {
      method: "POST",
      json: {},
    }),

  financeOverview: (params?: {
    from?: string;
    to?: string;
    marketId?: string;
  }) => {
    const qs = new URLSearchParams();
    if (params?.from) qs.set("from", params.from);
    if (params?.to) qs.set("to", params.to);
    if (params?.marketId) qs.set("marketId", params.marketId);
    const q = qs.toString();
    return api<FinanceOverview>(`/admin/finance/overview${q ? `?${q}` : ""}`);
  },
  financeMoneyMesh: (params?: {
    from?: string;
    to?: string;
    marketId?: string;
  }) => {
    const qs = new URLSearchParams();
    if (params?.from) qs.set("from", params.from);
    if (params?.to) qs.set("to", params.to);
    if (params?.marketId) qs.set("marketId", params.marketId);
    const q = qs.toString();
    return api<FinanceMoneyMesh>(
      `/admin/finance/money-mesh${q ? `?${q}` : ""}`,
    );
  },
  financePayments: (params?: {
    page?: number;
    pageSize?: number;
    from?: string;
    to?: string;
    marketId?: string;
  }) => {
    const qs = new URLSearchParams();
    if (params?.page) qs.set("page", String(params.page));
    if (params?.pageSize) qs.set("pageSize", String(params.pageSize));
    if (params?.from) qs.set("from", params.from);
    if (params?.to) qs.set("to", params.to);
    if (params?.marketId) qs.set("marketId", params.marketId);
    const q = qs.toString();
    return api<{
      total: number;
      page: number;
      pageSize: number;
      items: FinancePaymentRow[];
    }>(`/admin/finance/payments${q ? `?${q}` : ""}`);
  },
  financeBanks: () =>
    api<
      {
        id: string;
        label: string;
        bankName: string | null;
        accountLast4: string | null;
        ifsc: string | null;
        isPrimary: boolean;
      }[]
    >("/admin/finance/banks"),
  financeUpsertBank: (body: {
    id?: string;
    label: string;
    bankName?: string;
    accountLast4?: string;
    ifsc?: string;
    isPrimary?: boolean;
  }) => api("/admin/finance/banks", { method: "POST", json: body }),
  financeSettlements: (params?: {
    page?: number;
    pageSize?: number;
    from?: string;
    to?: string;
    marketId?: string;
  }) => {
    const qs = new URLSearchParams();
    if (params?.page) qs.set("page", String(params.page));
    if (params?.pageSize) qs.set("pageSize", String(params.pageSize));
    if (params?.from) qs.set("from", params.from);
    if (params?.to) qs.set("to", params.to);
    if (params?.marketId) qs.set("marketId", params.marketId);
    const q = qs.toString();
    return api<{
      available?: boolean;
      reason?: string;
      total: number;
      page?: number;
      pageSize?: number;
      items: {
        id: string;
        razorpaySettlementId: string;
        amountPaise: number;
        feesPaise: number;
        taxPaise: number;
        refundsPaise: number;
        settledAt: string | null;
        utr: string | null;
        matchedAt: string | null;
      }[];
    }>(`/admin/finance/settlements${q ? `?${q}` : ""}`);
  },
  financeSyncSettlements: (params?: { from?: string; to?: string }) => {
    const qs = new URLSearchParams();
    if (params?.from) qs.set("from", params.from);
    if (params?.to) qs.set("to", params.to);
    const q = qs.toString();
    return api<{
      fetched: number;
      upserted: number;
      emptyHint: string | null;
    }>(`/admin/finance/settlements/sync${q ? `?${q}` : ""}`, {
      method: "POST",
      json: {},
    });
  },
  financeUpsertSettlement: (body: {
    razorpaySettlementId: string;
    amountPaise: number;
    feesPaise?: number;
    taxPaise?: number;
    refundsPaise?: number;
    settledAt?: string;
    utr?: string;
    bankAccountId?: string;
    match?: boolean;
    notes?: string;
  }) => api("/admin/finance/settlements", { method: "POST", json: body }),
  financeMatchSettlement: (
    id: string,
    body?: { utr?: string; bankAccountId?: string },
  ) =>
    api(`/admin/finance/settlements/${id}/match`, {
      method: "POST",
      json: body ?? {},
    }),
  financeReport: (params?: {
    from?: string;
    to?: string;
    marketId?: string;
  }) => {
    const qs = new URLSearchParams();
    if (params?.from) qs.set("from", params.from);
    if (params?.to) qs.set("to", params.to);
    if (params?.marketId) qs.set("marketId", params.marketId);
    const q = qs.toString();
    return api<FinanceReport>(`/admin/finance/report${q ? `?${q}` : ""}`);
  },
  financeLedger: (params?: {
    from?: string;
    to?: string;
    direction?: string;
    page?: number;
    pageSize?: number;
    marketId?: string;
  }) => {
    const qs = new URLSearchParams();
    if (params?.from) qs.set("from", params.from);
    if (params?.to) qs.set("to", params.to);
    if (params?.direction) qs.set("direction", params.direction);
    if (params?.page) qs.set("page", String(params.page));
    if (params?.pageSize) qs.set("pageSize", String(params.pageSize));
    if (params?.marketId) qs.set("marketId", params.marketId);
    const q = qs.toString();
    return api<{
      total: number;
      page: number;
      pageSize: number;
      items: FinanceLedgerEntry[];
    }>(`/admin/finance/ledger${q ? `?${q}` : ""}`);
  },
  listExpenses: (params?: {
    status?: string;
    page?: number;
    pageSize?: number;
    from?: string;
    to?: string;
    marketId?: string;
  }) => {
    const qs = new URLSearchParams();
    if (params?.status) qs.set("status", params.status);
    if (params?.page) qs.set("page", String(params.page));
    if (params?.pageSize) qs.set("pageSize", String(params.pageSize));
    if (params?.from) qs.set("from", params.from);
    if (params?.to) qs.set("to", params.to);
    if (params?.marketId) qs.set("marketId", params.marketId);
    const q = qs.toString();
    return api<{
      available?: boolean;
      reason?: string;
      total: number;
      page: number;
      pageSize: number;
      items: FinanceExpense[];
    }>(`/admin/finance/expenses${q ? `?${q}` : ""}`);
  },
  submitExpense: (body: {
    title: string;
    amountPaise: number;
    note?: string;
    category?: string;
    vendorName?: string;
    vendorGstin?: string;
    billNumber?: string;
    billDate?: string;
    taxablePaise?: number;
    cgstPaise?: number;
    sgstPaise?: number;
    igstPaise?: number;
    itcEligible?: boolean;
    billUrl?: string;
  }) =>
    api<FinanceExpense>("/admin/finance/expenses", {
      method: "POST",
      json: body,
    }),
  approveExpense: (id: string) =>
    api<FinanceExpense>(`/admin/finance/expenses/${id}/approve`, {
      method: "POST",
      json: {},
    }),
  rejectExpense: (id: string) =>
    api<FinanceExpense>(`/admin/finance/expenses/${id}/reject`, {
      method: "POST",
      json: {},
    }),

  listAlerts: (params?: {
    cursor?: string;
    take?: number;
    unread?: boolean;
    category?: string;
  }) => {
    const qs = new URLSearchParams();
    if (params?.cursor) qs.set("cursor", params.cursor);
    if (params?.take) qs.set("take", String(params.take));
    if (params?.unread) qs.set("unread", "1");
    if (params?.category) qs.set("category", params.category);
    const q = qs.toString();
    return api<OpsAlertListResponse>(`/admin/alerts${q ? `?${q}` : ""}`);
  },
  markAlertRead: (id: string) =>
    api(`/admin/alerts/${id}/read`, { method: "POST", json: {} }),
  markAllAlertsRead: () =>
    api("/admin/alerts/read-all", { method: "POST", json: {} }),

  iamPermissions: () =>
    api<{ key: string; label: string; group: string }[]>(
      "/admin/iam/permissions",
    ),
  iamRoles: () =>
    api<
      {
        id: string;
        name: string;
        description: string | null;
        isSystem: boolean;
        permissions: unknown;
        _count?: { users: number };
      }[]
    >("/admin/iam/roles"),
  createIamRole: (body: {
    name: string;
    description?: string;
    permissions: string[];
  }) => api("/admin/iam/roles", { method: "POST", json: body }),
  updateIamRole: (
    id: string,
    body: { name?: string; description?: string; permissions?: string[] },
  ) => api(`/admin/iam/roles/${id}`, { method: "PATCH", json: body }),
  deleteIamRole: (id: string) =>
    api(`/admin/iam/roles/${id}`, { method: "DELETE" }),
  iamUsers: () =>
    api<
      {
        id: string;
        email: string | null;
        name: string | null;
        role: string;
        staffStatus: string;
        consoleRoleId: string | null;
        consoleRole: { id: string; name: string } | null;
      }[]
    >("/admin/iam/users"),
  updateIamUser: (
    id: string,
    body: {
      role?: string;
      consoleRoleId?: string | null;
      staffStatus?: string;
    },
  ) => api(`/admin/iam/users/${id}`, { method: "PATCH", json: body }),
  inviteIamUser: (body: {
    email: string;
    name?: string;
    consoleRoleId: string;
  }) =>
    api<{ cognitoInvited?: boolean }>("/admin/iam/users", {
      method: "POST",
      json: body,
    }),
  updateMe: (body: { name: string }) =>
    api<{ name: string }>("/admin/me", { method: "PATCH", json: body }),
  listAudit: () =>
    api<
      {
        id: string;
        actorEmail: string | null;
        action: string;
        entity: string;
        entityId: string | null;
        createdAt: string;
      }[]
    >("/admin/audit"),

  getPaymentsStatus: () =>
    api<{
      configured: boolean;
      paymentsDisabled: boolean;
      mode: "test" | "live" | null;
      keyIdPrefix: string | null;
      maskedKeyId: string | null;
      webhookSecretConfigured: boolean;
    }>("/admin/payments/status"),

  getShippingStatus: () =>
    api<{
      provider: string;
      delhiveryTokenConfigured: boolean;
      baseUrl: string | null;
      pickupOverrideName?: string | null;
      originPinOverride?: string | null;
    }>("/admin/shipping/status"),

  testShippingPincode: (pincode: string) =>
    api<{ serviceable: boolean; message?: string }>(
      "/admin/shipping/test-pincode",
      { method: "POST", json: { pincode } },
    ),

  downloadOrderInvoice: async (
    orderId: string,
    opts?: { orderNumber?: string },
  ) => {
    const res = await fetch(`${getApiUrl()}/admin/orders/${orderId}/invoice`, {
      ...API_CREDENTIALS,
      headers: authHeaders(),
    });
    if (!res.ok) await parseApiError(res);
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    const safe = (s: string) =>
      s.replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "") || "order";
    const fallback = opts?.orderNumber
      ? `YYEKAH-${safe(opts.orderNumber)}-Invoice.pdf`
      : "YYEKAH-Invoice.pdf";
    a.download = filenameFromDisposition(
      res.headers.get("content-disposition"),
      fallback,
    );
    a.click();
    URL.revokeObjectURL(url);
  },

  /** Print GST invoice — A4 (default) or 80mm thermal. */
  printOrderInvoice: async (
    orderId: string,
    opts?: { orderNumber?: string; paper?: "a4" | "thermal" },
  ) => {
    const doFetch = () =>
      fetch(
        `${getApiUrl()}/admin/orders/${orderId}/invoice-print?paper=${opts?.paper === "thermal" ? "thermal" : "a4"}`,
        {
          ...API_CREDENTIALS,
          headers: authHeaders(),
        },
      );
    let res = await doFetch();
    if (res.status === 401) {
      const refreshed = await refreshConsoleSession();
      if (refreshed) res = await doFetch();
    }
    if (!res.ok) await parseApiError(res);
    const html = await res.text();
    if (!html.trim()) {
      throw new Error("Invoice was empty");
    }
    const invoiceName = opts?.orderNumber
      ? `YYEKAH-${opts.orderNumber}-Invoice${opts?.paper === "thermal" ? "-Thermal" : ""}`
      : opts?.paper === "thermal"
        ? "YYEKAH-Invoice-Thermal"
        : "YYEKAH-Invoice";
    await printHtmlInFrame(html, invoiceName);
  },

  listMarketsAdmin: () => api<ApiMarket[]>("/admin/markets"),
  getMarketAdmin: (id: string) => api<ApiMarket>(`/admin/markets/${id}`),
  createMarket: (body: Partial<ApiMarket>) =>
    api<ApiMarket>("/admin/markets", { method: "POST", json: body }),
  updateMarket: (
    id: string,
    body: Partial<Omit<ApiMarket, "commercePolicy">> & {
      commercePolicy?: Partial<ApiMarketCommercePolicy> & {
        freeReturnReasons?: string[];
      };
    },
  ) => api<ApiMarket>(`/admin/markets/${id}`, { method: "PATCH", json: body }),
  deleteMarket: (id: string) =>
    api<{ ok: boolean }>(`/admin/markets/${id}`, { method: "DELETE" }),

  createShippingProfile: (marketId: string, body: { name: string }) =>
    api<ApiShippingProfile>(`/admin/markets/${marketId}/shipping-profiles`, {
      method: "POST",
      json: body,
    }),
  createShippingZone: (
    profileId: string,
    body: { name: string; countryCodes: string[] },
  ) =>
    api(`/admin/markets/shipping-profiles/${profileId}/zones`, {
      method: "POST",
      json: body,
    }),
  createShippingRate: (
    zoneId: string,
    body: { name: string; priceMinor: number; type?: string },
  ) =>
    api(`/admin/markets/shipping-zones/${zoneId}/rates`, {
      method: "POST",
      json: body,
    }),
  updateShippingProfile: (profileId: string, body: { name?: string }) =>
    api(`/admin/markets/shipping-profiles/${profileId}`, {
      method: "PATCH",
      json: body,
    }),
  deleteShippingProfile: (profileId: string) =>
    api(`/admin/markets/shipping-profiles/${profileId}`, { method: "DELETE" }),
  updateShippingZone: (
    zoneId: string,
    body: { name?: string; countryCodes?: string[] },
  ) =>
    api(`/admin/markets/shipping-zones/${zoneId}`, {
      method: "PATCH",
      json: body,
    }),
  deleteShippingZone: (zoneId: string) =>
    api(`/admin/markets/shipping-zones/${zoneId}`, { method: "DELETE" }),
  updateShippingRate: (
    rateId: string,
    body: { name?: string; priceMinor?: number; type?: string },
  ) =>
    api(`/admin/markets/shipping-rates/${rateId}`, {
      method: "PATCH",
      json: body,
    }),
  deleteShippingRate: (rateId: string) =>
    api(`/admin/markets/shipping-rates/${rateId}`, { method: "DELETE" }),

  listMarketsPublic: () => api<ApiMarketPublic[]>("/markets"),
};

export type ApiMarketPublic = {
  handle: string;
  name: string;
  currencyCode: string;
  countryCodes: string[];
  isPrimary: boolean;
};

export type ApiMarketCommercePolicy = {
  id?: string;
  marketId?: string;
  cancelUntilStatus: string;
  cancelRefundMode?: string;
  autoRefundMaxMinor?: number | null;
  returnsEnabled: boolean;
  returnWindowDays: number;
  returnShipBackDays: number;
  reverseMode: "RVP" | "SELF_SHIP" | "DISABLED" | string;
  reversePickupFeeMinor: number;
  /** Prisma field name when returned raw from adminGet */
  freeReturnReasonsJson?: string[] | unknown;
  freeReturnReasons?: string[];
  refundOriginalShippingOnFullReturn?: boolean;
  refundDuties?: boolean;
  rvpQcEnabled: boolean;
  exchangePreferred?: boolean;
  restockingFeeMinor?: number;
  serialReturnerWindowDays?: number | null;
  serialReturnerFeeBumpMinor?: number;
  updatedAt?: string;
};

export type ApiMarket = {
  id: string;
  name: string;
  handle: string;
  status: "ACTIVE" | "INACTIVE";
  isPrimary: boolean;
  currencyCode: string;
  countryCodes: string[];
  pricing?: {
    strategy: string;
    fixedRate?: number | null;
    priceAdjustmentPercent?: number;
    roundingRule?: string;
  };
  tax?: {
    taxInclusive: boolean;
    ratePercent: number;
    dutiesAtDelivery: boolean;
  };
  delivery?: {
    freeShippingMinMinor: number | null;
    flatShippingMinor: number;
  };
  commercePolicy?: ApiMarketCommercePolicy | null;
  shippingProfiles?: ApiShippingProfile[];
  _count?: {
    shippingProfiles?: number;
    productPrices?: number;
    orders?: number;
  };
  createdAt?: string;
  updatedAt?: string;
};

export type ApiShippingProfile = {
  id: string;
  name: string;
  zones: {
    id: string;
    name: string;
    countryCodes: string[];
    rates: {
      id: string;
      name: string;
      type: string;
      priceMinor: number;
    }[];
  }[];
};

export type CollectionStatus = "DRAFT" | "SCHEDULED" | "LIVE" | "ARCHIVED";

export type CollectionSectionType =
  | "hero"
  | "editorial"
  | "lookbook_grid"
  | "lookbook"
  | "craft_story"
  | "craft_notes"
  | "product_rail"
  | "quote"
  | "video"
  | "reels"
  | "stories"
  | "divider"
  | "values"
  | "photoshoot"
  | "overview"
  | "spotlight"
  | "cta_band"
  | "other_collections";

export type CollectionCraftCard = {
  imageUrl?: string;
  videoUrl?: string;
  title?: string;
  body?: string;
  /** Optional PDP this frame should open. */
  productId?: string;
};

export type CollectionTextSlide = {
  heading?: string;
  body?: string;
};

export type CollectionGradientSides = {
  top?: boolean;
  bottom?: boolean;
  left?: boolean;
  right?: boolean;
  intensity?: number;
};

export type CollectionReveal =
  "fade-up" | "fade-down" | "fade-left" | "fade-right" | "fade" | "none";

export type CollectionSection = {
  type: CollectionSectionType | string;
  /** Stable template section key (hero, photoshoot, …). */
  key?: string;
  /** Show/hide without deleting content. */
  visible?: boolean;
  title?: string;
  body?: string;
  imageUrl?: string;
  /** Phone crop override (hero / lookbook). */
  mobileImageUrl?: string;
  /** Layout — Shopify-like light controls */
  height?: "full" | "tall" | "medium" | "short" | "auto";
  /** Viewport height as % of screen (hero / tall bands). */
  viewportHeightPct?: number;
  aspect?: "full" | "21/9" | "16/9" | "9/16" | "4/5" | "3/4" | "1/1" | "auto";
  orientation?: "image-left" | "image-right" | "stack" | "overlay";
  /** Named layout preset — aspect/orientation/align come from the preset. */
  preset?: string;
  width?: "full" | "contained" | "narrow";
  align?: "left" | "center" | "right";
  /** Overlay content placement on image bands. */
  contentPosition?:
    | "left"
    | "center"
    | "right"
    | "top-left"
    | "top-center"
    | "top-right"
    | "bottom-left"
    | "bottom-center"
    | "bottom-right"
    | string;
  imageFit?: "cover" | "contain" | string;
  imagePosition?: "center" | "top" | "bottom" | "left" | "right" | string;
  videoUrl?: string;
  mobileVideoUrl?: string;
  galleryUrls?: string[];
  gradientSides?: CollectionGradientSides;
  cards?: CollectionCraftCard[];
  textSlides?: CollectionTextSlide[];
  copyMode?: "single" | "perImage" | string;
  craftMode?: "auto" | "manual" | string;
  titleMode?: "text" | "image" | "none";
  titleImageUrl?: string;
  titleInImage?: boolean;
  ctaLabel?: string;
  ctaHref?: string;
  /** Multiple CTAs (hero / closing band). */
  buttons?: { label: string; href: string }[];
  /** Ordered product ids for product_rail / photoshoot / spotlight. */
  productIds?: string[];
  /** Enter animation for the whole section wrapper. */
  reveal?: CollectionReveal | string;
  /** Text enter animation (defaults to section reveal). */
  revealText?: CollectionReveal | string;
  /** Image/media enter animation (defaults to section reveal). */
  revealMedia?: CollectionReveal | string;
  [key: string]: unknown;
};

export type CollectionLook = {
  accent?: string;
  background?: string;
  typography?: string;
  ctaLabel?: string;
  badgeStrip?: string;
  /** default (and future template ids) */
  templateId?: string;
  /** Ordered subset for carousels / featured pair. */
  featuredProductIds?: string[];
  /** When featured on home: show auto announcement bar line. */
  announcementEnabled?: boolean;
  /** Optional override for the featured announcement text. */
  announcementText?: string;
  [key: string]: unknown;
};

export type ApiCollection = {
  id: string;
  slug: string;
  title: string;
  subtitle: string | null;
  status: CollectionStatus;
  periodCode: string | null;
  previewPath: string | null;
  editToken: string | null;
  editTokenAt: string | null;
  draftJson: Record<string, unknown> | null;
  publishAt: string | null;
  startsAt: string | null;
  endsAt: string | null;
  featuredOnHome: boolean;
  coverImageUrl: string | null;
  heroImageUrl: string | null;
  mobileHeroImageUrl?: string | null;
  sectionsJson: CollectionSection[] | unknown;
  lookJson: CollectionLook | unknown;
  navLabel: string | null;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
  products: {
    id: string;
    productId: string;
    sortOrder: number;
    product: {
      id: string;
      name: string;
      slug: string;
      status: string;
      pricePaise: number;
      images: { url: string }[];
    };
  }[];
};

export type CollectionWriteBody = {
  title: string;
  slug?: string;
  subtitle?: string | null;
  status?: CollectionStatus;
  periodCode?: string | null;
  previewPath?: string | null;
  publishAt?: string | null;
  featuredOnHome?: boolean;
  coverImageUrl?: string | null;
  heroImageUrl?: string | null;
  mobileHeroImageUrl?: string | null;
  sectionsJson?: CollectionSection[] | unknown;
  lookJson?: CollectionLook | unknown;
  navLabel?: string | null;
  sortOrder?: number;
  productIds?: string[];
};

export type ApiModelProfile = {
  id: string;
  name: string;
  imageUrl: string | null;
  description: string | null;
  badgeLabel: string | null;
  presentation?: string | null;
  heightCm?: number | null;
  heightLabel?: string | null;
  profileJson?: Record<string, unknown> | null;
  useGenericAvatar?: boolean;
  customFieldsJson?: { key: string; value: string }[] | null;
  contactEmail?: string | null;
  contactPhone?: string | null;
  createdAt: string;
  updatedAt: string;
  _count?: { products: number };
};

export type ApiMetaobjectDefinition = {
  id: string;
  type: string;
  label: string;
  fieldSchema?: { key: string; label: string; fieldType?: string }[] | null;
  sortOrder: number;
  active: boolean;
  facetKey?: string | null;
  entries?: ApiMetaobject[];
  _count?: { entries: number };
};

export type ApiMetaobject = {
  id: string;
  definitionId: string;
  handle: string;
  title: string;
  fieldsJson?: Record<string, unknown> | null;
  imageUrl?: string | null;
  sortOrder: number;
  active: boolean;
  definition?: ApiMetaobjectDefinition;
};

export type ApiBadgeDef = {
  id: string;
  slug: string;
  label: string;
  iconUrl: string | null;
  sortOrder: number;
  active: boolean;
  createdAt: string;
};

export type ApiDemandSummaryRow = {
  productId: string;
  name: string;
  slug: string;
  heroImage: string | null;
  collectionId: string | null;
  collectionTitle: string | null;
  variantId: string | null;
  sku: string | null;
  size: string | null;
  interestCount: number;
  uniqueEmails: number;
  lastInterestAt: string;
  ordersCount: number;
  unitsSold: number;
  revenuePaise: number;
  onHand: number;
  status: string;
};

export type ApiProductInterest = {
  id: string;
  email: string;
  userId: string | null;
  productId: string;
  variantId: string | null;
  size: string | null;
  collectionId: string | null;
  note: string | null;
  createdAt: string;
  product: {
    id: string;
    name: string;
    slug: string;
    images: { url: string }[];
  };
};

export type ProductQuestionAdmin = {
  id: string;
  productId: string;
  product: { id: string; name: string; slug: string };
  userId?: string | null;
  email: string;
  displayName: string | null;
  body: string;
  status: "OPEN" | "ANSWERED" | "REJECTED";
  attachments: { name: string; contentType: string; dataUrl: string }[] | null;
  createdAt: string;
  updatedAt: string;
  storefrontHref?: string;
  customerOrders?: {
    orderNumber: string;
    status: string;
    createdAt: string;
    totalPaise: number;
  }[];
  answer: {
    id: string;
    body: string;
    attachments:
      { name: string; contentType: string; dataUrl: string }[] | null;
    staffUserId: string | null;
    createdAt: string;
  } | null;
};

export type SupportTicketAdmin = {
  id: string;
  ticketNumber: string;
  type: string;
  category: string;
  returnReason: string | null;
  status: string;
  message: string;
  itemsJson: unknown;
  approvedAt: string | null;
  shipByAt: string | null;
  receivedAt: string | null;
  inspectedAt: string | null;
  disposition: string | null;
  refundAmountPaise: number | null;
  refundBreakup?: {
    packLabel?: string;
    couponCode?: string | null;
    merchandiseGrossPaise?: number;
    discountSharePaise?: number;
    merchandiseNetPaise?: number;
    shippingPaise?: number;
    totalPaise?: number;
    restockingFeePaise?: number;
    reverseFeePaise?: number;
    netRefundPaise?: number;
    refundDuties?: boolean;
  } | null;
  returnLabelAwb?: string | null;
  relatedReturnId: string | null;
  relatedRefundTicket?: {
    id: string;
    ticketNumber: string;
    status: string;
  } | null;
  inwardReceiptId?: string | null;
  razorpayRefundId?: string | null;
  refundSource?:
    | "CANCEL"
    | "RETURN"
    | "PACK_FAIL"
    | "SHORT_PICK"
    | "RTO"
    | "OTHER"
    | string
    | null;
  reverseFeePaise?: number | null;
  rvpStatus?: string | null;
  marketId?: string | null;
  market?: { id: string; name: string; handle: string } | null;
  createdAt: string;
  updatedAt: string;
  mailed?: boolean;
  order: {
    id: string;
    orderNumber: string;
    email: string;
    status: string;
    totalPaise: number;
    presentmentCurrency?: string | null;
    deliveredAt: string | null;
    refundStatus: string;
    refundAmountPaise: number | null;
    items: {
      id: string;
      productName: string;
      size: string;
      quantity: number;
      unitPaise: number;
      imageUrl: string | null;
    }[];
  };
  user: {
    id: string;
    email: string | null;
    name: string | null;
    phone: string | null;
    serialReturner?: boolean;
    returnRequestCount?: number;
  };
  messages: {
    id: string;
    authorKind: string;
    authorUserId: string | null;
    body: string;
    attachmentsJson?:
      { name: string; contentType: string; dataUrl: string }[] | null;
    emailedAt?: string | null;
    createdAt: string;
  }[];
  attachmentsJson?:
    { name: string; contentType: string; dataUrl: string }[] | null;
};

export type FinanceCurrencyBucket = {
  currency: string;
  gmvPaise: number;
  refundPaise: number;
  netPaise: number;
  paidOrderCount?: number;
  invoiceCount?: number;
  refundCount?: number;
};

export type FinanceOverview = {
  marketId?: string | null;
  currency?: string | null;
  mixedCurrencies?: boolean;
  indiaAvailable?: boolean;
  ledgerSumSafe?: boolean;
  inPaise?: number | null;
  outPaise?: number | null;
  netPaise?: number | null;
  currencyBuckets?: FinanceCurrencyBucket[];
  issues?: {
    missingLedgerInCount: number;
    missingLedgerInPaise: number | null;
    missingLedgerIn: {
      id: string;
      orderNumber: string;
      totalPaise: number;
      presentmentCurrency?: string;
      paidAt: string | null;
    }[];
    gmvPaise: number | null;
    gmvVsLedgerInGapPaise: number | null;
    paidOrderCount: number;
  };
};

export type FinanceMoneyMesh = {
  marketId?: string | null;
  currency?: string | null;
  mixedCurrencies?: boolean;
  indiaAvailable?: boolean;
  indiaUnavailableReason?: string | null;
  definitions: Record<string, string>;
  currencyBuckets?: FinanceCurrencyBucket[];
  commerce: {
    currency?: string;
    gmvPaise: number;
    refundPaise: number;
    netPaise: number;
    expensesPaise: number;
    expenseCount: number;
    paidOrderCount: number;
  } | null;
  bank: {
    available?: boolean;
    reason?: string;
    matchedSettlementPaise: number;
    feesPaise: number;
    taxOnFeesPaise: number;
    matchedCount: number;
    unmatchedCount: number;
  };
};

export type FinancePaymentRow = {
  id: string;
  orderNumber: string;
  totalPaise: number;
  paidAt: string | null;
  razorpayPaymentId: string | null;
  refundStatus: string;
  refundAmountPaise: number | null;
  status: string;
  presentmentCurrency?: string | null;
  marketId?: string | null;
};

export type FinanceReport = {
  from: string;
  to: string;
  marketId?: string | null;
  currency?: string | null;
  mixedCurrencies?: boolean;
  indiaAvailable?: boolean;
  indiaUnavailableReason?: string | null;
  definitions?: Record<string, string>;
  cash: FinanceOverview;
  currencyBuckets?: FinanceCurrencyBucket[];
  sales: {
    currency?: string | null;
    invoiceCount: number;
    gmvPaise: number | null;
    refundPaise: number;
    refundCount: number;
    netPaise?: number | null;
    expensePaise: number;
    expenseCount: number;
  };
  series: {
    date: string;
    inPaise: number;
    outPaise: number;
    salesPaise: number;
  }[];
  tax: {
    gstin: string | null;
    pan: string | null;
    sellerState: string;
    sellerStateCode: string;
    invoiceCount: number;
    taxablePaise: number;
    cgstPaise: number;
    sgstPaise: number;
    igstPaise: number;
    taxPaise: number;
    creditNoteTaxablePaise?: number;
    netTaxablePaise?: number;
    netTaxPaise?: number;
    intraStateCount: number;
    interStateCount: number;
    byHsn: {
      hsn: string;
      gstPct: number;
      taxablePaise: number;
      taxPaise: number;
      lines: number;
    }[];
    invoices: {
      invoiceNo: string;
      orderNumber: string;
      date: string;
      placeOfSupply: string;
      interState: boolean;
      taxablePaise: number;
      cgstPaise: number;
      sgstPaise: number;
      igstPaise: number;
      totalPaise: number;
    }[];
    creditNotes?: {
      creditNoteNumber: string;
      orderNumber: string;
      date: string;
      amountPaise: number;
      taxablePaise: number;
      cgstPaise: number;
      sgstPaise: number;
      igstPaise: number;
    }[];
    purchases?: {
      id: string;
      title: string;
      category: string;
      vendorName: string | null;
      vendorGstin: string | null;
      billNumber: string | null;
      billDate: string | null;
      billUrl: string | null;
      amountPaise: number;
      taxablePaise: number | null;
      cgstPaise: number;
      sgstPaise: number;
      igstPaise: number;
      itcEligible: boolean;
    }[];
  } | null;
};

export type FinanceLedgerEntry = {
  id: string;
  direction: "IN" | "OUT";
  amountPaise: number;
  label: string;
  orderId: string | null;
  orderNumber: string | null;
  presentmentCurrency?: string | null;
  razorpayPaymentId: string | null;
  razorpayRefundId: string | null;
  expenseId: string | null;
  expenseTitle: string | null;
  createdBy: string | null;
  createdAt: string;
};

export type FinanceExpense = {
  id: string;
  title: string;
  amountPaise: number;
  note: string | null;
  category: string;
  vendorName: string | null;
  vendorGstin: string | null;
  billNumber: string | null;
  billDate: string | null;
  taxablePaise: number | null;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  itcEligible: boolean;
  billUrl: string | null;
  status: string;
  submittedBy: { email: string | null; name: string | null };
  approvedBy: { email: string | null; name: string | null } | null;
  approvedAt: string | null;
  rejectedAt: string | null;
  createdAt: string;
};

export type OpsAlertItem = {
  id: string;
  type: string;
  severity: string;
  title: string;
  href: string | null;
  readAt: string | null;
  createdAt: string;
  category: string;
};

export type OpsAlertListResponse = {
  items: OpsAlertItem[];
  unreadCount: number;
  nextCursor: string | null;
};
