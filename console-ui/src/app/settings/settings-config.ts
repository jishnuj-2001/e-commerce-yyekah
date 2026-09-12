export const SETTINGS_SECTIONS = [
  {
    id: "general",
    title: "General",
    description: "Store name, support contacts, and operational kill switches.",
  },
  {
    id: "storefront",
    title: "Storefront",
    description: "Customer-facing feature toggles (reviews, show interest, cookies).",
  },
  {
    id: "content",
    title: "Content",
    description: "Policy pages, footer copy, collections intro, and About sections.",
  },
  {
    id: "markets",
    title: "Markets",
    description: "Countries, currencies, and localized pricing.",
    linkOut: "/markets",
  },
  {
    id: "payments",
    title: "Payments",
    description: "Razorpay connection and payment methods.",
  },
  {
    id: "shipping",
    title: "Shipping and delivery",
    description: "Shipping profiles, Delhivery India quotes, zones, and fallback rates.",
  },
  {
    id: "taxes",
    title: "Taxes and duties",
    description: "GST registrations, tax-inclusive pricing, CGST/SGST/IGST, and import duties.",
  },
  {
    id: "locations",
    title: "Locations",
    description: "Warehouses and Delhivery pickup facilities.",
    linkOut: "/warehouses",
  },
  {
    id: "policies",
    title: "Policies",
    description: "Legal entity and grievance officer. Return windows live under Markets.",
  },
  {
    id: "users",
    title: "Users and permissions",
    description: "Staff accounts, roles, and audit log.",
    linkOut: "/access",
  },
  {
    id: "infrastructure",
    title: "Infrastructure",
    description: "From addresses, live email events, OTP caps, and provider alert thresholds. Order mail uses checkout email; refund reject uses profile then checkout.",
  },
] as const;

/** Tabs shown in the settings header (excludes external link-out sections). */
export const SETTINGS_TAB_SECTIONS = SETTINGS_SECTIONS.filter(
  (s) => !("linkOut" in s && s.linkOut),
);

export type SettingsSectionId = (typeof SETTINGS_SECTIONS)[number]["id"];

export function isSettingsSectionId(v: string): v is SettingsSectionId {
  return SETTINGS_SECTIONS.some((s) => s.id === v);
}

export function emailOk(v: string): boolean {
  return !v.trim() || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());
}

export function settingsPatch(
  form: StoreSettingsForm,
  keys: (keyof StoreSettingsForm)[],
): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  for (const key of keys) {
    const v = form[key];
    if (typeof v === "boolean") {
      body[key] = v;
    } else if (key === "brandAccent") {
      body[key] = String(v).trim() || "#BFCBB3";
    } else if (key === "brandBackground") {
      body[key] = String(v).trim() || "#FAFAF8";
    } else if (key === "paymentMethods") {
      body[key] = String(v).trim() || "UPI,Cards,Netbanking,Wallets";
    } else {
      body[key] = String(v).trim() || null;
    }
  }
  return body;
}

export type StoreSettingsForm = {
  storeName: string;
  supportEmail: string;
  supportPhone: string;
  gstin: string;
  freeShippingMinPaise: string;
  flatShippingPaise: string;
  returnWindowDays: string;
  returnShipBackDays: string;
  legalEntityName: string;
  registeredAddress: string;
  pan: string;
  grievanceOfficerName: string;
  grievanceOfficerDesignation: string;
  grievanceOfficerEmail: string;
  grievanceOfficerPhone: string;
  paymentMethods: string;
  aboutBody: string;
  brandAccent: string;
  brandBackground: string;
  maintenanceMode: boolean;
  checkoutPaused: boolean;
  awbPaused: boolean;
  showInterestEnabled: boolean;
  reviewsEnabled: boolean;
  cookieBannerEnabled: boolean;
};

export const EMPTY_SETTINGS_FORM: StoreSettingsForm = {
  storeName: "",
  supportEmail: "",
  supportPhone: "",
  gstin: "",
  freeShippingMinPaise: "100000",
  flatShippingPaise: "9900",
  returnWindowDays: "7",
  returnShipBackDays: "7",
  legalEntityName: "",
  registeredAddress: "",
  pan: "",
  grievanceOfficerName: "",
  grievanceOfficerDesignation: "",
  grievanceOfficerEmail: "",
  grievanceOfficerPhone: "",
  paymentMethods: "UPI,Cards,Netbanking,Wallets",
  aboutBody: "",
  brandAccent: "#BFCBB3",
  brandBackground: "#FAFAF8",
  maintenanceMode: false,
  checkoutPaused: false,
  awbPaused: false,
  showInterestEnabled: true,
  reviewsEnabled: true,
  cookieBannerEnabled: false,
};

