"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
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
  SoftBadge,
  TableSkeleton,
  SegmentedControl,
} from "@/components/ui-kit";
import { Thumb } from "@/components/thumb";
import { useToast } from "@/components/toast";
import {
  consoleApi,
  type ApiInventoryRow,
  type InventoryAdjustment,
} from "@/lib/api";
import { formatDate } from "@/lib/mock-data";

const PAGE_SIZE = 25;
const HISTORY_PAGE_SIZE = 10;

type Tab = "stock" | "adjustments" | "goods-in";

export default function InventoryPage() {
  const toast = useToast();
  const [tab, setTab] = useState<Tab>("stock");
  const [rows, setRows] = useState<ApiInventoryRow[]>([]);
  const [pending, setPending] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [qDebounced, setQDebounced] = useState("");
  const [lowOnly, setLowOnly] = useState(false);
  const [sort, setSort] = useState("name");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [historyRow, setHistoryRow] = useState<ApiInventoryRow | null>(null);
  const [historyItems, setHistoryItems] = useState<InventoryAdjustment[]>([]);
  const [historyPage, setHistoryPage] = useState(1);
  const [historyTotalPages, setHistoryTotalPages] = useState(1);
  const [historyTotal, setHistoryTotal] = useState(0);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [portalReady, setPortalReady] = useState(false);

  const [globalAdj, setGlobalAdj] = useState<InventoryAdjustment[]>([]);
  const [globalAdjPage, setGlobalAdjPage] = useState(1);
  const [globalAdjTotalPages, setGlobalAdjTotalPages] = useState(1);
  const [globalAdjTotal, setGlobalAdjTotal] = useState(0);
  const [globalAdjLoading, setGlobalAdjLoading] = useState(false);

  const [goodsVariantId, setGoodsVariantId] = useState("");
  const [goodsQty, setGoodsQty] = useState("1");
  const [goodsNote, setGoodsNote] = useState("");
  const [goodsBusy, setGoodsBusy] = useState(false);
  const [skuOptions, setSkuOptions] = useState<ApiInventoryRow[]>([]);
  const [warehouses, setWarehouses] = useState<
    { id: string; code: string; name: string; isPrimary: boolean }[]
  >([]);
  const [warehouseId, setWarehouseId] = useState("");

  async function load(silent = false) {
    if (!silent) setLoading(true);
    try {
      const res = await consoleApi.listInventory({
        lowStock: lowOnly || undefined,
        q: qDebounced || undefined,
        page,
        pageSize: PAGE_SIZE,
        sort,
        warehouseId: warehouseId || undefined,
      });
      setRows(res.items);
      setTotal(res.total);
      setTotalPages(res.totalPages);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  async function loadSkuOptions() {
    try {
      const res = await consoleApi.listInventory({
        page: 1,
        pageSize: 100,
        sort: "sku",
        warehouseId: warehouseId || undefined,
      });
      setSkuOptions(res.items);
      if (!goodsVariantId && res.items[0]) {
        setGoodsVariantId(res.items[0].id);
      }
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  async function loadGlobalAdjustments(p = 1) {
    setGlobalAdjLoading(true);
    try {
      const res = await consoleApi.listInventoryAdjustments({
        page: p,
        pageSize: HISTORY_PAGE_SIZE,
      });
      setGlobalAdj(res.items);
      setGlobalAdjPage(res.page);
      setGlobalAdjTotalPages(res.totalPages);
      setGlobalAdjTotal(res.total);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setGlobalAdjLoading(false);
    }
  }

  useEffect(() => {
    void consoleApi
      .listWarehouses({ activeOnly: true })
      .then((rows) => {
        setWarehouses(rows);
        const primary = rows.find((w) => w.isPrimary) ?? rows[0];
        if (primary) setWarehouseId(primary.id);
      })
      .catch((e) => toast.error((e as Error).message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => setPortalReady(true), []);

  useEffect(() => {
    if (!historyRow) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeHistory();
    };
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [historyRow]);

  useEffect(() => {
    const t = setTimeout(() => setQDebounced(q), 250);
    return () => clearTimeout(t);
  }, [q]);

  useEffect(() => {
    setPage(1);
  }, [qDebounced, lowOnly, sort, warehouseId]);

  useEffect(() => {
    if (tab === "stock" && warehouseId) void load(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qDebounced, lowOnly, sort, page, tab, warehouseId]);

  useEffect(() => {
    if (tab === "adjustments") void loadGlobalAdjustments(1);
    if (tab === "goods-in" && warehouseId) void loadSkuOptions();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, warehouseId]);

  async function adjust(variantId: string, sku: string, delta: number) {
    if (!warehouseId) {
      toast.error("Select a warehouse first");
      return;
    }
    setPending(`${variantId}:${delta > 0 ? "inc" : "dec"}`);
    try {
      await consoleApi.adjustInventory({
        variantId,
        delta,
        reason: delta > 0 ? "received" : "recount",
        warehouseId,
      });
      await load(true);
      if (historyRow?.id === variantId) {
        await loadHistory(historyRow, historyPage, true);
      }
      toast.success(`${sku} ${delta > 0 ? "+" : ""}${delta}`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setPending(null);
    }
  }

  async function loadHistory(
    row: ApiInventoryRow,
    histPage = 1,
    silent = false,
  ) {
    if (!silent) setHistoryLoading(true);
    try {
      const res = await consoleApi.listInventoryAdjustments({
        variantId: row.id,
        page: histPage,
        pageSize: HISTORY_PAGE_SIZE,
      });
      setHistoryItems(res.items);
      setHistoryPage(res.page);
      setHistoryTotalPages(res.totalPages);
      setHistoryTotal(res.total);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setHistoryLoading(false);
    }
  }

  async function openHistory(row: ApiInventoryRow) {
    setHistoryRow(row);
    setHistoryPage(1);
    await loadHistory(row, 1);
  }

  function closeHistory() {
    setHistoryRow(null);
  }

  async function submitGoodsIn() {
    const qty = Number(goodsQty);
    if (!warehouseId) {
      toast.error("Select a warehouse for goods-in");
      return;
    }
    if (!goodsVariantId || !Number.isFinite(qty) || qty <= 0) {
      toast.error("Choose a SKU and enter a positive quantity");
      return;
    }
    setGoodsBusy(true);
    try {
      const sku =
        skuOptions.find((r) => r.id === goodsVariantId)?.sku || goodsVariantId;
      await consoleApi.adjustInventory({
        variantId: goodsVariantId,
        delta: Math.floor(qty),
        reason: "received",
        note: goodsNote.trim() || undefined,
        warehouseId,
      });
      toast.success(`Received +${Math.floor(qty)} on ${sku}`);
      setGoodsQty("1");
      setGoodsNote("");
      await loadSkuOptions();
      if (tab === "stock") await load(true);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setGoodsBusy(false);
    }
  }

  return (
    <RequireRole roles={["OWNER", "ADMIN", "OPS"]}>
      <PageHeader
        eyebrow="Stock"
        title="Inventory"
        description="On-hand, reserved, available — plus goods-in for studio receives."
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <ListSelect
          label="Warehouse"
          value={warehouseId}
          onChange={setWarehouseId}
          options={warehouses.map((w) => ({
            value: w.id,
            label: `${w.code}${w.isPrimary ? " (primary)" : ""}`,
          }))}
        />
      </div>

      <SegmentedControl
        className="mb-4"
        value={tab}
        onChange={(v) => setTab(v as Tab)}
        options={[
          { value: "stock", label: "Stock" },
          { value: "adjustments", label: "Adjustments" },
          { value: "goods-in", label: "Goods in" },
        ]}
      />

      {tab === "stock" && (
        <>
          <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <SegmentedControl
                value={lowOnly ? "low" : "all"}
                onChange={(v) => setLowOnly(v === "low")}
                options={[
                  { value: "all", label: "All" },
                  { value: "low", label: "Low stock" },
                ]}
              />
              <ListSelect
                label="Sort"
                value={sort}
                onChange={setSort}
                options={[
                  { value: "name", label: "Product" },
                  { value: "sku", label: "SKU" },
                  { value: "available_asc", label: "Available ↑" },
                  { value: "available_desc", label: "Available ↓" },
                ]}
              />
            </div>
            <ListSearch
              value={q}
              onChange={setQ}
              placeholder="SKU or product…"
            />
          </div>

          <Panel flush>
            <div className="overflow-x-auto">
              {loading ? (
                <TableSkeleton rows={8} />
              ) : (
                <table className="console-table min-w-[720px]">
                  <thead>
                    <tr>
                      <th className="w-14" />
                      <th>SKU</th>
                      <th>Product</th>
                      <th>Size</th>
                      <th>On hand</th>
                      <th>Reserved</th>
                      <th>Available</th>
                      <th className="text-right">Adjust</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => {
                      const decBusy = pending === `${r.id}:dec`;
                      const incBusy = pending === `${r.id}:inc`;
                      const rowBusy = decBusy || incBusy;
                      return (
                        <tr key={r.id}>
                          <td>
                            <Thumb src={r.imageUrl} alt="" className="h-12 w-9" />
                          </td>
                          <td className="font-mono text-[11px] font-medium">
                            {r.sku}
                          </td>
                          <td>{r.product.name}</td>
                          <td>{r.size}</td>
                          <td>{r.onHand}</td>
                          <td className="text-muted">{r.reserved}</td>
                          <td>
                            <div className="flex items-center gap-1.5">
                              <span
                                className={
                                  r.isLow ? "font-medium text-terracotta" : ""
                                }
                              >
                                {r.available}
                              </span>
                              {r.isLow && (
                                <SoftBadge tone="terracotta">Low</SoftBadge>
                              )}
                            </div>
                          </td>
                          <td>
                            <div className="row-actions ml-auto">
                              <Button
                                size="sm"
                                variant="secondary"
                                className="w-10"
                                loading={decBusy}
                                disabled={rowBusy && !decBusy}
                                onClick={() => adjust(r.id, r.sku, -1)}
                              >
                                −1
                              </Button>
                              <Button
                                size="sm"
                                variant="secondary"
                                className="w-10"
                                loading={incBusy}
                                disabled={rowBusy && !incBusy}
                                onClick={() => adjust(r.id, r.sku, 1)}
                              >
                                +1
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => void openHistory(r)}
                              >
                                History
                              </Button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {rows.length === 0 && (
                      <tr>
                        <td
                          colSpan={8}
                          className="!py-10 text-center text-muted"
                        >
                          No SKUs match.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              )}
            </div>
            <ListPagination
              page={page}
              totalPages={totalPages}
              total={total}
              pageSize={PAGE_SIZE}
              onPageChange={setPage}
            />
          </Panel>

        </>
      )}

      {portalReady &&
        historyRow &&
        createPortal(
          <div
            className="fixed inset-0 z-[320] flex items-end justify-center p-3 sm:items-center sm:p-4"
            role="presentation"
          >
            <button
              type="button"
              className="absolute inset-0 bg-ink/35 backdrop-blur-md"
              aria-label="Dismiss history"
              onClick={closeHistory}
            />
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="inventory-history-title"
              className="glass-panel relative z-10 flex max-h-[min(36rem,88vh)] w-full max-w-2xl flex-col overflow-hidden !rounded-[22px] !shadow-[0_24px_64px_rgba(15,23,42,0.18)] animate-fade-up"
            >
              <div className="flex shrink-0 flex-wrap items-start justify-between gap-2 border-b border-line/70 px-5 py-4">
                <div className="min-w-0">
                  <p className="text-[10px] font-medium uppercase tracking-[0.16em] text-muted">
                    Stock
                  </p>
                  <h2
                    id="inventory-history-title"
                    className="mt-1 text-lg font-semibold tracking-tight text-ink"
                  >
                    Adjustment history
                  </h2>
                  <p className="mt-0.5 truncate text-xs text-muted">
                    {historyRow.sku} · {historyRow.product.name} ·{" "}
                    {historyRow.size}
                  </p>
                </div>
                <Button size="sm" variant="ghost" onClick={closeHistory}>
                  Close
                </Button>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto">
                {historyLoading ? (
                  <TableSkeleton rows={6} />
                ) : historyItems.length === 0 ? (
                  <p className="px-5 py-8 text-center text-sm text-muted">
                    No adjustments recorded yet.
                  </p>
                ) : (
                  <table className="console-table text-xs">
                    <thead>
                      <tr>
                        <th>When</th>
                        <th>Delta</th>
                        <th>Reason</th>
                        <th>Note</th>
                        <th>By</th>
                      </tr>
                    </thead>
                    <tbody>
                      {historyItems.map((a) => (
                        <tr key={a.id}>
                          <td className="whitespace-nowrap">
                            {formatDate(a.createdAt)}
                          </td>
                          <td
                            className={
                              a.delta > 0
                                ? "font-medium text-olive"
                                : a.delta < 0
                                  ? "font-medium text-terracotta"
                                  : ""
                            }
                          >
                            {a.delta > 0 ? "+" : ""}
                            {a.delta}
                          </td>
                          <td>{a.reason}</td>
                          <td className="text-muted">{a.note || "—"}</td>
                          <td className="text-muted">{a.createdBy || "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
              {historyTotalPages > 1 && !historyLoading ? (
                <div className="shrink-0">
                  <ListPagination
                    page={historyPage}
                    totalPages={historyTotalPages}
                    total={historyTotal}
                    pageSize={HISTORY_PAGE_SIZE}
                    onPageChange={(p) => {
                      if (historyRow) void loadHistory(historyRow, p);
                    }}
                  />
                </div>
              ) : null}
            </div>
          </div>,
          document.body,
        )}

      {tab === "adjustments" && (
        <Panel flush>
          {globalAdjLoading ? (
            <TableSkeleton rows={6} />
          ) : (
            <>
              <table className="console-table">
                <thead>
                  <tr>
                    <th>When</th>
                    <th>SKU</th>
                    <th>Delta</th>
                    <th>Reason</th>
                    <th>Note</th>
                    <th>By</th>
                  </tr>
                </thead>
                <tbody>
                  {globalAdj.map((a) => (
                    <tr key={a.id}>
                      <td className="whitespace-nowrap">
                        {formatDate(a.createdAt)}
                      </td>
                      <td className="font-mono text-[11px]">
                        {a.sku || a.variantId}
                      </td>
                      <td
                        className={
                          a.delta > 0
                            ? "font-medium text-olive"
                            : a.delta < 0
                              ? "font-medium text-terracotta"
                              : ""
                        }
                      >
                        {a.delta > 0 ? "+" : ""}
                        {a.delta}
                      </td>
                      <td>{a.reason}</td>
                      <td className="text-muted">{a.note || "—"}</td>
                      <td className="text-muted">{a.createdBy || "—"}</td>
                    </tr>
                  ))}
                  {globalAdj.length === 0 && (
                    <tr>
                      <td colSpan={6} className="!py-10 text-center text-muted">
                        No adjustments yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
              <ListPagination
                page={globalAdjPage}
                totalPages={globalAdjTotalPages}
                total={globalAdjTotal}
                pageSize={HISTORY_PAGE_SIZE}
                onPageChange={(p) => void loadGlobalAdjustments(p)}
              />
            </>
          )}
        </Panel>
      )}

      {tab === "goods-in" && (
        <Panel className="max-w-lg">
          <h2 className="text-base font-semibold text-ink">Receive stock</h2>
          <p className="mt-1 text-xs text-muted">
            Records an inventory adjustment into the selected warehouse with
            reason <code>received</code>.
          </p>
          <label className="mt-4 block">
            <span className="text-xs font-medium text-muted">Warehouse</span>
            <ListSelect
              className="mt-1 w-full"
              value={warehouseId}
              onChange={setWarehouseId}
              options={warehouses.map((w) => ({
                value: w.id,
                label: `${w.code} — ${w.name}`,
              }))}
            />
          </label>
          <label className="mt-4 block">
            <span className="text-xs font-medium text-muted">
              SKU
            </span>
            <ListSelect
              className="mt-1 w-full"
              value={goodsVariantId}
              onChange={setGoodsVariantId}
              searchable
              options={skuOptions.map((r) => ({
                value: r.id,
                label: r.sku,
                detail: `${r.product.name} (${r.size}) · on hand ${r.onHand}`,
              }))}
            />
          </label>
          <label className="mt-3 block">
            <span className="text-xs font-medium text-muted">
              Quantity
            </span>
            <input
              className="field mt-1"
              type="number"
              min={1}
              step={1}
              value={goodsQty}
              onChange={(e) => setGoodsQty(e.target.value)}
            />
          </label>
          <label className="mt-3 block">
            <span className="text-xs font-medium text-muted">
              Note (optional)
            </span>
            <input
              className="field mt-1"
              placeholder="PO ref, batch, vendor…"
              value={goodsNote}
              onChange={(e) => setGoodsNote(e.target.value)}
            />
          </label>
          <Button
            className="mt-4"
            loading={goodsBusy}
            onClick={() => void submitGoodsIn()}
          >
            Receive into stock
          </Button>
        </Panel>
      )}
    </RequireRole>
  );
}
