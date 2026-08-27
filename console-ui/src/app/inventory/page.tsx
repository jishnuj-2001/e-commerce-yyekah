"use client";

import { useEffect, useRef, useState } from "react";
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

function reasonLabel(reason: string) {
  const map: Record<string, string> = {
    received: "Received",
    recount: "Recount",
    damaged: "Damaged",
    returned: "Returned",
    correction: "Correction",
  };
  return map[reason] || reason;
}

export default function InventoryPage() {
  const toast = useToast();
  const [tab, setTab] = useState<Tab>("stock");
  const [rows, setRows] = useState<ApiInventoryRow[]>([]);
  /** Pending draft deltas keyed by variantId (not yet applied). */
  const [drafts, setDrafts] = useState<Record<string, number>>({});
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
  const historyCloseRef = useRef<HTMLButtonElement>(null);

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
    // Focus close after paint so Escape/tab start in the dialog
    requestAnimationFrame(() => historyCloseRef.current?.focus());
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
    setDrafts({});
  }, [warehouseId]);

  useEffect(() => {
    if (tab === "stock" && warehouseId) void load(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qDebounced, lowOnly, sort, page, tab, warehouseId]);

  useEffect(() => {
    if (tab === "adjustments") void loadGlobalAdjustments(1);
    if (tab === "goods-in" && warehouseId) void loadSkuOptions();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, warehouseId]);

  function bumpDraft(variantId: string, step: number, row: ApiInventoryRow) {
    setDrafts((prev) => {
      const cur = prev[variantId] ?? 0;
      let next = cur + step;
      // Don't draft below zero onHand or below reserved
      const projected = row.onHand + next;
      if (projected < 0) next = -row.onHand;
      if (projected < row.reserved) next = row.reserved - row.onHand;
      if (next === 0) {
        const { [variantId]: _, ...rest } = prev;
        return rest;
      }
      return { ...prev, [variantId]: next };
    });
  }

  function clearDraft(variantId: string) {
    setDrafts((prev) => {
      const { [variantId]: _, ...rest } = prev;
      return rest;
    });
  }

  async function applyDraft(variantId: string, sku: string) {
    const delta = drafts[variantId] ?? 0;
    if (!delta) return;
    if (!warehouseId) {
      toast.error("Select a warehouse first");
      return;
    }
    const row = rows.find((r) => r.id === variantId);
    if (!row) {
      toast.error("Row missing — refresh inventory");
      return;
    }
    setPending(variantId);
    try {
      await consoleApi.adjustInventory({
        variantId,
        delta,
        reason: delta > 0 ? "received" : "recount",
        warehouseId,
        expectedOnHand: row.onHand,
        expectedReserved: row.reserved,
      });
      clearDraft(variantId);
      // Patch in place so sort order / scroll position stay put after Apply
      setRows((prev) =>
        prev.map((r) => {
          if (r.id !== variantId) return r;
          const onHand = r.onHand + delta;
          const available = Math.max(0, onHand - r.reserved);
          return {
            ...r,
            onHand,
            available,
            isLow: available <= r.lowStockAt,
          };
        }),
      );
      const histOpen = historyRow?.id === variantId ? historyRow : null;
      if (histOpen) {
        const onHand = histOpen.onHand + delta;
        const available = Math.max(0, onHand - histOpen.reserved);
        const nextRow = {
          ...histOpen,
          onHand,
          available,
          isLow: available <= histOpen.lowStockAt,
        };
        setHistoryRow(nextRow);
        await loadHistory(nextRow, 1, true);
      }
      toast.success(`${sku} ${delta > 0 ? "+" : ""}${delta} applied`);
    } catch (e) {
      toast.error((e as Error).message);
      // Stale screen after paid order / concurrent adjust — reload truth
      clearDraft(variantId);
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
        const fresh = res.items.find((r) => r.id === variantId);
        if (fresh && historyRow?.id === variantId) {
          setHistoryRow(fresh);
          await loadHistory(fresh, historyPage, true);
        }
      } catch {
        await load(true);
      }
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
        warehouseId: warehouseId || undefined,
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
      const option = skuOptions.find((r) => r.id === goodsVariantId);
      const sku = option?.sku || goodsVariantId;
      await consoleApi.adjustInventory({
        variantId: goodsVariantId,
        delta: Math.floor(qty),
        reason: "received",
        note: goodsNote.trim() || undefined,
        warehouseId,
        expectedOnHand: option?.onHand ?? 0,
        expectedReserved: option?.reserved ?? 0,
      });
      toast.success(`Received +${Math.floor(qty)} on ${sku}`);
      setGoodsQty("1");
      setGoodsNote("");
      await loadSkuOptions();
      if (tab === "stock") await load(true);
    } catch (e) {
      toast.error((e as Error).message);
      await loadSkuOptions();
    } finally {
      setGoodsBusy(false);
    }
  }

  const activeWarehouseCode =
    warehouses.find((w) => w.id === warehouseId)?.code ?? "";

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
                      const draft = drafts[r.id] ?? 0;
                      const busy = pending === r.id;
                      const previewOnHand = r.onHand + draft;
                      const previewAvailable = Math.max(
                        0,
                        previewOnHand - r.reserved,
                      );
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
                          <td>
                            <span className="tabular-nums">{r.onHand}</span>
                            {draft !== 0 ? (
                              <span
                                className={`ml-1.5 tabular-nums text-[11px] font-medium ${
                                  draft > 0 ? "text-sage" : "text-terracotta"
                                }`}
                              >
                                → {previewOnHand}
                              </span>
                            ) : null}
                          </td>
                          <td className="text-muted">{r.reserved}</td>
                          <td>
                            <div className="flex items-center gap-1.5">
                              <span
                                className={
                                  r.isLow && draft === 0
                                    ? "font-medium text-terracotta"
                                    : "tabular-nums"
                                }
                              >
                                {draft !== 0 ? previewAvailable : r.available}
                              </span>
                              {r.isLow && draft === 0 && (
                                <SoftBadge tone="terracotta">Low</SoftBadge>
                              )}
                            </div>
                          </td>
                          <td>
                            <div className="row-actions ml-auto flex flex-wrap items-center justify-end gap-1">
                              <Button
                                size="sm"
                                variant="secondary"
                                className="w-9"
                                disabled={
                                  busy ||
                                  previewOnHand <= r.reserved ||
                                  previewOnHand <= 0
                                }
                                onClick={() => bumpDraft(r.id, -1, r)}
                              >
                                −
                              </Button>
                              <span
                                className={`min-w-[2.5rem] text-center text-xs tabular-nums font-medium ${
                                  draft === 0
                                    ? "text-muted"
                                    : draft > 0
                                      ? "text-sage"
                                      : "text-terracotta"
                                }`}
                              >
                                {draft > 0 ? `+${draft}` : draft}
                              </span>
                              <Button
                                size="sm"
                                variant="secondary"
                                className="w-9"
                                disabled={busy}
                                onClick={() => bumpDraft(r.id, 1, r)}
                              >
                                +
                              </Button>
                              <Button
                                size="sm"
                                disabled={busy || draft === 0}
                                loading={busy}
                                onClick={() => void applyDraft(r.id, r.sku)}
                              >
                                Apply
                              </Button>
                              {draft !== 0 ? (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  disabled={busy}
                                  onClick={() => clearDraft(r.id)}
                                >
                                  Clear
                                </Button>
                              ) : (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => void openHistory(r)}
                                >
                                  History
                                </Button>
                              )}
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
              className="absolute inset-0 bg-ink/40 backdrop-blur-md"
              aria-label="Dismiss history"
              onClick={closeHistory}
            />
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="inventory-history-title"
              className="glass-panel relative z-10 flex max-h-[min(40rem,92vh)] w-full max-w-xl flex-col overflow-hidden !rounded-[22px] !shadow-[0_24px_64px_rgba(15,23,42,0.18)] animate-fade-up"
            >
              <div className="flex shrink-0 items-start gap-3 border-b border-line/70 px-5 py-4">
                <Thumb
                  src={historyRow.imageUrl}
                  alt=""
                  className="h-14 w-11 shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-[10px] font-medium uppercase tracking-[0.16em] text-muted">
                    Adjustment history
                  </p>
                  <h2
                    id="inventory-history-title"
                    className="mt-0.5 truncate text-base font-semibold tracking-tight text-ink"
                  >
                    {historyRow.product.name}
                  </h2>
                  <p className="mt-0.5 font-mono text-[11px] text-muted">
                    {historyRow.sku} · size {historyRow.size}
                    {activeWarehouseCode ? ` · ${activeWarehouseCode}` : ""}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <SoftBadge tone="neutral">
                      On hand {historyRow.onHand}
                    </SoftBadge>
                    <SoftBadge tone="gold">
                      Reserved {historyRow.reserved}
                    </SoftBadge>
                    <SoftBadge
                      tone={historyRow.isLow ? "terracotta" : "olive"}
                    >
                      Available {historyRow.available}
                    </SoftBadge>
                  </div>
                </div>
                <Button
                  ref={historyCloseRef}
                  size="sm"
                  variant="ghost"
                  onClick={closeHistory}
                >
                  Close
                </Button>
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3 sm:px-4">
                {historyLoading ? (
                  <TableSkeleton rows={5} />
                ) : historyItems.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-line/80 bg-cream/40 px-5 py-10 text-center">
                    <p className="text-sm font-medium text-ink">
                      No adjustments yet
                    </p>
                    <p className="mt-1 text-xs text-muted">
                      ± and Apply on the stock table will show up here for this
                      warehouse.
                    </p>
                  </div>
                ) : (
                  <ul className="space-y-2">
                    {historyItems.map((a) => (
                      <li
                        key={a.id}
                        className="rounded-xl border border-line/60 bg-white/70 px-3.5 py-3 shadow-[0_1px_0_rgba(15,23,42,0.03)]"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`inline-flex min-w-[2.75rem] justify-center rounded-md px-2 py-0.5 text-sm font-semibold tabular-nums ${
                                a.delta > 0
                                  ? "bg-sage/15 text-sage"
                                  : a.delta < 0
                                    ? "bg-terracotta/10 text-terracotta"
                                    : "bg-cream text-muted"
                              }`}
                            >
                              {a.delta > 0 ? "+" : ""}
                              {a.delta}
                            </span>
                            <span className="text-xs font-medium text-ink">
                              {reasonLabel(a.reason)}
                            </span>
                            {a.warehouseCode ? (
                              <span className="text-[10px] uppercase tracking-wide text-muted">
                                {a.warehouseCode}
                              </span>
                            ) : null}
                          </div>
                          {a.note ? (
                            <p className="mt-1.5 text-xs leading-relaxed text-ink-soft">
                              {a.note}
                            </p>
                          ) : null}
                          <p className="mt-1.5 text-[11px] text-muted">
                            {formatDate(a.createdAt)}
                            {a.createdBy ? ` · ${a.createdBy}` : ""}
                          </p>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="flex shrink-0 items-center justify-between gap-2 border-t border-line/70 px-4 py-2.5">
                <p className="text-[11px] text-muted">
                  {historyTotal === 0
                    ? "No records"
                    : `${historyTotal} adjustment${historyTotal === 1 ? "" : "s"}`}
                </p>
                {historyTotalPages > 1 && !historyLoading ? (
                  <ListPagination
                    page={historyPage}
                    totalPages={historyTotalPages}
                    total={historyTotal}
                    pageSize={HISTORY_PAGE_SIZE}
                    onPageChange={(p) => {
                      if (historyRow) void loadHistory(historyRow, p);
                    }}
                  />
                ) : null}
              </div>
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
