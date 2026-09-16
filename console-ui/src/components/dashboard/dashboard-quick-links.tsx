"use client";

import Link from "next/link";
import { SoftBadge } from "@/components/ui-kit";
import { ROUTES } from "@/lib/routes";

const LINKS = [
  { href: ROUTES.pickPack, label: "Pick & pack", desc: "Fulfillment desk" },
  { href: "/orders", label: "Orders", desc: "All orders" },
  { href: ROUTES.catalog, label: "Catalog", desc: "Products & HSN" },
  { href: ROUTES.markets, label: "Markets", desc: "Regions & delivery" },
  { href: ROUTES.demand, label: "Demand", desc: "Interest signals" },
  { href: ROUTES.finance, label: "Finance", desc: "Overview & refunds" },
  { href: ROUTES.support, label: "Support", desc: "Returns & tickets" },
  { href: ROUTES.settingsTaxes, label: "Taxes", desc: "GST settings" },
  { href: ROUTES.settingsShipping, label: "Shipping", desc: "Delhivery & zones" },
  { href: ROUTES.inventory, label: "Inventory", desc: "Stock levels" },
] as const;

export function DashboardQuickLinks() {
  return (
    <div className="rounded-[10px] border border-line bg-surface-solid p-4">
      <p className="text-[11px] font-medium uppercase tracking-wider text-muted">
        Console
      </p>
      <ul className="mt-3 grid gap-1 sm:grid-cols-2">
        {LINKS.map((item) => (
          <li key={item.href}>
            <Link
              href={item.href}
              className="interactive flex flex-col rounded-[8px] px-2.5 py-2 hover:bg-paper-deep"
            >
              <span className="text-sm font-medium text-ink">{item.label}</span>
              <span className="text-[11px] text-muted">{item.desc}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function DashboardStoreContext({
  periodCode,
  collectionTitle,
  maintenanceMode,
  checkoutPaused,
}: {
  periodCode: string | null;
  collectionTitle: string | null;
  maintenanceMode: boolean;
  checkoutPaused: boolean;
}) {
  const hasFlags = maintenanceMode || checkoutPaused;
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-[10px] border border-line bg-surface-solid px-4 py-3 text-sm">
      <Link
        href={ROUTES.collections}
        className="interactive min-w-0 hover:text-[var(--accent)]"
      >
        <span className="text-[11px] font-medium uppercase tracking-wider text-muted">
          Live collection
        </span>
        <p className="mt-0.5 truncate font-medium text-ink">
          {periodCode && collectionTitle
            ? `${periodCode} · ${collectionTitle}`
            : collectionTitle || "Manage collections"}
        </p>
      </Link>
      {hasFlags ? (
        <div className="ml-auto flex flex-wrap gap-2">
          {maintenanceMode ? (
            <SoftBadge tone="danger">Maintenance on</SoftBadge>
          ) : null}
          {checkoutPaused ? (
            <SoftBadge tone="gold">Checkout paused</SoftBadge>
          ) : null}
          <Link href={ROUTES.settingsGeneral}>
            <SoftBadge>Settings</SoftBadge>
          </Link>
        </div>
      ) : (
        <Link
          href={ROUTES.settingsStorefront}
          className="interactive ml-auto text-xs font-medium text-muted hover:text-[var(--accent)]"
        >
          Storefront settings →
        </Link>
      )}
    </div>
  );
}
