"use client";

import { useEffect, useMemo, useState } from "react";
import { Panel, TableSkeleton } from "@/components/ui-kit";
import { useToast } from "@/components/toast";
import { consoleApi } from "@/lib/api";
import { formatDate } from "@/lib/mock-data";

export function AuditPanel() {
  const toast = useToast();
  const [rows, setRows] = useState<
    Awaited<ReturnType<typeof consoleApi.listAudit>>
  >([]);
  const [loading, setLoading] = useState(true);
  const [entityFilter, setEntityFilter] = useState("");

  useEffect(() => {
    consoleApi
      .listAudit()
      .then(setRows)
      .catch((e) => toast.error((e as Error).message))
      .finally(() => setLoading(false));
  }, [toast]);

  const filtered = useMemo(() => {
    const q = entityFilter.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        r.entity.toLowerCase().includes(q) ||
        r.action.toLowerCase().includes(q),
    );
  }, [rows, entityFilter]);

  return loading ? (
    <TableSkeleton />
  ) : (
    <Panel flush>
          <div className="border-b border-line px-3 py-2">
            <input
              className="field max-w-xs text-sm"
              placeholder="Filter by entity or action…"
              value={entityFilter}
              onChange={(e) => setEntityFilter(e.target.value)}
            />
          </div>
          <table className="console-table">
            <thead>
              <tr>
                <th>When</th>
                <th>Actor</th>
                <th>Action</th>
                <th>Entity</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => (
                <tr key={r.id}>
                  <td className="font-mono text-xs">{formatDate(r.createdAt)}</td>
                  <td className="text-xs">{r.actorEmail || "—"}</td>
                  <td className="font-medium">{r.action}</td>
                  <td className="text-xs text-muted">
                    {r.entity}
                    {r.entityId ? ` · ${r.entityId.slice(0, 8)}` : ""}
                  </td>
                </tr>
              ))}
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={4} className="!py-8 text-center text-muted">
                    No audit events match
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </Panel>
  );
}
