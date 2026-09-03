"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { RequireRole } from "@/components/require-role";
import { ListSearch, ListSelect } from "@/components/list-controls";
import { Thumb } from "@/components/thumb";
import {
  Button,
  EmptyState,
  PageHeader,
  Panel,
  SoftBadge,
  TableSkeleton,
} from "@/components/ui-kit";
import { useToast } from "@/components/toast";
import { consoleApi, type ApiDemandSummaryRow, type ApiProductInterest } from "@/lib/api";
import { ROUTES } from "@/lib/routes";
import { formatDate, formatINR } from "@/lib/mock-data";

export default function DemandPage() {
  const toast = useToast();
  const [summary, setSummary] = useState<ApiDemandSummaryRow[]>([]);
  const [signals, setSignals] = useState<ApiProductInterest[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [qDebounced, setQDebounced] = useState("");
  const [sort, setSort] = useState<"interest" | "revenue" | "recent">("interest");
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setQDebounced(q), 200);
    return () => clearTimeout(t);
  }, [q]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    Promise.all([
      consoleApi.demandSummary({ sort, q: qDebounced || undefined }),
      consoleApi.listDemand(),
    ])
      .then(([sum, raw]) => {
        if (cancelled) return;
        setSummary(sum.items);
        setSignals(raw);
      })
      .catch((e) => toast.error((e as Error).message))
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sort, qDebounced]);

  const selectedSignals = useMemo(() => {
    if (!selectedKey) return [];
    const [productId, variantPart] = selectedKey.split(":");
    return signals.filter((s) => {
      if (s.productId !== productId) return false;
      const vKey = s.variantId || s.size || "any";
      return vKey === variantPart;
    });
  }, [selectedKey, signals]);

  function exportCsv() {
    const header =
      "product,name,sku,size,interestCount,uniqueEmails,orders,revenuePaise,lastInterestAt";
    const lines = summary.map((r) =>
      [
        r.productId,
        r.name,
        r.sku || "",
        r.size || "",
        r.interestCount,
        r.uniqueEmails,
        r.ordersCount,
        r.revenuePaise,
        r.lastInterestAt,
      ]
        .map((c) => `"${String(c).replace(/"/g, '""')}"`)
        .join(","),
    );
    const blob = new Blob([[header, ...lines].join("\n")], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "demand-summary.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <RequireRole roles={["OWNER", "ADMIN", "OPS"]} permission="catalog">
      <PageHeader
        eyebrow="Catalog"
        title="Demand"
        description="Merchandising signals for sold-through SKUs — interest for future collections, not restock alerts."
        actions={
          summary.length > 0 ? (
            <Button size="sm" variant="secondary" onClick={exportCsv}>
              Export CSV
            </Button>
          ) : null
        }
      />

      <Panel flush className="overflow-hidden">
        <div className="sticky top-0 z-[1] border-b border-line bg-[var(--paper-deep)]/95 backdrop-blur-sm">
          <div className="flex flex-wrap items-center gap-2 px-3 py-2">
            <ListSearch
              value={q}
              onChange={setQ}
              placeholder="Search products…"
            />
            <ListSelect
              label="Sort"
              value={sort}
              onChange={(v) => setSort(v as typeof sort)}
              options={[
                { value: "interest", label: "Interest" },
                { value: "revenue", label: "Revenue" },
                { value: "recent", label: "Recent" },
              ]}
            />
          </div>
        </div>
        {loading ? (
          <TableSkeleton rows={6} />
        ) : summary.length === 0 ? (
          <EmptyState
            title="No demand signals yet"
            description="When shoppers show interest on sold-through sizes, product tiles appear here."
          />
        ) : (
          <div className="grid gap-3 p-3 sm:grid-cols-2 xl:grid-cols-3">
            {summary.map((row) => {
              const key = `${row.productId}:${row.variantId || row.size || "any"}`;
              const active = selectedKey === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSelectedKey(active ? null : key)}
                  className={`interactive text-left rounded-[10px] border p-3 transition ${
                    active
                      ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                      : "border-line bg-surface-solid hover:border-line-strong"
                  }`}
                >
                  <div className="flex gap-3">
                    <Thumb
                      src={row.heroImage}
                      alt=""
                      className="h-16 w-12 shrink-0 rounded-md"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-ink">{row.name}</p>
                      {row.collectionTitle ? (
                        <p className="truncate text-[11px] text-muted">{row.collectionTitle}</p>
                      ) : null}
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {row.size ? (
                          <SoftBadge tone="gold">{row.size}</SoftBadge>
                        ) : null}
                        {row.sku ? (
                          <span className="font-mono text-[10px] text-muted">{row.sku}</span>
                        ) : null}
                        <SoftBadge tone="terracotta">{row.interestCount} signals</SoftBadge>
                      </div>
                      <p className="mt-2 text-[11px] text-muted">
                        {row.ordersCount} orders · {formatINR(row.revenuePaise / 100)} ·{" "}
                        {row.uniqueEmails} emails
                      </p>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </Panel>

      {selectedKey && selectedSignals.length > 0 ? (
        <Panel className="mt-3" flush>
          <div className="border-b border-line px-3.5 py-2.5">
            <p className="text-sm font-semibold text-ink">Interest signals</p>
            <p className="text-xs text-muted">
              {selectedSignals.length} submission{selectedSignals.length === 1 ? "" : "s"}
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="console-table">
              <thead>
                <tr>
                  <th>When</th>
                  <th>Email</th>
                  <th>Note</th>
                </tr>
              </thead>
              <tbody>
                {selectedSignals.map((r) => (
                  <tr key={r.id}>
                    <td className="whitespace-nowrap text-muted">
                      {formatDate(r.createdAt)}
                    </td>
                    <td className="font-medium text-ink">{r.email}</td>
                    <td className="text-sm text-muted">{r.note || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="border-t border-line px-3.5 py-2.5">
            <Link
              href={`${ROUTES.catalog}/${selectedSignals[0]?.productId}`}
              className="text-xs font-medium text-[var(--accent)] hover:underline"
            >
              Open in catalog →
            </Link>
          </div>
        </Panel>
      ) : null}
    </RequireRole>
  );
}
