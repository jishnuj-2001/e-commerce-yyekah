"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Thumb } from "@/components/thumb";
import { Panel, SoftBadge } from "@/components/ui-kit";
import { consoleApi, type ApiDemandSummaryRow } from "@/lib/api";
import { ROUTES } from "@/lib/routes";
import { formatINR } from "@/lib/mock-data";

export function DemandHighlightsPanel() {
  const [rows, setRows] = useState<ApiDemandSummaryRow[]>([]);

  useEffect(() => {
    consoleApi
      .demandSummary({ sort: "interest" })
      .then((res) => setRows(res.items.slice(0, 5)))
      .catch(() => setRows([]));
  }, []);

  if (rows.length === 0) return null;

  return (
    <Panel flush>
      <div className="flex items-center justify-between border-b border-line px-3.5 py-2.5">
        <div>
          <p className="text-sm font-semibold text-ink">Demand highlights</p>
          <p className="text-xs text-muted">Top sold-through SKUs by interest signals</p>
        </div>
        <Link
          href={ROUTES.demand}
          className="text-xs font-medium text-[var(--accent)] hover:underline"
        >
          View all →
        </Link>
      </div>
      <ul className="divide-y divide-line">
        {rows.map((row) => (
          <li key={`${row.productId}:${row.variantId || row.size}`}>
            <Link
              href={ROUTES.demand}
              className="interactive flex items-center gap-3 px-3.5 py-3 hover:bg-paper-deep"
            >
              <Thumb src={row.heroImage} alt="" className="h-12 w-9 shrink-0 rounded-md" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-ink">{row.name}</p>
                <p className="text-[11px] text-muted">
                  {row.size ? `${row.size} · ` : ""}
                  {row.interestCount} signals · {row.ordersCount} orders ·{" "}
                  {formatINR(row.revenuePaise / 100)}
                </p>
              </div>
              <SoftBadge tone="terracotta">{row.interestCount}</SoftBadge>
            </Link>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
