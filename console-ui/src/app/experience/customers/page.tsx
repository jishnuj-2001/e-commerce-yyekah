"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth-provider";
import { RequireRole } from "@/components/require-role";
import {
  ListPagination,
  ListSearch,
  ListSelect,
} from "@/components/list-controls";
import {
  Button,
  EmptyState,
  PageHeader,
  Panel,
  SoftBadge,
  TableSkeleton,
} from "@/components/ui-kit";
import { useToast } from "@/components/toast";
import { consoleApi } from "@/lib/api";
import { formatINR } from "@/lib/mock-data";
import {
  customerMetaLine,
  customerPrimaryLabel,
  customerProfileKey,
} from "@/lib/customer-display";

const PAGE_SIZE = 20;

type CustomerRow = {
  email: string;
  name: string | null;
  phone: string | null;
  city: string | null;
  orders: number;
  spentPaise: number;
  lastOrderAt: string | null;
  userId: string | null;
  registered: boolean;
  emailVerified: boolean;
  announceEmailOptIn: boolean | null;
  source: "account" | "order_only" | "both";
};

export default function CustomersPage() {
  const router = useRouter();
  const toast = useToast();
  const { ready } = useAuth();
  const [rows, setRows] = useState<CustomerRow[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [qDebounced, setQDebounced] = useState("");
  const [sort, setSort] = useState("recent");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const t = setTimeout(() => setQDebounced(q), 200);
    return () => clearTimeout(t);
  }, [q]);

  useEffect(() => {
    setPage(1);
  }, [qDebounced, sort]);

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    consoleApi
      .listCustomers({
        q: qDebounced || undefined,
        page,
        pageSize: PAGE_SIZE,
        sort,
      })
      .then((res) => {
        if (cancelled) return;
        setRows(res.items);
        setTotal(res.total);
        setTotalPages(res.totalPages);
      })
      .catch((e) => {
        if (!cancelled) {
          const msg = (e as Error).message || "Could not load customers";
          setLoadError(msg);
          setRows([]);
          toast.error(msg);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, qDebounced, sort, page]);

  return (
    <RequireRole permission="customers">
      <PageHeader
        eyebrow="Experience"
        title="Customers"
        description="Storefront accounts (email login) and order history."
      />

      <Panel flush className="overflow-hidden">
        <div className="sticky top-0 z-[1] border-b border-line bg-[var(--paper-deep)]/95 backdrop-blur-sm">
          <div className="flex flex-wrap items-center gap-2 px-3 py-2">
            <ListSearch
              value={q}
              onChange={setQ}
              placeholder="Search email, phone, name…"
            />
            <ListSelect
              label="Sort"
              value={sort}
              onChange={setSort}
              options={[
                { value: "recent", label: "Recent" },
                { value: "spent", label: "Spent" },
                { value: "orders", label: "Orders" },
              ]}
            />
          </div>
        </div>

          {loading ? (
            <TableSkeleton rows={8} />
          ) : loadError ? (
            <EmptyState
              title="Could not load customers"
              description={loadError}
              action={
                <Button size="sm" variant="secondary" onClick={() => setPage(1)}>
                  Retry
                </Button>
              }
            />
          ) : (
            <div className="console-table-wrap overflow-x-auto">
            <table className="console-table min-w-[720px]">
              <thead>
                <tr>
                  <th>Customer</th>
                  <th>Status</th>
                  <th>Orders</th>
                  <th>Spent</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const profileKey = customerProfileKey(r);
                  return (
                  <tr
                    key={profileKey}
                    className="cursor-pointer hover:bg-cream-muted/30"
                    onClick={() =>
                      router.push(
                        `/experience/customers/${encodeURIComponent(profileKey)}`,
                      )
                    }
                  >
                    <td>
                      <p className="font-medium">{customerPrimaryLabel(r)}</p>
                      <p className="text-[11px] text-muted">
                        {customerMetaLine(r)}
                      </p>
                    </td>
                    <td>
                      <div className="flex flex-wrap gap-1">
                        {r.registered || r.emailVerified ? (
                          <SoftBadge tone="olive">Registered</SoftBadge>
                        ) : null}
                        {r.announceEmailOptIn ? (
                          <SoftBadge tone="terracotta">Opt-in</SoftBadge>
                        ) : null}
                      </div>
                    </td>
                    <td>{r.orders}</td>
                    <td>{formatINR(r.spentPaise / 100)}</td>
                  </tr>
                  );
                })}
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={4} className="!py-8 text-center text-muted">
                      No customers match your search.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
            </div>
          )}
          <ListPagination
            page={page}
            totalPages={totalPages}
            total={total}
            pageSize={PAGE_SIZE}
            onPageChange={setPage}
          />
      </Panel>
    </RequireRole>
  );
}
