export type StoreNavLink = { href: string; label: string };

export type StoreNav = {
  primary: StoreNavLink[];
  legal: StoreNavLink[];
};

export const DEFAULT_PRIMARY_NAV: StoreNavLink[] = [
  { href: "/", label: "Latest" },
  { href: "/collections", label: "Collections" },
  { href: "/shop", label: "Shop" },
];

export const DEFAULT_LEGAL_NAV: StoreNavLink[] = [
  { href: "/policies/shipping", label: "Shipping" },
  { href: "/policies/returns", label: "Returns" },
  { href: "/policies/refunds", label: "Refunds" },
  { href: "/policies/privacy", label: "Privacy" },
  { href: "/policies/terms", label: "Terms" },
  { href: "/policies/grievance", label: "Grievance" },
];

export function isSafeStoreNavHref(raw: string): boolean {
  const v = raw.trim();
  if (!v || v.length > 200) return false;
  if (v.includes("\\") || v.includes("://")) return false;
  return v.startsWith("/") && !v.startsWith("//");
}

function parseLinks(raw: unknown, max: number): StoreNavLink[] {
  if (!Array.isArray(raw)) return [];
  const out: StoreNavLink[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const href = String((item as { href?: unknown }).href || "").trim();
    const label = String((item as { label?: unknown }).label || "")
      .trim()
      .slice(0, 40);
    if (!label || !isSafeStoreNavHref(href)) continue;
    if (href === "/about" || label.toLowerCase() === "about") continue;
    out.push({ href, label });
    if (out.length >= max) break;
  }
  return out;
}

export function parseStoreNav(raw: unknown): StoreNav {
  const obj =
    raw && typeof raw === "object" && !Array.isArray(raw)
      ? (raw as { primary?: unknown; explore?: unknown; legal?: unknown })
      : null;
  const primary = parseLinks(obj?.primary ?? obj?.explore, 12);
  const legal = parseLinks(obj?.legal, 12);
  return {
    primary: primary.length ? primary : DEFAULT_PRIMARY_NAV,
    legal: legal.length ? legal : DEFAULT_LEGAL_NAV,
  };
}
