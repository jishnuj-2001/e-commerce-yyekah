"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { RequireRole } from "@/components/require-role";
import {
  EmptyState,
  PageHeader,
  Panel,
  SoftBadge,
} from "@/components/ui-kit";
import { useToast } from "@/components/toast";
import {
  consoleApi,
  type ApiShippingBoardItem,
} from "@/lib/api";
import { CircleLoader } from "@/components/loader";
import { formatDate } from "@/lib/mock-data";
import { orderDetailPath, pickPackHref, ROUTES } from "@/lib/routes";
import { usePollingResource } from "@/hooks/use-polling-resource";
import { ShippingSimPanel } from "./shipping-sim-panel";

function ShipmentTile({
  row,
  badge,
  active,
  onSelect,
}: {
  row: ApiShippingBoardItem;
  badge: ReactNode;
  active: boolean;
  onSelect: (packId: string) => void;
}) {
  return (
    <li>
      <button
        type="button"
        onClick={() => onSelect(row.packId)}
        className={`flex w-full flex-col items-start gap-0.5 px-1 py-2.5 text-left ${
          active ? "bg-[var(--accent-soft)]" : ""
        }`}
      >
        <span className="flex w-full items-center justify-between gap-2">
          <span className="text-sm font-medium">{row.orderNumber}</span>
          {badge}
        </span>
        <span className="text-[12px] text-ink">
          {row.customerName || "Customer"}
        </span>
        {row.customerEmail ? (
          <span className="w-full truncate text-[11px] text-muted">
            {row.customerEmail}
          </span>
        ) : null}
        <span className="text-[11px] text-muted">
          {row.latestScan?.status || row.packStatus}
          {row.latestScan?.location ? ` · ${row.latestScan.location}` : ""}
        </span>
        <span className="font-mono text-[11px] text-muted">{row.awbCode}</span>
      </button>
    </li>
  );
}

