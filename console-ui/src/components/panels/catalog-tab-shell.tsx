"use client";

import Link from "next/link";

const TABS = [
  { id: "products", label: "All products", href: "/catalog" },
  { id: "metadata", label: "Metadata", href: "/catalog?tab=metadata" },
] as const;

export type CatalogTab = (typeof TABS)[number]["id"];

export function CatalogTabShell({ active }: { active: CatalogTab }) {
  return (
    <nav className="mb-4 flex flex-wrap gap-1 border-b border-line">
      {TABS.map((tab) => (
        <Link
          key={tab.id}
          href={tab.href}
          className={`border-b-2 px-3 py-2 text-sm font-medium transition-colors ${
            active === tab.id
              ? "border-[var(--accent)] text-ink"
              : "border-transparent text-muted hover:text-ink"
          }`}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
