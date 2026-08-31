export const SETTINGS_SECTIONS = [
  {
    id: "general",
    title: "General",
    description: "Store name, support contacts, announcement, and kill switches.",
  },
  {
    id: "brand",
    title: "Brand",
    description: "Accent, background, and about copy.",
  },
  {
    id: "payments",
    title: "Payments",
    description: "Methods shown on product pages and checkout.",
  },
  {
    id: "checkout",
    title: "Checkout",
    description: "Interest capture and related checkout toggles.",
  },
  {
    id: "accounts",
    title: "Customer accounts",
    description: "Customer records live under Customers.",
  },
  {
    id: "shipping",
    title: "Shipping",
    description: "Courier default and flat / free-shipping thresholds.",
  },
  {
    id: "taxes",
    title: "Taxes",
    description: "GSTIN and PAN for invoices.",
  },
  {
    id: "locations",
    title: "Locations",
    description: "Warehouses and fulfillment nodes.",
  },
  {
    id: "notifications",
    title: "Notifications",
    description: "Email transport and provider health.",
  },
  {
    id: "privacy",
    title: "Privacy",
    description: "Cookie banner and consent surfaces.",
  },
  {
    id: "policies",
    title: "Policies",
    description: "Returns windows, legal entity, and grievance officer.",
  },
  {
    id: "navigation",
    title: "Navigation",
    description: "Storefront nav JSON.",
  },
  {
    id: "staff",
    title: "Staff",
    description: "Roles and access live under Access.",
  },
] as const;

export type SettingsSectionId = (typeof SETTINGS_SECTIONS)[number]["id"];

export function isSettingsSectionId(v: string): v is SettingsSectionId {
  return SETTINGS_SECTIONS.some((s) => s.id === v);
}

export type StoreSettingsForm = {
  storeName: string;
  supportEmail: string;
  supportPhone: string;
  gstin: string;
  announcement: string;
  defaultCourier: string;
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
  brandAccent: string;
  brandBackground: string;
  aboutBody: string;
  navJson: string;
  maintenanceMode: boolean;
  checkoutPaused: boolean;
  awbPaused: boolean;
  showInterestEnabled: boolean;
  cookieBannerEnabled: boolean;
};

export const EMPTY_SETTINGS_FORM: StoreSettingsForm = {
  storeName: "",
  supportEmail: "",
  supportPhone: "",
  gstin: "",
  announcement: "",
  defaultCourier: "Delhivery",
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
  brandAccent: "#0A0A0A",
  brandBackground: "#FFFFFF",
  aboutBody: "",
  navJson: "[]",
  maintenanceMode: false,
  checkoutPaused: false,
  awbPaused: false,
  showInterestEnabled: true,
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
  brandAccent?: string | null;
  brandBackground?: string | null;
  aboutBody?: string | null;
  navJson?: unknown;
  maintenanceMode?: boolean;
  checkoutPaused?: boolean;
  awbPaused?: boolean;
  showInterestEnabled?: boolean;
  cookieBannerEnabled?: boolean;
};

export function settingsFromApi(s: StoreSettingsApi): StoreSettingsForm {
  let navJson = "[]";
  try {
    navJson = JSON.stringify(s.navJson ?? [], null, 2);
  } catch {
    navJson = "[]";
  }
  return {
    storeName: s.storeName || "",
    supportEmail: s.supportEmail || "",
    supportPhone: s.supportPhone || "",
    gstin: s.gstin || "",
    announcement: s.announcement || "",
    defaultCourier: s.defaultCourier || "Delhivery",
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
    brandAccent: s.brandAccent || "#0A0A0A",
    brandBackground: s.brandBackground || "#FFFFFF",
    aboutBody: s.aboutBody || "",
    navJson,
    maintenanceMode: Boolean(s.maintenanceMode),
    checkoutPaused: Boolean(s.checkoutPaused),
    awbPaused: Boolean(s.awbPaused),
    showInterestEnabled: s.showInterestEnabled !== false,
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
      put("announcement", form.announcement.trim() || null);
      put("maintenanceMode", form.maintenanceMode);
      put("checkoutPaused", form.checkoutPaused);
      put("awbPaused", form.awbPaused);
      break;
    case "brand":
      put("brandAccent", form.brandAccent.trim() || null);
      put("brandBackground", form.brandBackground.trim() || null);
      put("aboutBody", form.aboutBody.trim() || null);
      break;
    case "payments":
      put(
        "paymentMethods",
        form.paymentMethods.trim() || "UPI,Cards,Netbanking,Wallets",
      );
      break;
    case "checkout":
      put("showInterestEnabled", form.showInterestEnabled);
      put("checkoutPaused", form.checkoutPaused);
      break;
    case "shipping":
      put("defaultCourier", form.defaultCourier.trim() || "Delhivery");
      put("freeShippingMinPaise", Number(form.freeShippingMinPaise) || 0);
      put("flatShippingPaise", Number(form.flatShippingPaise) || 0);
      break;
    case "taxes":
      put("gstin", form.gstin.trim() || null);
      put("pan", form.pan.trim() || null);
      break;
    case "privacy":
      put("cookieBannerEnabled", form.cookieBannerEnabled);
      break;
    case "policies":
      put("returnWindowDays", Number(form.returnWindowDays) || 7);
      put("returnShipBackDays", Number(form.returnShipBackDays) || 7);
      put("legalEntityName", form.legalEntityName.trim() || null);
      put("registeredAddress", form.registeredAddress.trim() || null);
      put("grievanceOfficerName", form.grievanceOfficerName.trim() || null);
      put(
        "grievanceOfficerDesignation",
        form.grievanceOfficerDesignation.trim() || null,
      );
      put("grievanceOfficerEmail", form.grievanceOfficerEmail.trim() || null);
      put("grievanceOfficerPhone", form.grievanceOfficerPhone.trim() || null);
      break;
    case "navigation": {
      let parsed: unknown = [];
      try {
        parsed = JSON.parse(form.navJson || "[]");
      } catch {
        throw new Error("Navigation JSON is invalid");
      }
      put("navJson", parsed);
      break;
    }
    case "accounts":
    case "locations":
    case "notifications":
    case "staff":
      break;
  }

  return body;
}

/** Sections that only link out (no save form). */
export const LINK_ONLY_SECTIONS: SettingsSectionId[] = [
  "accounts",
  "locations",
  "notifications",
  "staff",
];
