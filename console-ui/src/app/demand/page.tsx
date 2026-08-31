"use client";

import { useEffect, useState } from "react";
import { RequireRole } from "@/components/require-role";
import {
  EmptyState,
  PageHeader,
  Panel,
  SoftBadge,
  TableSkeleton,
} from "@/components/ui-kit";
import { useToast } from "@/components/toast";
import { consoleApi, type ApiProductInterest } from "@/lib/api";
import { formatDate } from "@/lib/mock-data";

export default function DemandPage() {
  const toast = useToast();
  const [rows, setRows] = useState<ApiProductInterest[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    consoleApi
      .listDemand()
      .then(setRows)
      .catch((e) => toast.error((e as Error).message))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <RequireRole roles={["OWNER", "ADMIN", "OPS"]}>
      <PageHeader
        eyebrow="Catalog"
        title="Demand"
        description="Interest signals for out-of-stock or upcoming pieces — read-only inbox."
      />

      <Panel>
        {loading ? (
          <TableSkeleton rows={6} />
        ) : rows.length === 0 ? (
          <EmptyState
            title="No interest yet"
            description="When shoppers leave an email for a product, it shows up here."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="console-table">
              <thead>
                <tr>
                  <th>When</th>
                  <th>Email</th>
                  <th>Product</th>
                  <th>Size</th>
                  <th>Note</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td className="whitespace-nowrap text-muted">
                      {formatDate(r.createdAt)}
                    </td>
                    <td>
                      <p className="font-medium text-ink">{r.email}</p>
                      {r.userId ? (
                        <span className="mt-1 inline-block">
                          <SoftBadge>Account</SoftBadge>
                        </span>
                      ) : null}
                    </td>
                    <td>
                      <p className="font-medium text-ink">{r.product.name}</p>
                      <p className="font-mono text-[11px] text-muted">
                        {r.product.slug}
                      </p>
                      {r.collectionId ? (
                        <p className="mt-0.5 text-[11px] text-muted">
                          Collection {r.collectionId}
                        </p>
                      ) : null}
                    </td>
                    <td className="text-muted">{r.size || "—"}</td>
                    <td className="max-w-xs text-sm text-ink-soft">
                      {r.note || "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </RequireRole>
  );
}
