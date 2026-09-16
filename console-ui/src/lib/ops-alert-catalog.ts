/** Classifies persisted OpsAlert.type values. Keep in sync with backend/src/modules/alerts/ops-alert-catalog.ts */

export const OPS_ALERT_CATEGORIES = [
  "orders",
  "packing",
  "inventory",
  "support",
  "finance",
  "infra",
] as const;

export type OpsAlertCategory = (typeof OPS_ALERT_CATEGORIES)[number];

export const OPS_ALERT_CATEGORY_LABEL: Record<OpsAlertCategory, string> = {
  orders: "Orders",
  packing: "Packing",
  inventory: "Inventory",
  support: "Support",
  finance: "Finance",
  infra: "Infra",
};

/** Type prefixes for persisted rows. Packing is live-only (no stored types). */
export const OPS_ALERT_CATEGORY_PREFIXES: Record<OpsAlertCategory, string[]> = {
  orders: ["order.", "cancel_"],
  packing: [],
  inventory: ["inventory."],
  support: ["return.", "product_question.", "support."],
  finance: ["expense.", "finance."],
  infra: ["infra.", "announcement."],
};

export type OpsAlertSeverity = "info" | "warning" | "danger";

export const OPS_ALERT_SEVERITY_LABEL: Record<OpsAlertSeverity, string> = {
  info: "Info",
  warning: "Warn",
  danger: "Error",
};

export function isOpsAlertCategory(value: string): value is OpsAlertCategory {
  return (OPS_ALERT_CATEGORIES as readonly string[]).includes(value);
}

export function categoryForAlertType(type: string): OpsAlertCategory {
  const t = type.toLowerCase();
  if (t.startsWith("order.") || t.startsWith("cancel_")) return "orders";
  if (t.startsWith("inventory.")) return "inventory";
  if (
    t.startsWith("return.") ||
    t.startsWith("product_question.") ||
    t.startsWith("support.")
  ) {
    return "support";
  }
  if (t.startsWith("expense.") || t.startsWith("finance.")) return "finance";
  return "infra";
}

export function severityLabel(severity: string): string {
  if (severity === "warning") return OPS_ALERT_SEVERITY_LABEL.warning;
  if (severity === "danger") return OPS_ALERT_SEVERITY_LABEL.danger;
  return OPS_ALERT_SEVERITY_LABEL.info;
}

export function isToastableSeverity(severity: string): boolean {
  return severity === "warning" || severity === "danger";
}

/** Persisted-inbox chips — packing stays on the live Now strip only. */
export const OPS_ALERT_FEED_CATEGORIES: OpsAlertCategory[] = [
  "orders",
  "inventory",
  "support",
  "finance",
  "infra",
];