export default function ShippingPage() {
  const toast = useToast();
  const [live, setLive] = useState(false);
  const [simAfterPickup, setSimAfterPickup] = useState(false);
  const [provider, setProvider] = useState("simulator");
  const [items, setItems] = useState<ApiShippingBoardItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [focusOrderId, setFocusOrderId] = useState<string | null>(null);

  useEffect(() => {
    try {
      setFocusOrderId(
        new URLSearchParams(window.location.search).get("orderId"),
      );
    } catch {
      setFocusOrderId(null);
    }
  }, []);

  const load = useCallback(async () => {
    try {
      const [meta, board] = await Promise.all([
        consoleApi.shippingMeta(),
        consoleApi.shippingBoard(),
      ]);
      setProvider(meta.provider);
      setSimAfterPickup(Boolean(meta.simAfterPickup));
      setLive(board.live);
      setItems(board.items);
      setSelectedId((prev) => {
        if (prev && board.items.some((i) => i.packId === prev)) return prev;
        const focus = focusOrderId
          ? board.items.find((i) => i.orderId === focusOrderId)
          : null;
        return focus?.packId || board.items[0]?.packId || null;
      });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [focusOrderId, toast]);

  useEffect(() => {
    void load();
  }, [load]);

  usePollingResource(load, { intervalMs: 60_000, immediate: false });

  const selected = useMemo(
    () => items.find((i) => i.packId === selectedId) ?? null,
    [items, selectedId],
  );
  const transitItems = useMemo(
    () => items.filter((i) => i.lane !== "returned"),
    [items],
  );
  const returnedItems = useMemo(
    () => items.filter((i) => i.lane === "returned"),
    [items],
  );

  const showSim = simAfterPickup || provider === "simulator";
  const showLive = live || items.length > 0;

  async function selectPack(packId: string) {
    if (packId === selectedId && !detailLoading) return;
    const row = items.find((i) => i.packId === packId);
    setSelectedId(packId);
    setDetailLoading(true);
    try {
      if (row) await consoleApi.getOrder(row.orderId);
    } catch {
      /* board row is enough if order fetch fails */
    } finally {
      setDetailLoading(false);
    }
  }

  return (
    <RequireRole permission="pick_pack">
      <PageHeader
        eyebrow="Orders"
        title="Shipping"
        description={
          live
            ? "Live Delhivery status from courier scans (webhooks, refreshed about every minute)."
            : showSim
              ? "Delivery simulator — same scan ingest as production Delhivery."
              : "Packed shipments and courier scan status."
        }
        actions={
          <Link
            href={ROUTES.pickPack}
            className="text-xs text-[var(--accent)] hover:underline"
          >
            Pick & pack
          </Link>
        }
      />

      {showLive ? (
        <div className="mb-8 grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
          <Panel>
            <p className="text-[10px] font-medium uppercase tracking-wide text-muted">
              In transit
            </p>
            {loading && items.length === 0 ? (
              <p className="mt-3 text-xs text-muted">Loading shipments…</p>
            ) : transitItems.length === 0 ? (
              <EmptyState
                title="No labelled shipments"
                description="Generate a waybill on Pick & pack. Status appears here after pickup."
              />
            ) : (
              <ul className="mt-2 divide-y divide-line">
                {transitItems.map((row) => (
                  <ShipmentTile
                    key={row.packId}
                    row={row}
                    active={row.packId === selectedId}
                    onSelect={(id) => void selectPack(id)}
                    badge={<SoftBadge>{row.packLabel}</SoftBadge>}
                  />
                ))}
              </ul>
            )}
            {returnedItems.length > 0 ? (
              <>
                <p className="mt-5 text-[10px] font-medium uppercase tracking-wide text-muted">
                  Returned
                </p>
                <ul className="mt-2 divide-y divide-line">
                  {returnedItems.map((row) => (
                    <ShipmentTile
                      key={row.packId}
                      row={row}
                      active={row.packId === selectedId}
                      onSelect={(id) => void selectPack(id)}
                      badge={<SoftBadge tone="gold">RTO</SoftBadge>}
                    />
                  ))}
                </ul>
              </>
            ) : null}
          </Panel>
          <Panel className="relative min-h-[280px]">
            {detailLoading ? (
              <>
                <p className="text-[10px] uppercase tracking-wider text-muted">
                  Loading shipment
                </p>
                <h2 className="mt-1 text-sm font-semibold">
                  {selected?.orderNumber || "…"}
                  {selected?.packLabel ? ` · ${selected.packLabel}` : ""}
                </h2>
                <div className="flex min-h-[200px] items-center justify-center">
                  <CircleLoader label="Loading shipment…" />
                </div>
              </>
            ) : selected ? (
              <div>
                <p className="text-[10px] font-medium uppercase tracking-wide text-muted">
                  {selected.warehouseCode} · {selected.city || "In transit"}
                </p>
                <h2 className="mt-1 text-sm font-semibold">
                  {selected.orderNumber} · {selected.packLabel}
                </h2>
                <p className="mt-1 text-xs text-ink">
                  {selected.customerName || "Customer"}
                </p>
                {selected.customerEmail ? (
                  <p className="mt-0.5 text-xs text-muted">
                    {selected.customerEmail}
                  </p>
                ) : null}
                <p className="mt-1 text-xs text-muted">
                  {selected.courierName || "Courier"}
                </p>
                <p className="mt-2 font-mono text-sm">{selected.awbCode}</p>
                <ol className="mt-4 space-y-2 text-[12px]">
                  {selected.scans.length ? (
                    selected.scans.map((s, i) => (
                      <li
                        key={`${s.at}-${i}`}
                        className="border-b border-line/60 pb-2"
                      >
                        <span className="font-medium">{s.status}</span>
                        {s.location ? ` · ${s.location}` : ""}
                        <span className="text-muted">
                          {" "}
                          · {formatDate(s.at)}
                        </span>
                      </li>
                    ))
                  ) : (
                    <li className="text-muted">
                      No courier scans yet. Status updates when Delhivery
                      posts a scan.
                    </li>
                  )}
                </ol>
                <div className="mt-4 flex flex-wrap gap-3">
                  <Link
                    href={orderDetailPath(selected.orderId)}
                    className="text-xs text-[var(--accent)] hover:underline"
                  >
                    Order details
                  </Link>
                  <Link
                    href={pickPackHref({
                      order: selected.orderId,
                      pack: selected.packId,
                    })}
                    className="text-xs text-muted hover:underline"
                  >
                    Pick & pack
                  </Link>
                </div>
              </div>
            ) : (
              <p className="text-sm text-muted">
                Select a shipment to see courier scans.
              </p>
            )}
          </Panel>
        </div>
      ) : null}

      {showSim ? (
        <div className={showLive ? "border-t border-line pt-6" : ""}>
          {showLive ? (
            <h2 className="mb-3 text-sm font-semibold">Delivery simulator</h2>
          ) : null}
          <ShippingSimPanel />
        </div>
      ) : null}
    </RequireRole>
  );
}
