"use client";

import { useEffect, useState } from "react";
import { RequireRole } from "@/components/require-role";
import { PageHeader, Panel, TableSkeleton } from "@/components/ui-kit";
import { useToast } from "@/components/toast";
import { consoleApi } from "@/lib/api";
import { formatDate } from "@/lib/mock-data";

export default function AuditPage() {
  const toast = useToast();
  const [rows, setRows] = useState<
    Awaited<ReturnType<typeof consoleApi.listAudit>>
  >([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    consoleApi
      .listAudit()
      .then(setRows)
      .catch((e) => toast.error((e as Error).message))
      .finally(() => setLoading(false));
  }, [toast]);

  return (
    <RequireRole roles={["OWNER", "ADMIN"]} permission="audit">
      <PageHeader
        title="Audit"
        description="Role changes, suspend, catalog publish, inventory, expenses, and settings."
      />
      {loading ? (
        <TableSkeleton />
      ) : (
        <Panel flush>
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
              {rows.map((r) => (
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
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={4} className="!py-8 text-center text-muted">
                    No audit events yet
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </Panel>
      )}
    </RequireRole>
  );
}
