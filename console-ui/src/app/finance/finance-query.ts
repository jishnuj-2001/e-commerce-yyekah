import { ROUTES } from "@/lib/routes";

export type FinanceListQuery = {
  market?: string;
  dateFrom?: string;
  dateTo?: string;
  page?: number;
  extra?: Record<string, string | undefined>;
};

export const FINANCE_VIEW_REDIRECT: Record<string, string> = {
  payments: ROUTES.financePayments,
  settlements: ROUTES.financeSettlements,
  tax: ROUTES.financeTax,
  gst: ROUTES.financeTax,
  expenses: ROUTES.financeExpenses,
  ledger: ROUTES.financeLedger,
  refunds: ROUTES.financeRefunds,
  overview: ROUTES.finance,
};

export function financeHref(path: string, params: FinanceListQuery = {}) {
  const qs = new URLSearchParams();
  if (params.market && params.market !== "ALL") qs.set("market", params.market);
  if (params.dateFrom) qs.set("dateFrom", params.dateFrom);
  if (params.dateTo) qs.set("dateTo", params.dateTo);
  if (params.page && params.page > 1) qs.set("page", String(params.page));
  if (params.extra) {
    for (const [k, v] of Object.entries(params.extra)) {
      if (v && v !== "ALL") qs.set(k, v);
    }
  }
  const s = qs.toString();
  return s ? `${path}?${s}` : path;
}

export function parseFinanceParams(params: URLSearchParams) {
  const rawPage = Number(params.get("page") || "1");
  return {
    marketId: params.get("market") || "ALL",
    dateFrom: params.get("dateFrom") || "",
    dateTo: params.get("dateTo") || "",
    page: Number.isFinite(rawPage) && rawPage > 0 ? Math.floor(rawPage) : 1,
  };
}

export function apiRange(dateFrom: string, dateTo: string) {
  return {
    from: dateFrom || undefined,
    to: dateTo ? `${dateTo}T23:59:59.999` : undefined,
  };
}
