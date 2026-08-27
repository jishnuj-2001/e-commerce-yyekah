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
import { OrderLineThumbs } from "@/components/order-line-thumbs";
import { useToast } from "@/components/toast";
import { consoleApi, type ApiOrder, type ApiWarehouse } from "@/lib/api";
import {
  OrderStatus,
  STATUS_LABEL,
  formatINR,
  formatDate,
} from "@/lib/mock-data";
import { orderPackSummary } from "@/components/order-fulfillment-packs";

const FILTERS: (OrderStatus | "ALL")[] = [
  "ALL",
  "PAID",
  "CONFIRMED",
  "PACKED",
  "PARTIALLY_SHIPPED",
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
  const [q, setQ] = useState(() => params.get("q") || "");
  const [qDebounced, setQDebounced] = useState(() => params.get("q") || "");
  const [sort, setSort] = useState("newest");
  const [page, setPage] = useState(1);
  const [list, setList] = useState<ApiOrder[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [tableKey, setTableKey] = useState(0);
  const [warehouses, setWarehouses] = useState<ApiWarehouse[]>([]);
  const [warehouseId, setWarehouseId] = useState("ALL");

  useEffect(() => {
    void consoleApi
      .listWarehouses({ activeOnly: true })
      .then(setWarehouses)
      .catch(() => {});
  }, []);

  useEffect(() => {
    const t = setTimeout(() => setQDebounced(q), 250);
    return () => clearTimeout(t);
  }, [q]);

  useEffect(() => {
    setPage(1);
  }, [status, qDebounced, sort, warehouseId]);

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
        warehouseId: warehouseId === "ALL" ? undefined : warehouseId,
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
  }, [status, qDebounced, sort, page, warehouseId]);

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
            placeholder="Order, AWB, phone, email…"
          />
          <ListSelect
            label="Warehouse"
            value={warehouseId}
            onChange={setWarehouseId}
            options={[
              { value: "ALL", label: "All WH" },
              ...warehouses.map((w) => ({
                value: w.id,
                label: w.code,
              })),
            ]}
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
              <table className="console-table min-w-[900px]">
                <thead>
                  <tr>
                    <th className="w-14" />
                    <th>Order</th>
                    <th>Customer</th>
                    <th>WH / Packs</th>
                    <th>Courier / AWB</th>
                    <th>Status</th>
                    <th>Total</th>
                    <th>When</th>
                  </tr>
                </thead>
                <tbody key={tableKey} className="table-enter">
                  {list.map((o) => {
                    const packInfo = orderPackSummary(o);
                    return (
                      <tr key={o.id}>
                        <td>
                          <OrderLineThumbs items={o.items} />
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
                          {packInfo.packCount > 1 ? (
                            <p className="mt-1 text-[10px] uppercase tracking-wide text-muted">
                              {packInfo.packCount} packs
                            </p>
                          ) : null}
                        </td>
                        <td>
                          <p>{o.shipping.name || o.email}</p>
                          <p className="text-[11px] text-muted">
                            {o.shipping.city}
                            {o.shipping.state ? `, ${o.shipping.state}` : ""}
                          </p>
                        </td>
                        <td className="text-xs">{packInfo.whLabel}</td>
                        <td className="max-w-[140px] truncate text-xs">
                          {packInfo.awbLabel}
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
                      <td colSpan={8} className="!py-10 text-center text-muted">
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
