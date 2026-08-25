"use client";

import Link from "next/link";
import { useEffect, useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { RequireRole } from "@/components/require-role";
import {
  ListPagination,
  ListSearch,
  ListSelect,
} from "@/components/list-controls";
import {
  Button,
  PageHeader,
  Panel,
  SegmentedControl,
  StatusBadge,
  TableSkeleton,
} from "@/components/ui-kit";
import { Thumb } from "@/components/thumb";
import { useToast } from "@/components/toast";
import { consoleApi, type ApiOrder } from "@/lib/api";
import {
  OrderStatus,
  STATUS_LABEL,
  formatINR,
  formatDate,
} from "@/lib/mock-data";

const FILTERS: (OrderStatus | "ALL")[] = [
  "ALL",
  "PAID",
  "CONFIRMED",
  "PACKED",
  "SHIPPED",
  "DELIVERED",
  "PENDING_PAYMENT",
  "CANCELLED",
];

const PAGE_SIZE = 20;

function OrdersInner() {
  const toast = useToast();
  const params = useSearchParams();
  const initial = (params.get("status") as OrderStatus | null) || "ALL";
  const [status, setStatus] = useState<OrderStatus | "ALL">(
    FILTERS.includes(initial) ? initial : "ALL",
  );
  const [q, setQ] = useState("");
  const [qDebounced, setQDebounced] = useState("");
  const [sort, setSort] = useState("newest");
  const [page, setPage] = useState(1);
  const [list, setList] = useState<ApiOrder[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [tableKey, setTableKey] = useState(0);

  useEffect(() => {
    const t = setTimeout(() => setQDebounced(q), 250);
    return () => clearTimeout(t);
  }, [q]);

  useEffect(() => {
    setPage(1);
  }, [status, qDebounced, sort]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);

    consoleApi
      .listOrders({
        status: status === "ALL" ? undefined : status,
        q: qDebounced || undefined,
        page,
        pageSize: PAGE_SIZE,
        sort,
      })
      .then((res) => {
        if (cancelled) return;
        setList(res.items);
        setTotal(res.total);
        setTotalPages(res.totalPages);
        setTableKey((k) => k + 1);
      })
      .catch((e) => {
        if (!cancelled) toast.error((e as Error).message);
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, qDebounced, sort, page]);

  return (
    <>
      <PageHeader
        eyebrow="Operations"
        title="Orders"
        description="Browse and search orders — fulfillment is in Pick & Pack."
        actions={
          <Link href="/pick-pack">
            <Button size="sm">Pick & Pack desk</Button>
          </Link>
        }
      />

      <div className="console-toolbar">
        <div className="console-toolbar-filters">
          <SegmentedControl
            value={status}
            onChange={(v) => setStatus(v as typeof status)}
            options={FILTERS.map((f) => ({
              value: f,
              label: f === "ALL" ? "All" : STATUS_LABEL[f] || f,
            }))}
          />
        </div>
        <div className="console-toolbar-actions">
          <ListSearch
            value={q}
            onChange={setQ}
            placeholder="Order, phone, email…"
          />
          <ListSelect
            label="Sort"
            value={sort}
            onChange={setSort}
            options={[
              { value: "newest", label: "Newest" },
              { value: "oldest", label: "Oldest" },
              { value: "total_desc", label: "Total ↓" },
              { value: "total_asc", label: "Total ↑" },
            ]}
          />
        </div>
      </div>

      <Panel flush>
        {loading ? (
          <TableSkeleton rows={8} />
        ) : (
          <div className="overflow-x-auto">
              <table className="console-table min-w-[760px]">
                <thead>
                  <tr>
                    <th className="w-14" />
                    <th>Order</th>
                    <th>Customer</th>
                    <th>Status</th>
                    <th>Total</th>
                    <th>When</th>
                  </tr>
                </thead>
                <tbody key={tableKey} className="table-enter">
                  {list.map((o) => {
                    const seen = new Set<string>();
                    const images: string[] = [];
                    for (const item of o.items) {
                      const key = item.productId || item.productName || item.id;
                      if (seen.has(key)) continue;
                      seen.add(key);
                      if (item.imageUrl) images.push(item.imageUrl);
                    }
                    return (
                      <tr key={o.id}>
                        <td>
                          <div className="flex items-center -space-x-2">
                            {images.length === 0 ? (
                              <Thumb src={null} alt="" />
                            ) : (
                              images.slice(0, 3).map((src, i) => (
                                <Thumb
                                  key={`${o.id}-img-${i}`}
                                  src={src}
                                  alt=""
                                  className="ring-2 ring-[var(--glass-strong)]"
                                />
                              ))
                            )}
                            {images.length > 3 ? (
                              <span className="relative z-[1] flex h-11 w-9 shrink-0 items-center justify-center rounded-md bg-[rgba(148,163,184,0.16)] text-[10px] font-medium text-muted ring-2 ring-[var(--glass-strong)]">
                                +{images.length - 3}
                              </span>
                            ) : null}
                          </div>
                        </td>
                        <td>
                          <Link
                            href={`/orders/${o.id}`}
                            className="font-medium hover:text-terracotta"
                          >
                            {o.orderNumber}
                          </Link>
                          <p className="truncate text-[11px] text-muted">
                            {o.items[0]?.productName || "—"}
                            {o.items.length > 1
                              ? ` +${o.items.length - 1}`
                              : ""}
                          </p>
                        </td>
                        <td>
                          <p>{o.shipping.name || o.email}</p>
                          <p className="text-[11px] text-muted">
                            {o.shipping.city}
                            {o.shipping.state ? `, ${o.shipping.state}` : ""}
                          </p>
                        </td>
                        <td>
                          <StatusBadge
                            status={o.status}
                            label={
                              STATUS_LABEL[o.status as OrderStatus] || o.status
                            }
                          />
                        </td>
                        <td className="font-medium">
                          {formatINR(o.totalPaise / 100)}
                        </td>
                        <td className="text-muted">
                          {formatDate(o.createdAt)}
                        </td>
                      </tr>
                    );
                  })}
                  {list.length === 0 && (
                    <tr>
                      <td colSpan={6} className="!py-10 text-center text-muted">
                        No orders yet. Place one from the storefront.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
        )}
        {!loading ? (
          <ListPagination
            page={page}
            totalPages={totalPages}
            total={total}
            pageSize={PAGE_SIZE}
            onPageChange={setPage}
          />
        ) : null}
      </Panel>
    </>
  );
}

export default function OrdersPage() {
  return (
    <RequireRole roles={["OWNER", "ADMIN", "OPS", "VIEWER"]}>
      <Suspense fallback={<TableSkeleton rows={8} />}>
        <OrdersInner />
      </Suspense>
    </RequireRole>
  );
}
