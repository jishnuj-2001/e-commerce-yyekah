import type { SettingsSectionId } from "@/app/settings/settings-config";
import type { OrderViewId } from "@/lib/orders-views";

/** Canonical console routes — single source of truth for nav and settings tabs. */
export const ROUTES = {
  home: "/",
  login: "/login",
  inbox: "/inbox",
  settingsGeneral: "/settings/general",
  settingsStorefront: "/settings/storefront",
  settingsContent: "/settings/content",
  settingsPayments: "/settings/payments",
  settingsShipping: "/settings/shipping",
  settingsTaxes: "/settings/taxes",
  settingsPolicies: "/settings/policies",
  settingsInfrastructure: "/settings/infrastructure",
  homeProviders: "/?tab=providers",
  /** @deprecated use settingsInfrastructure */
  settingsNotifications: "/settings/infrastructure",
  markets: "/markets",
  marketDetail: (id: string) => `/markets/${id}`,
  warehouses: "/warehouses",
  access: "/access",
  accessAudit: "/access?view=audit",
  demand: "/demand",
  reviews: "/reviews",
  catalog: "/catalog",
  catalogMetadata: "/catalog/metadata",
  collections: "/collections",
  collectionEditor: (id: string) => `/collections/${id}/editor`,
  models: "/models",
  /** @deprecated use models */
  fitRefs: "/models",
  /** @deprecated use models */
  collectionsModels: "/models",
  inventory: "/inventory",
  media: "/media",
  orders: "/orders",
  ordersCreate: "/orders/new",
  pickPack: "/pick-pack",
  customers: "/experience/customers",
  offers: "/experience/offers",
  campaigns: "/experience/campaigns",
  announcements: "/experience/announcements",
  support: "/experience/support",
  /** @deprecated use support — returns live in Support queues */
  returns: "/experience/support",
  productQuestions: "/experience/product-questions",
  profile: "/profile",
  finance: "/finance",
  financeRefunds: "/finance/refunds",
  financePayments: "/finance/payments",
  financeSettlements: "/finance/settlements",
  financeTax: "/finance/tax",
  financeExpenses: "/finance/expenses",
  financeLedger: "/finance/ledger",
  shipping: "/shipping",
  /** @deprecated use shipping */
  shippingSim: "/shipping",
} as const;

export type OrdersListQuery = {
  view?: OrderViewId;
  q?: string;
  warehouse?: string;
  market?: string;
  sort?: string;
  page?: number;
  payment?: string;
  dateFrom?: string;
  dateTo?: string;
};

export function orderDetailPath(id: string): string {
  return `/orders/${id}`;
}

export function shippingHref(params?: { orderId?: string }): string {
  if (!params?.orderId) return ROUTES.shipping;
  return `${ROUTES.shipping}?orderId=${encodeURIComponent(params.orderId)}`;
}

export function inwardHref(id: string): string {
  return `${ROUTES.inventory}?view=inward&inward=${encodeURIComponent(id)}`;
}

export function supportTicketHref(params: {
  ticketId: string;
  type?: string | null;
  category?: string | null;
}): string {
  const qs = new URLSearchParams();
  qs.set("ticket", params.ticketId);
  if (params.category === "CANCEL_ORDER") qs.set("view", "cancels");
  else if (params.type === "RETURN") qs.set("view", "returns");
  else if (params.type === "SUPPORT") qs.set("view", "tickets");
  else qs.set("view", "returns");
  return `${ROUTES.support}?${qs.toString()}`;
}

export function ordersListHref(params: OrdersListQuery = {}): string {
  const qs = new URLSearchParams();
  if (params.view && params.view !== "all") qs.set("view", params.view);
  if (params.q) qs.set("q", params.q);
  if (params.warehouse && params.warehouse !== "ALL") {
    qs.set("warehouse", params.warehouse);
  }
  if (params.market && params.market !== "ALL") qs.set("market", params.market);
  if (params.sort && params.sort !== "newest") qs.set("sort", params.sort);
  if (params.page && params.page > 1) qs.set("page", String(params.page));
  if (
    (!params.view || params.view === "all") &&
    params.payment &&
    params.payment !== "ALL"
  ) {
    qs.set("payment", params.payment);
  }
  if (params.dateFrom) qs.set("dateFrom", params.dateFrom);
  if (params.dateTo) qs.set("dateTo", params.dateTo);
  const s = qs.toString();
  return s ? `${ROUTES.orders}?${s}` : ROUTES.orders;
}

export function pickPackHref(params?: {
  order?: string;
  pack?: string;
  stage?: string;
}): string {
  if (!params) return ROUTES.pickPack;
  const qs = new URLSearchParams();
  if (params.order) qs.set("order", params.order);
  if (params.pack) qs.set("pack", params.pack);
  if (params.stage) qs.set("stage", params.stage);
  const s = qs.toString();
  return s ? `${ROUTES.pickPack}?${s}` : ROUTES.pickPack;
}

export function settingsPath(section: SettingsSectionId): string {
  switch (section) {
    case "markets":
      return ROUTES.markets;
    case "locations":
      return ROUTES.warehouses;
    case "users":
      return ROUTES.access;
    default:
      return `/settings/${section}`;
  }
}

/** Which settings tab is active for the current pathname. */
export function activeSettingsSection(pathname: string): SettingsSectionId | null {
  if (pathname === ROUTES.markets || pathname.startsWith(`${ROUTES.markets}/`)) {
    return "markets";
  }
  if (pathname === ROUTES.warehouses || pathname.startsWith(`${ROUTES.warehouses}/`)) {
    return "locations";
  }
  if (pathname === ROUTES.access || pathname.startsWith(`${ROUTES.access}/`)) {
    return "users";
  }
  if (pathname.startsWith("/settings/")) {
    const seg = pathname.split("/")[2];
    const allowed = [
      "general",
      "storefront",
      "content",
      "payments",
      "shipping",
      "taxes",
      "policies",
      "infrastructure",
      "notifications",
    ] as const;
    if ((allowed as readonly string[]).includes(seg)) {
      if (seg === "notifications") return "infrastructure";
      return seg as SettingsSectionId;
    }
  }
  return null;
}
