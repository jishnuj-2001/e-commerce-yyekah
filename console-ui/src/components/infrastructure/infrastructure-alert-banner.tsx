"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  buildHealthRows,
  countAttentionItems,
} from "@/components/infrastructure/infrastructure-health-grid";
import { consoleApi } from "@/lib/api";
import { ROUTES } from "@/lib/routes";

/** Shown on Home only when providers are degraded or outbound mail is paused. */
export function InfrastructureAlertBanner() {
  const [count, setCount] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      consoleApi.getProvidersStatus("7d").catch(() => null),
      consoleApi.getPaymentsStatus().catch(() => null),
      consoleApi.getShippingStatus().catch(() => null),
    ])
      .then(([providers, payments, shipping]) => {
        if (cancelled || !providers) return;
        const rows = buildHealthRows(providers, payments, shipping);
        setCount(countAttentionItems(rows));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (loading || count === 0) return null;

  return (
    <Link
      href={ROUTES.settingsInfrastructure}
      className="interactive block rounded-[10px] border border-[var(--gold-dim)]/30 bg-[color-mix(in_srgb,var(--gold)_8%,var(--surface-solid))] px-4 py-3 hover:border-[var(--gold-dim)]/50"
    >
      <p className="text-sm font-medium text-ink">
        {count} infrastructure {count === 1 ? "item needs" : "items need"}{" "}
        attention
      </p>
      <p className="mt-0.5 text-xs text-muted">
        Email delivery or cloud providers — open Infrastructure settings
      </p>
    </Link>
  );
}
