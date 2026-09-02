"use client";

import Link from "next/link";
import { Thumb } from "@/components/thumb";
import { StatusBadge } from "@/components/ui-kit";
import { STATUS_LABEL, OrderStatus, formatINR, formatDate } from "@/lib/mock-data";
import { ROUTES } from "@/lib/routes";

type RecentOrder = {
  id: string;
  orderNumber: string;
  email: string;
  name: string | null;
  status: string;
  totalPaise: number;
  createdAt: string;
  imageUrl?: string | null;
  productImages?: string[];
};

type TopProduct = {
  productId?: string | null;
  name: string;
  imageUrl?: string | null;
  units: number;
  revenuePaise: number;
};

export function DashboardRecentOrders({ orders }: { orders: RecentOrder[] }) {
  if (!orders.length) {
    return (
      <p className="px-4 py-8 text-center text-sm text-muted">No orders yet.</p>
    );
  }
  return (
    <ul className="divide-y divide-line">
      {orders.slice(0, 8).map((o) => {
        const images =
          o.productImages?.length ? o.productImages : o.imageUrl ? [o.imageUrl] : [];
        return (
          <li key={o.id}>
            <Link
              href={`/orders/${o.id}`}
              className="interactive flex items-center gap-3 px-4 py-3 hover:bg-paper-deep"
            >
              <div className="flex shrink-0 -space-x-2">
                {images.length === 0 ? (
                  <Thumb src={null} alt="" className="h-11 w-9" />
                ) : (
                  images.slice(0, 3).map((src, i) => (
                    <Thumb
                      key={`${o.id}-${i}`}
                      src={src}
                      alt=""
                      className="h-11 w-9 ring-2 ring-surface-solid"
                    />
                  ))
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-mono text-xs font-semibold text-ink">
                  {o.orderNumber}
                </p>
                <p className="truncate text-[11px] text-muted">
                  {o.name || o.email} · {formatDate(o.createdAt)}
                </p>
              </div>
              <div className="hidden shrink-0 sm:block">
                <StatusBadge
                  status={o.status}
                  label={STATUS_LABEL[o.status as OrderStatus] || o.status}
                />
              </div>
              <p className="shrink-0 font-mono text-xs font-medium text-ink">
                {formatINR(o.totalPaise / 100)}
              </p>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function DashboardTopProducts({ products }: { products: TopProduct[] }) {
  if (!products.length) {
    return (
      <p className="px-4 py-8 text-center text-sm text-muted">
        No paid units in range.
      </p>
    );
  }
  return (
    <ul className="divide-y divide-line">
      {products.slice(0, 6).map((p, i) => (
        <li key={p.productId || p.name}>
          <Link
            href={p.productId ? `${ROUTES.catalog}/${p.productId}` : ROUTES.catalog}
            className="interactive flex items-center gap-3 px-4 py-3 hover:bg-paper-deep"
          >
            <span className="w-5 shrink-0 text-center font-mono text-[11px] text-muted">
              {i + 1}
            </span>
            <Thumb src={p.imageUrl} alt="" className="h-11 w-9 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-ink">{p.name}</p>
              <p className="text-[11px] text-muted">{p.units} units sold</p>
            </div>
            <p className="shrink-0 font-mono text-xs text-ink">
              {formatINR(p.revenuePaise / 100)}
            </p>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function DashboardAlerts({
  alerts,
}: {
  alerts: { id: string; title: string; href?: string | null }[];
}) {
  return (
    <div className="rounded-[10px] border border-line bg-surface-solid">
      <div className="border-b border-line px-4 py-3">
        <p className="text-sm font-semibold text-ink">Needs attention</p>
      </div>
      {alerts.length === 0 ? (
        <p className="px-4 py-6 text-sm text-muted">All quiet — nothing queued.</p>
      ) : (
        <ul className="divide-y divide-line">
          {alerts.slice(0, 5).map((a) => (
            <li key={a.id}>
              <Link
                href={a.href || "/"}
                className="interactive block px-4 py-2.5 text-sm text-ink hover:bg-paper-deep hover:text-[var(--accent)]"
              >
                {a.title}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