export type StoreSettingsApi = {
  storeName?: string | null;
  supportEmail?: string | null;
  supportPhone?: string | null;
  gstin?: string | null;
  freeShippingMinPaise?: number;
  flatShippingPaise?: number;
  announcement?: string | null;
  defaultCourier?: string;
  returnWindowDays?: number;
  returnShipBackDays?: number;
  legalEntityName?: string | null;
  registeredAddress?: string | null;
  pan?: string | null;
  grievanceOfficerName?: string | null;
  grievanceOfficerDesignation?: string | null;
  grievanceOfficerEmail?: string | null;
  grievanceOfficerPhone?: string | null;
  paymentMethods?: string | null;
  maintenanceMode?: boolean;
  checkoutPaused?: boolean;
  awbPaused?: boolean;
  showInterestEnabled?: boolean;
  reviewsEnabled?: boolean;
  cookieBannerEnabled?: boolean;
  aboutBody?: string | null;
  brandAccent?: string | null;
  brandBackground?: string | null;
  navJson?: unknown;
  backupMarketId?: string | null;
  backupMarket?: { id: string; handle: string; name: string } | null;
  invoiceNextSeq?: number;
};

export function settingsFromApi(s: StoreSettingsApi): StoreSettingsForm {
  return {
    storeName: s.storeName || "",
    supportEmail: s.supportEmail || "",
    supportPhone: s.supportPhone || "",
    gstin: s.gstin || "",
    freeShippingMinPaise: String(s.freeShippingMinPaise ?? 100000),
    flatShippingPaise: String(s.flatShippingPaise ?? 9900),
    returnWindowDays: String(s.returnWindowDays ?? 7),
    returnShipBackDays: String(s.returnShipBackDays ?? 7),
    legalEntityName: s.legalEntityName || "",
    registeredAddress: s.registeredAddress || "",
    pan: s.pan || "",
    grievanceOfficerName: s.grievanceOfficerName || "",
    grievanceOfficerDesignation: s.grievanceOfficerDesignation || "",
    grievanceOfficerEmail: s.grievanceOfficerEmail || "",
    grievanceOfficerPhone: s.grievanceOfficerPhone || "",
    paymentMethods: s.paymentMethods || "UPI,Cards,Netbanking,Wallets",
    aboutBody: s.aboutBody || "",
    brandAccent: s.brandAccent || "#BFCBB3",
    brandBackground: s.brandBackground || "#FAFAF8",
    maintenanceMode: Boolean(s.maintenanceMode),
    checkoutPaused: Boolean(s.checkoutPaused),
    awbPaused: Boolean(s.awbPaused),
    showInterestEnabled: s.showInterestEnabled !== false,
    reviewsEnabled: s.reviewsEnabled !== false,
    cookieBannerEnabled: Boolean(s.cookieBannerEnabled),
  };
}

export function settingsToApiPayload(
  form: StoreSettingsForm,
  section: SettingsSectionId,
): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  const put = (key: keyof StoreSettingsForm, value: unknown) => {
    body[key] = value;
  };

  switch (section) {
    case "general":
      put("storeName", form.storeName.trim() || null);
      put("supportEmail", form.supportEmail.trim() || null);
      put("supportPhone", form.supportPhone.trim() || null);
      put("aboutBody", form.aboutBody.trim() || null);
      put("brandAccent", form.brandAccent.trim() || "#BFCBB3");
      put("brandBackground", form.brandBackground.trim() || "#FAFAF8");
      put("maintenanceMode", form.maintenanceMode);
      put("checkoutPaused", form.checkoutPaused);
      put("awbPaused", form.awbPaused);
      break;
    case "storefront":
      put("showInterestEnabled", form.showInterestEnabled);
      put("reviewsEnabled", form.reviewsEnabled);
      put("cookieBannerEnabled", form.cookieBannerEnabled);
      break;
    case "content":
      break;
    case "payments":
      put(
        "paymentMethods",
        form.paymentMethods.trim() || "UPI,Cards,Netbanking,Wallets",
      );
      break;
    case "shipping":
      break;
    case "taxes":
      put("gstin", form.gstin.trim() || null);
      put("pan", form.pan.trim() || null);
      put("legalEntityName", form.legalEntityName.trim() || null);
      put("registeredAddress", form.registeredAddress.trim() || null);
      break;
    case "policies":
      put("grievanceOfficerName", form.grievanceOfficerName.trim() || null);
      put(
        "grievanceOfficerDesignation",
        form.grievanceOfficerDesignation.trim() || null,
      );
      put("grievanceOfficerEmail", form.grievanceOfficerEmail.trim() || null);
      put("grievanceOfficerPhone", form.grievanceOfficerPhone.trim() || null);
      break;
    case "markets":
    case "locations":
    case "users":
    case "infrastructure":
      break;
  }

  return body;
}

export const LINK_ONLY_SECTIONS: SettingsSectionId[] = [
  "markets",
  "locations",
  "users",
];
