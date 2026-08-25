import {
  authHeaders,
  ensureFreshSession,
  refreshConsoleSession,
} from "@/lib/auth";

const API_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api";

async function parseApiError(res: Response) {
  const err = await res.json().catch(() => ({}));
  const msg =
    typeof err.message === "string"
      ? err.message
      : Array.isArray(err.message)
        ? err.message.join(", ")
        : `Request failed (${res.status})`;
  throw new Error(msg);
}

async function api<T>(
  path: string,
  init?: RequestInit & { json?: unknown },
): Promise<T> {
  await ensureFreshSession();

  const doFetch = () => {
    const headers: HeadersInit = {
      ...authHeaders(),
      ...(init?.json ? { "Content-Type": "application/json" } : {}),
      ...init?.headers,
    };
    return fetch(`${API_URL}${path}`, {
      ...init,
      headers,
      body: init?.json !== undefined ? JSON.stringify(init.json) : init?.body,
    });
  };

  let res = await doFetch();
  if (res.status === 401) {
    const refreshed = await refreshConsoleSession();
    if (refreshed?.idToken) {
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

export type ApiOrder = {
  id: string;
  orderNumber: string;
  email: string;
  phone: string | null;
  status: string;
  paymentMethod: string | null;
  paymentLabel: string;
  subtotalPaise: number;
  shippingPaise: number;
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
  } | null;
  estimatedDeliveryDays?: number | null;
  shipment?: {
    id: string;
    status: string;
    awbCode: string | null;
    courierName: string | null;
    pickupScheduledAt: string | null;
    provider: string;
  } | null;
  notes: string | null;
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
    variantId: string | null;
  }[];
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
  categories?: string[];
  collections?: string[];
  occasions?: string[];
  colors?: string[];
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
};

export type CatalogOption = {
  id: string;
  type: "CATEGORY" | "COLLECTION" | "OCCASION" | "FABRIC" | "COLOR" | "SIZE";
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
  product: { id: string; name: string; slug: string; status: string };
};

export type MediaItem = {
  key: string;
  url: string;
  lastModified: string | null;
};

export type InventoryAdjustment = {
  id: string;
  variantId: string;
  sku: string;
  size: string;
  productName: string;
  delta: number;
  reason: string;
  note: string | null;
  createdBy: string | null;
  createdAt: string;
};

export const consoleApi = {
  listOrders: (params?: {
    status?: string;
    q?: string;
    page?: number;
    pageSize?: number;
    sort?: string;
    warehouseId?: string;
    unassigned?: boolean;
  }) => {
    const qs = new URLSearchParams();
    if (params?.status) qs.set("status", params.status);
    if (params?.q) qs.set("q", params.q);
    if (params?.page) qs.set("page", String(params.page));
    if (params?.pageSize) qs.set("pageSize", String(params.pageSize));
    if (params?.sort) qs.set("sort", params.sort);
    if (params?.warehouseId) qs.set("warehouseId", params.warehouseId);
    if (params?.unassigned) qs.set("unassigned", "1");
    const q = qs.toString();
    return api<Paginated<ApiOrder>>(`/admin/orders${q ? `?${q}` : ""}`);
  },
  getOrder: (id: string) => api<ApiOrder>(`/admin/orders/${id}`),
  openPackingSlip: async (orderId: string) => {
    await ensureFreshSession();

    const doFetch = () =>
      fetch(`${API_URL}/admin/orders/${orderId}/packing-slip`, {
        headers: authHeaders(),
      });

    let res = await doFetch();
    if (res.status === 401) {
      const refreshed = await refreshConsoleSession();
      if (refreshed?.idToken) {
        res = await doFetch();
      }
    }

    if (!res.ok) await parseApiError(res);
    const html = await res.text();
    const win = window.open("", "_blank");
    if (!win) {
      throw new Error("Pop-up blocked — allow pop-ups to print packing slip");
    }
    win.document.write(html);
    win.document.close();
    win.focus();
    win.onload = () => win.print();
  },
  openShippingLabel: async (orderId: string) => {
    await ensureFreshSession();
    const doFetch = () =>
      fetch(`${API_URL}/admin/shipping/orders/${orderId}/label`, {
        headers: authHeaders(),
      });
    let res = await doFetch();
    if (res.status === 401) {
      const refreshed = await refreshConsoleSession();
      if (refreshed?.idToken) res = await doFetch();
    }
    if (!res.ok) await parseApiError(res);
    const html = await res.text();
    const win = window.open("", "_blank");
    if (!win) {
      throw new Error("Pop-up blocked — allow pop-ups to print label");
    }
    win.document.write(html);
    win.document.close();
    win.focus();
  },
  generateWaybill: (orderId: string) =>
    api(`/admin/shipping/orders/${orderId}/waybill`, { method: "POST" }),
  readyForPickup: (orderId: string) =>
    api(`/admin/shipping/orders/${orderId}/ready-for-pickup`, {
      method: "POST",
    }),
  assignOrderWarehouse: (orderId: string, warehouseId: string) =>
    api<ApiOrder>(`/admin/orders/${orderId}/warehouse`, {
      method: "PATCH",
      json: { warehouseId },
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
  orderCounts: () => api<Record<string, number>>("/admin/orders/counts"),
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
  deleteProduct: (id: string) =>
    api<{ ok: true; id: string }>(`/admin/catalog/products/${id}`, {
      method: "DELETE",
    }),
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
    return api<CatalogOption[]>(
      `/admin/catalog/options${q ? `?${q}` : ""}`,
    );
  },
  createCatalogOption: (body: {
    type: string;
    label: string;
    hex?: string;
  }) =>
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
    api<AttributeDef[]>(
      `/admin/catalog/attribute-defs${all ? "?all=1" : ""}`,
    ),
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
    api<SizeChartPreset[]>(
      `/admin/catalog/size-charts${all ? "?all=1" : ""}`,
    ),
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
    note?: string;
    warehouseId?: string;
  }) =>
    api("/admin/inventory/adjust", { method: "POST", json: body }),
  listInventoryAdjustments: (params?: {
    variantId?: string;
    page?: number;
    pageSize?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params?.variantId) qs.set("variantId", params.variantId);
    if (params?.page) qs.set("page", String(params.page));
    if (params?.pageSize) qs.set("pageSize", String(params.pageSize));
    const q = qs.toString();
    return api<Paginated<InventoryAdjustment>>(
      `/admin/inventory/adjustments${q ? `?${q}` : ""}`,
    );
  },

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

  analytics: (opts?: { range?: "7" | "30" | "90"; from?: string; to?: string }) => {
    const params = new URLSearchParams();
    if (opts?.from && opts?.to) {
      params.set("from", opts.from);
      params.set("to", opts.to);
    } else if (opts?.range) {
      params.set("range", opts.range);
    }
    const qs = params.toString() ? `?${params.toString()}` : "";
    return api<{
      rangeDays: number;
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
        bySize?: { name: string; units: number; revenuePaise: number }[];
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
  }) =>
    api<{
      subject: string;
      bodyText: string;
      couponId: string | null;
      saleWindowId: string | null;
    }>("/admin/announcements/preview", { method: "POST", json: body }),
  sendAnnouncement: (body: {
    type: string;
    subject: string;
    bodyText: string;
    couponId?: string | null;
    saleWindowId?: string | null;
  }) =>
    api("/admin/announcements/send", { method: "POST", json: body }),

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
      }[]
    >("/admin/promotions/coupons"),
  createCoupon: (body: Record<string, unknown>) =>
    api("/admin/promotions/coupons", { method: "POST", json: body }),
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
        lastOrderAt: string;
      }>
    >(`/admin/customers${q ? `?${q}` : ""}`);
  },
  getCustomer: (email: string) =>
    api<{
      email: string;
      orders: unknown[];
      notes: { id: string; note: string; createdAt: string; createdBy: string | null }[];
    }>(`/admin/customers/${encodeURIComponent(email)}`),
  addCustomerNote: (email: string, note: string) =>
    api(`/admin/customers/${encodeURIComponent(email)}/notes`, {
      method: "POST",
      json: { note },
    }),

  listContent: () =>
    api<{ id: string; key: string; value: string }[]>("/admin/content"),
  upsertContent: (key: string, value: string) =>
    api("/admin/content", { method: "PUT", json: { key, value } }),

  getSettings: () =>
    api<{
      id: string;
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
    }>("/admin/settings"),
  updateSettings: (body: Record<string, unknown>) =>
    api("/admin/settings", { method: "PATCH", json: body }),

  listSupportTickets: (params?: {
    type?: string;
    status?: string;
    q?: string;
    page?: number;
    pageSize?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params?.type) qs.set("type", params.type);
    if (params?.status) qs.set("status", params.status);
    if (params?.q) qs.set("q", params.q);
    if (params?.page) qs.set("page", String(params.page));
    if (params?.pageSize) qs.set("pageSize", String(params.pageSize));
    const q = qs.toString();
    return api<{
      total: number;
      page: number;
      pageSize: number;
      items: SupportTicketAdmin[];
    }>(`/admin/support/tickets${q ? `?${q}` : ""}`);
  },
  getSupportTicket: (id: string) =>
    api<SupportTicketAdmin>(`/admin/support/tickets/${id}`),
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
  inspectReturn: (
    id: string,
    body: { disposition: string; note?: string },
  ) =>
    api<SupportTicketAdmin>(`/admin/support/tickets/${id}/inspect`, {
      method: "POST",
      json: body,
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
  approveRefund: (id: string) =>
    api<SupportTicketAdmin>(`/admin/support/tickets/${id}/approve-refund`, {
      method: "POST",
      json: {},
    }),

  financeOverview: (params?: { from?: string; to?: string }) => {
    const qs = new URLSearchParams();
    if (params?.from) qs.set("from", params.from);
    if (params?.to) qs.set("to", params.to);
    const q = qs.toString();
    return api<{ inPaise: number; outPaise: number; netPaise: number }>(
      `/admin/finance/overview${q ? `?${q}` : ""}`,
    );
  },
  financeLedger: (params?: {
    from?: string;
    to?: string;
    direction?: string;
    page?: number;
    pageSize?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params?.from) qs.set("from", params.from);
    if (params?.to) qs.set("to", params.to);
    if (params?.direction) qs.set("direction", params.direction);
    if (params?.page) qs.set("page", String(params.page));
    if (params?.pageSize) qs.set("pageSize", String(params.pageSize));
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
  }) => {
    const qs = new URLSearchParams();
    if (params?.status) qs.set("status", params.status);
    if (params?.page) qs.set("page", String(params.page));
    if (params?.pageSize) qs.set("pageSize", String(params.pageSize));
    const q = qs.toString();
    return api<{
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

  listStaff: () =>
    api<
      {
        id: string;
        email: string | null;
        name: string | null;
        role: string;
        cognitoSub: string | null;
        createdAt: string;
        updatedAt: string;
      }[]
    >("/admin/staff"),
  updateStaffRole: (id: string, role: string) =>
    api<{
      id: string;
      email: string | null;
      name: string | null;
      role: string;
      cognitoSub: string | null;
      createdAt: string;
      updatedAt: string;
    }>(`/admin/staff/${id}/role`, {
      method: "PATCH",
      json: { role },
    }),

  listAlerts: () =>
    api<{
      items: {
        id: string;
        type: string;
        severity: string;
        title: string;
        href: string | null;
        readAt: string | null;
        createdAt: string;
      }[];
      unreadCount: number;
    }>("/admin/alerts"),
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
  returnLabelAwb?: string | null;
  relatedReturnId: string | null;
  createdAt: string;
  updatedAt: string;
  order: {
    id: string;
    orderNumber: string;
    email: string;
    status: string;
    totalPaise: number;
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
  };
  messages: {
    id: string;
    authorKind: string;
    authorUserId: string | null;
    body: string;
    attachmentsJson?: { name: string; contentType: string; dataUrl: string }[] | null;
    emailedAt?: string | null;
    createdAt: string;
  }[];
  attachmentsJson?: { name: string; contentType: string; dataUrl: string }[] | null;
};

export type FinanceLedgerEntry = {
  id: string;
  direction: "IN" | "OUT";
  amountPaise: number;
  label: string;
  orderId: string | null;
  orderNumber: string | null;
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
  status: string;
  submittedBy: { email: string | null; name: string | null };
  approvedBy: { email: string | null; name: string | null } | null;
  approvedAt: string | null;
  rejectedAt: string | null;
  createdAt: string;
};
