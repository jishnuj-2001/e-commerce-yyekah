"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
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
  Tabs,
} from "@/components/ui-kit";
import { PanelLoaderStage } from "@/components/ui/panel-loader-stage";
import { SectionLoader } from "@/components/loader";
import { Thumb } from "@/components/thumb";
import { useToast } from "@/components/toast";
import {
  consoleApi,
  type ApiInwardReceipt,
  type ApiInventoryRow,
  type ApiProduct,
  type ApiWarehouse,
  type InventoryAdjustment,
} from "@/lib/api";
import { formatDate } from "@/lib/mock-data";
import { ROUTES, supportTicketHref } from "@/lib/routes";
import { usePollingResource } from "@/hooks/use-polling-resource";

const PAGE_SIZE = 25;
const HISTORY_PAGE_SIZE = 10;
const INWARD_PAGE_SIZE = 30;

type Tab = "stock" | "adjustments" | "inward" | "transfer";

function resolveInventoryView(raw: string | null): Tab {
  if (
    raw === "adjustments" ||
    raw === "inward" ||
    raw === "stock" ||
    raw === "transfer"
  )
    return raw;
  if (raw === "goods-in" || raw === "goods_in") return "inward";
  return "stock";
}

function reasonLabel(reason: string) {
  const map: Record<string, string> = {
    received: "Received",
    recount: "Recount",
    damaged: "Damaged",
    returned: "Returned",
    correction: "Correction",
    transfer_out: "Transfer out",
    transfer_in: "Transfer in",
  };
  return map[reason] || reason;
}

function InventoryPageInner() {
  const toast = useToast();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [tab, setTab] = useState<Tab>(() =>
    resolveInventoryView(searchParams.get("view") || searchParams.get("tab")),
  );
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

  const [inwards, setInwards] = useState<ApiInwardReceipt[]>([]);
  const [inwardLoading, setInwardLoading] = useState(false);
  const [inwardStatus, setInwardStatus] = useState("ALL");
  const [inwardSource, setInwardSource] = useState("ALL");
  const [inwardQ, setInwardQ] = useState("");
  const [inwardQDebounced, setInwardQDebounced] = useState("");
  const [inwardPage, setInwardPage] = useState(1);
  const [inwardTotal, setInwardTotal] = useState(0);
  const [inwardTotalPages, setInwardTotalPages] = useState(1);
  const [selectedInwardId, setSelectedInwardId] = useState<string | null>(
    () => searchParams.get("inward") || null,
  );
  const [inwardDetail, setInwardDetail] = useState<ApiInwardReceipt | null>(
    null,
  );
  const [inwardBusy, setInwardBusy] = useState<string | null>(null);
  const [qaFailReason, setQaFailReason] = useState("");
  const [showCreateInward, setShowCreateInward] = useState(false);
  const [createNote, setCreateNote] = useState("");
  const [createLines, setCreateLines] = useState<
    {
      variantId: string;
      quantity: number;
      label: string;
      imageUrl?: string | null;
    }[]
  >([]);
  const [productQ, setProductQ] = useState("");
  const [productHits, setProductHits] = useState<ApiProduct[]>([]);
  const [productSearching, setProductSearching] = useState(false);

  const [warehouses, setWarehouses] = useState<ApiWarehouse[]>([]);
  const [warehouseId, setWarehouseId] = useState("");
  const [fromWhId, setFromWhId] = useState("");
  const [toWhId, setToWhId] = useState("");
  const [transferMode, setTransferMode] = useState<"all" | "selected">("all");
  const [transferActivate, setTransferActivate] = useState(true);
  const [transferBusy, setTransferBusy] = useState(false);
  const [transferRows, setTransferRows] = useState<ApiInventoryRow[]>([]);
  const [transferSelected, setTransferSelected] = useState<
    Record<string, number>
  >({});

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

  async function loadInwards(p = inwardPage) {
    setInwardLoading(true);
    try {
      const res = await consoleApi.listInwards({
        status: inwardStatus === "ALL" ? undefined : inwardStatus,
        source: inwardSource === "ALL" ? undefined : inwardSource,
        q: inwardQDebounced || undefined,
        page: p,
        pageSize: INWARD_PAGE_SIZE,
      });
      setInwards(res.items);
      setInwardTotal(res.total);
      setInwardTotalPages(res.totalPages);
      setInwardPage(res.page);
      if (!selectedInwardId && res.items[0]) {
        setSelectedInwardId(res.items[0].id);
      }
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setInwardLoading(false);
    }
  }

  async function loadInwardDetail(id: string) {
    try {
      const row = await consoleApi.getInward(id);
      setInwardDetail(row);
      setQaFailReason("");
    } catch (e) {
      toast.error((e as Error).message);
      setInwardDetail(null);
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

  async function loadTransferRows() {
    if (!fromWhId) {
      setTransferRows([]);
      return;
    }
    try {
      const res = await consoleApi.listInventory({
        warehouseId: fromWhId,
        page: 1,
        pageSize: 200,
        sort: "available_desc",
      });
      setTransferRows(res.items.filter((r) => r.available > 0));
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  async function submitTransfer() {
    if (!fromWhId || !toWhId) {
      toast.error("Choose source and destination warehouses");
      return;
    }
    setTransferBusy(true);
    try {
      const lines =
        transferMode === "selected"
          ? Object.entries(transferSelected)
              .filter(([, qty]) => qty > 0)
              .map(([variantId, quantity]) => ({ variantId, quantity }))
          : undefined;
      if (transferMode === "selected" && !lines?.length) {
        toast.error("Select at least one SKU");
        return;
      }
      const res = await consoleApi.transferInventory({
        fromWarehouseId: fromWhId,
        toWarehouseId: toWhId,
        mode: transferMode,
        lines,
        activateTo: transferActivate,
      });
      setTransferSelected({});
      await loadTransferRows();
      if (tab === "stock") void load(false);
      toast.success(
        res.activated
          ? `Moved ${res.units} units to ${res.to.code} — it is now the active origin`
          : `Moved ${res.units} units to ${res.to.code}`,
      );
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setTransferBusy(false);
    }
  }

  useEffect(() => {
    void consoleApi
      .listWarehouses()
      .then((rows) => {
        setWarehouses(rows);
        const primary = rows.find((w) => w.isActive && w.isPrimary) ?? rows[0];
        if (primary) setWarehouseId(primary.id);
        const other = rows.find((w) => w.id !== primary?.id);
        if (primary) setFromWhId(primary.id);
        if (other) setToWhId(other.id);
      })
      .catch((e) => toast.error((e as Error).message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    setPortalReady(true);
  }, []);

  useEffect(() => {
    const next = resolveInventoryView(
      searchParams.get("view") || searchParams.get("tab"),
    );
    setTab(next);
  }, [searchParams]);

  useEffect(() => {
    const qs = new URLSearchParams(searchParams.toString());
    if (tab === "stock") qs.delete("view");
    else qs.set("view", tab);
    qs.delete("tab");
    const href = qs.toString() ? `/inventory?${qs.toString()}` : "/inventory";
    router.replace(href, { scroll: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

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
    const t = setTimeout(() => setInwardQDebounced(inwardQ), 250);
    return () => clearTimeout(t);
  }, [inwardQ]);

  useEffect(() => {
    setPage(1);
  }, [qDebounced, lowOnly, sort, warehouseId]);

  useEffect(() => {
    setInwardPage(1);
  }, [inwardStatus, inwardSource, inwardQDebounced]);

  useEffect(() => {
    setDrafts({});
  }, [warehouseId]);

  useEffect(() => {
    if (tab === "stock" && warehouseId) void load(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qDebounced, lowOnly, sort, page, tab, warehouseId]);

  usePollingResource(() => load(true), {
    intervalMs: 20_000,
    enabled: tab === "stock" && Boolean(warehouseId),
    immediate: false,
  });

  useEffect(() => {
    if (tab === "adjustments") void loadGlobalAdjustments(1);
    if (tab === "inward") void loadInwards(1);
    if (tab === "transfer") void loadTransferRows();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, inwardStatus, inwardSource, inwardQDebounced, warehouseId, fromWhId]);

  useEffect(() => {
    if (tab !== "inward") return;
    if (!selectedInwardId) {
      setInwardDetail(null);
      return;
    }
    void loadInwardDetail(selectedInwardId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedInwardId, tab]);

  useEffect(() => {
    if (tab !== "inward" || !showCreateInward) {
      setProductHits([]);
      return;
    }
    const term = productQ.trim();
    if (term.length < 2) {
      setProductHits([]);
      return;
    }
    let cancelled = false;
    setProductSearching(true);
    const t = window.setTimeout(() => {
      void consoleApi
        .listProducts({ q: term, pageSize: 12 })
        .then((res) => {
          if (!cancelled) setProductHits(res.items || []);
        })
        .catch(() => {
          if (!cancelled) setProductHits([]);
        })
        .finally(() => {
          if (!cancelled) setProductSearching(false);
        });
    }, 220);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [productQ, showCreateInward, tab]);

  useEffect(() => {
    const fromUrl = searchParams.get("inward");
    if (fromUrl) setSelectedInwardId(fromUrl);
  }, [searchParams]);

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

  async function runInward(
    key: string,
    action: () => Promise<ApiInwardReceipt>,
  ) {
    setInwardBusy(key);
    try {
      const row = await action();
      setInwardDetail(row);
      if (key === "qa-fail") setQaFailReason("");
      await loadInwards(inwardPage);
      toast.success(key === "qa-fail" ? "Return not approved" : "Updated");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setInwardBusy(null);
    }
  }

  async function createPurchaseDraft() {
    if (!warehouseId) {
      toast.error("Select a warehouse");
      return;
    }
    if (!createLines.length) {
      toast.error("Add at least one line");
      return;
    }
    setInwardBusy("create");
    try {
      const row = await consoleApi.createInward({
        warehouseId,
        note: createNote.trim() || undefined,
        lines: createLines.map((l) => ({
          variantId: l.variantId,
          quantity: l.quantity,
        })),
      });
      toast.success(`Draft ${row.number} created`);
      setShowCreateInward(false);
      setCreateNote("");
      setCreateLines([]);
      setProductQ("");
      setSelectedInwardId(row.id);
      await loadInwards(1);
      setInwardDetail(row);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setInwardBusy(null);
    }
  }

  function addCreateLine(p: ApiProduct, variantId: string, size: string) {
    const v = p.variants.find((x) => x.id === variantId);
    if (!v) return;
    setCreateLines((prev) => {
      const existing = prev.find((l) => l.variantId === variantId);
      if (existing) {
        return prev.map((l) =>
          l.variantId === variantId
            ? { ...l, quantity: l.quantity + 1 }
            : l,
        );
      }
      return [
        ...prev,
        {
          variantId,
          quantity: 1,
          label: `${p.name} · ${size} · ${v.sku}`,
          imageUrl: p.images[0]?.url ?? null,
        },
      ];
    });
  }

  const activeWarehouseCode =
    warehouses.find((w) => w.id === warehouseId)?.code ?? "";

  return (
    <RequireRole permission="inventory">
      <div className="animate-fade-up">
        <PageHeader
          eyebrow="Stock"
          title="Inventory"
          description="On-hand, reserved, available — inward QA, and warehouse-to-warehouse transfers."
        />

        <Panel flush className="overflow-hidden">
          <Tabs
            className="px-2 sm:px-3"
            value={tab}
            onChange={(v) => setTab(v as Tab)}
            options={[
              { value: "stock", label: "Stock" },
              { value: "inward", label: "Inward" },
              { value: "transfer", label: "Transfer" },
              { value: "adjustments", label: "Adjustments" },
            ]}
          />

          <div className="sticky top-0 z-[1] border-b border-line bg-[var(--paper-deep)]/95 backdrop-blur-sm">
            <div className="flex flex-wrap items-center gap-2 px-3 py-2">
              {tab === "stock" ||
              tab === "adjustments" ||
              (tab === "inward" && showCreateInward) ? (
                warehouses.length > 1 ? (
                <ListSelect
                  label="Warehouse"
                  value={warehouseId}
                  onChange={setWarehouseId}
                  options={warehouses.map((w) => ({
                    value: w.id,
                    label: `${w.code}${w.isActive ? " (active)" : ""}`,
                  }))}
                />
                ) : null
              ) : null}
              {tab === "stock" ? (
                <>
                  <ListSelect
                    label="Stock"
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
                  <ListSearch
                    value={q}
                    onChange={setQ}
                    placeholder="SKU or product…"
                  />
                </>
              ) : null}
              {tab === "inward" ? (
                <>
                  <ListSelect
                    label="Status"
                    value={inwardStatus}
                    onChange={setInwardStatus}
                    options={[
                      { value: "ALL", label: "All statuses" },
                      { value: "DRAFT", label: "Draft" },
                      { value: "RECEIVED", label: "Received" },
                      { value: "QA_PASSED", label: "QA passed" },
                      { value: "QA_FAILED", label: "QA failed" },
                      { value: "POSTED", label: "Posted" },
                    ]}
                  />
                  <ListSelect
                    label="Source"
                    value={inwardSource}
                    onChange={setInwardSource}
                    options={[
                      { value: "ALL", label: "All sources" },
                      { value: "PURCHASE", label: "Purchase" },
                      { value: "RETURN", label: "Return" },
                      { value: "RTO", label: "RTO" },
                      { value: "OTHER", label: "Other" },
                    ]}
                  />
                  <ListSearch
                    value={inwardQ}
                    onChange={setInwardQ}
                    placeholder="Number, ticket, order…"
                  />
                  <Button
                    size="sm"
                    variant={showCreateInward ? "secondary" : "primary"}
                    onClick={() => setShowCreateInward((v) => !v)}
                  >
                    {showCreateInward ? "Close draft" : "New purchase draft"}
                  </Button>
                </>
              ) : null}
            </div>
          </div>

      {tab === "stock" && (
        <PanelLoaderStage
          loading={loading}
          loaderLabel="Loading inventory…"
          stageKey={`stock-${page}-${qDebounced}-${warehouseId}`}
          minHeight={420}
          dimContent={loading && rows.length > 0}
        >
            <div className="overflow-x-auto">
              <table className="console-table console-table--dense min-w-[720px]">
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
                                  draft > 0 ? "text-sage" : "text-[var(--accent)]"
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
                                    ? "font-medium text-[var(--accent)]"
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
                                      : "text-[var(--accent)]"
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
                    {!loading && rows.length === 0 && (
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
            </div>
            <ListPagination
              page={page}
              totalPages={totalPages}
              total={total}
              pageSize={PAGE_SIZE}
              onPageChange={setPage}
            />
        </PanelLoaderStage>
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
              className="glass-panel relative z-10 flex max-h-[min(40rem,92vh)] w-full max-w-xl flex-col overflow-hidden !rounded-[10px] animate-fade-up"
            >
              <div className="flex shrink-0 items-start gap-3 border-b border-line/70 px-4 py-3">
                <Thumb
                  src={historyRow.imageUrl}
                  alt=""
                  className="h-14 w-11 shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
                    Adjustment history
                  </p>
                  <h2
                    id="inventory-history-title"
                    className="mt-0.5 truncate text-sm font-semibold text-ink"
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
                  <div className="rounded-[10px] border border-dashed border-line bg-[var(--paper-deep)]/40 px-5 py-10 text-center">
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
                        className="rounded-[10px] border border-line bg-surface px-3.5 py-3"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`inline-flex min-w-[2.75rem] justify-center rounded-md px-2 py-0.5 text-sm font-semibold tabular-nums ${
                                a.delta > 0
                                  ? "bg-sage/15 text-sage"
                                  : a.delta < 0
                                    ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                                    : "bg-[var(--paper-deep)] text-muted"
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

      {tab === "transfer" && (
        <div className="space-y-4 px-3 py-4">
          {warehouses.length < 2 ? (
            <p className="text-sm text-muted">
              Create another location under{" "}
              <a
                href={ROUTES.warehouses || "/warehouses"}
                className="font-medium text-[var(--accent)] hover:underline"
              >
                Warehouses
              </a>
              , then move stock here. Only available units transfer — reserved
              stays at source.
            </p>
          ) : (
            <>
              <p className="text-sm text-muted">
                Move available stock (on-hand minus reserved) to another
                warehouse. After a full move, activate the destination so
                fulfillment ships from there.
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <ListSelect
                  label="From"
                  value={fromWhId}
                  onChange={(id) => {
                    setFromWhId(id);
                    setTransferSelected({});
                    if (id === toWhId) {
                      const other = warehouses.find((w) => w.id !== id);
                      if (other) setToWhId(other.id);
                    }
                  }}
                  options={warehouses.map((w) => ({
                    value: w.id,
                    label: `${w.code}${w.isActive ? " (active)" : ""}`,
                  }))}
                />
                <ListSelect
                  label="To"
                  value={toWhId}
                  onChange={setToWhId}
                  options={warehouses
                    .filter((w) => w.id !== fromWhId)
                    .map((w) => ({
                      value: w.id,
                      label: `${w.code}${w.isActive ? " (active)" : ""}`,
                    }))}
                />
              </div>
              <ListSelect
                label="What to move"
                value={transferMode}
                onChange={(v) => setTransferMode(v as "all" | "selected")}
                options={[
                  { value: "all", label: "All available SKUs" },
                  { value: "selected", label: "Selected SKUs" },
                ]}
              />
              {transferMode === "selected" ? (
                transferRows.length === 0 ? (
                  <p className="text-sm text-muted">
                    No available units at the source warehouse.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="console-table console-table--dense">
                      <thead>
                        <tr>
                          <th className="w-10" />
                          <th>SKU</th>
                          <th>Product</th>
                          <th>Available</th>
                          <th>Qty</th>
                        </tr>
                      </thead>
                      <tbody>
                        {transferRows.map((r) => {
                          const checked = r.id in transferSelected;
                          return (
                            <tr key={r.id}>
                              <td>
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={(e) => {
                                    setTransferSelected((prev) => {
                                      const next = { ...prev };
                                      if (e.target.checked) next[r.id] = r.available;
                                      else delete next[r.id];
                                      return next;
                                    });
                                  }}
                                />
                              </td>
                              <td className="font-mono text-[11px]">{r.sku}</td>
                              <td>
                                {r.product.name} · {r.size}
                              </td>
                              <td className="tabular-nums">{r.available}</td>
                              <td>
                                {checked ? (
                                  <input
                                    className="field w-20"
                                    type="number"
                                    min={1}
                                    max={r.available}
                                    value={transferSelected[r.id] ?? r.available}
                                    onChange={(e) => {
                                      const n = Number(e.target.value);
                                      setTransferSelected((prev) => ({
                                        ...prev,
                                        [r.id]: Math.min(
                                          r.available,
                                          Math.max(1, Number.isFinite(n) ? n : 1),
                                        ),
                                      }));
                                    }}
                                  />
                                ) : (
                                  "—"
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )
              ) : (
                <p className="text-sm text-muted">
                  {transferRows.reduce((n, r) => n + r.available, 0)} available
                  units across {transferRows.length} SKUs. Reserved units stay.
                </p>
              )}
              <label className="inline-flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={transferActivate}
                  onChange={(e) => setTransferActivate(e.target.checked)}
                />
                Make destination the active ship origin after transfer
              </label>
              <div>
                <Button
                  loading={transferBusy}
                  disabled={!fromWhId || !toWhId || fromWhId === toWhId}
                  onClick={() => void submitTransfer()}
                >
                  Transfer stock
                </Button>
              </div>
            </>
          )}
        </div>
      )}

      {tab === "adjustments" && (
        <PanelLoaderStage
          loading={globalAdjLoading}
          loaderLabel="Loading adjustments…"
          stageKey={`adj-${globalAdjPage}`}
          minHeight={320}
        >
              <table className="console-table console-table--dense">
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
                              ? "font-medium text-[var(--accent)]"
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
                  {!globalAdjLoading && globalAdj.length === 0 && (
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
        </PanelLoaderStage>
      )}

      {tab === "inward" && (
        <div className="console-split console-split--action-wide border-t border-line">
          <div className="min-h-[28rem] border-b border-line lg:border-b-0">
            <PanelLoaderStage
              loading={inwardLoading}
              loaderLabel="Loading inwards…"
              stageKey={`${inwardStatus}-${inwardSource}-${inwardPage}`}
              minHeight={360}
            >
              {inwards.length === 0 && !inwardLoading ? (
                <p className="p-6 text-sm text-muted">No inward receipts.</p>
              ) : (
                <ul className="divide-y divide-line">
                  {inwards.map((row) => (
                    <li
                      key={row.id}
                      className={
                        selectedInwardId === row.id
                          ? "bg-[rgba(196,92,62,0.08)]"
                          : "hover:bg-[rgba(148,163,184,0.08)]"
                      }
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedInwardId(row.id)}
                        className="block w-full px-4 py-3 text-left transition"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <p className="font-mono text-[11px] text-muted">
                            {row.number}
                          </p>
                          <SoftBadge
                            tone={
                              row.status === "QA_PASSED" ||
                              row.status === "POSTED"
                                ? "olive"
                                : row.status === "QA_FAILED"
                                  ? "danger"
                                  : undefined
                            }
                          >
                            {row.status}
                          </SoftBadge>
                        </div>
                        <p className="mt-1 text-sm font-medium text-ink">
                          {row.source}
                          {row.warehouse?.code
                            ? ` · ${row.warehouse.code}`
                            : ""}
                        </p>
                        <p className="mt-0.5 text-[11px] text-muted">
                          {formatDate(row.createdAt)}
                          {row.order?.orderNumber
                            ? ` · ${row.order.orderNumber}`
                            : ""}
                        </p>
                      </button>
                      {row.supportTicket?.id ? (
                        <div className="px-4 pb-3">
                          <Link
                            href={supportTicketHref({
                              ticketId: row.supportTicket.id,
                              type: row.supportTicket.type,
                            })}
                            className="text-[11px] font-medium text-terracotta underline-offset-2 hover:underline"
                          >
                            Open {row.supportTicket.ticketNumber}
                          </Link>
                        </div>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
              <ListPagination
                page={inwardPage}
                totalPages={inwardTotalPages}
                total={inwardTotal}
                pageSize={INWARD_PAGE_SIZE}
                onPageChange={(p) => void loadInwards(p)}
              />
            </PanelLoaderStage>
          </div>

          <div className="min-w-0 p-4">
            {showCreateInward ? (
              <div className="space-y-3">
                <h2 className="text-sm font-semibold text-ink">
                  New purchase draft
                </h2>
                <p className="text-xs text-muted">
                  Creates a DRAFT inward for the selected warehouse. Confirm
                  receive → QA → post to add stock.
                </p>
                <label className="block">
                  <span className="text-xs font-medium text-muted">Note</span>
                  <input
                    className="field mt-1"
                    value={createNote}
                    onChange={(e) => setCreateNote(e.target.value)}
                    placeholder="PO ref, vendor…"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-muted">
                    Add product / variant
                  </span>
                  <input
                    className="field mt-1"
                    value={productQ}
                    onChange={(e) => setProductQ(e.target.value)}
                    placeholder="Search products…"
                  />
                </label>
                {productSearching ? (
                  <p className="text-[11px] text-muted">Searching…</p>
                ) : null}
                {productHits.length > 0 ? (
                  <ul className="max-h-48 overflow-y-auto rounded-[8px] border border-line">
                    {productHits.map((p) => (
                      <li
                        key={p.id}
                        className="border-b border-line px-2.5 py-2 last:border-0"
                      >
                        <div className="flex items-center gap-2">
                          <Thumb
                            src={p.images[0]?.url}
                            alt=""
                            className="!h-9 !w-7"
                          />
                          <p className="min-w-0 flex-1 truncate text-sm font-medium">
                            {p.name}
                          </p>
                        </div>
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          {p.variants.map((v) => (
                            <button
                              key={v.id}
                              type="button"
                              className="rounded-[6px] border border-line px-2 py-1 text-[11px] hover:border-[var(--accent)]"
                              onClick={() => addCreateLine(p, v.id, v.size)}
                            >
                              {v.size} · {v.sku}
                            </button>
                          ))}
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : null}
                {createLines.length > 0 ? (
                  <ul className="divide-y divide-line rounded-[8px] border border-line">
                    {createLines.map((l) => (
                      <li
                        key={l.variantId}
                        className="flex items-center gap-2 px-3 py-2 text-xs"
                      >
                        <Thumb src={l.imageUrl} alt="" className="!h-8 !w-6" />
                        <span className="min-w-0 flex-1 truncate">{l.label}</span>
                        <input
                          className="field !w-16 !py-1 text-center"
                          type="number"
                          min={1}
                          value={l.quantity}
                          onChange={(e) => {
                            const n = Math.max(1, Number(e.target.value) || 1);
                            setCreateLines((prev) =>
                              prev.map((x) =>
                                x.variantId === l.variantId
                                  ? { ...x, quantity: n }
                                  : x,
                              ),
                            );
                          }}
                        />
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            setCreateLines((prev) =>
                              prev.filter((x) => x.variantId !== l.variantId),
                            )
                          }
                        >
                          Remove
                        </Button>
                      </li>
                    ))}
                  </ul>
                ) : null}
                <Button
                  loading={inwardBusy === "create"}
                  onClick={() => void createPurchaseDraft()}
                >
                  Create draft
                </Button>
              </div>
            ) : !inwardDetail ? (
              <p className="text-sm text-muted">Select an inward receipt.</p>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 className="font-mono text-sm font-semibold">
                      {inwardDetail.number}
                    </h2>
                    <p className="mt-1 text-xs text-muted">
                      {inwardDetail.source} ·{" "}
                      {inwardDetail.warehouse?.code || "—"} ·{" "}
                      {formatDate(inwardDetail.createdAt)}
                    </p>
                  </div>
                  <SoftBadge>{inwardDetail.status}</SoftBadge>
                </div>
                {inwardDetail.note ? (
                  <p className="text-xs text-muted">{inwardDetail.note}</p>
                ) : null}
                {inwardDetail.supportTicket?.id ? (
                  <Link
                    href={supportTicketHref({
                      ticketId: inwardDetail.supportTicket.id,
                      type: inwardDetail.supportTicket.type,
                    })}
                    className="inline-block text-xs font-medium text-terracotta underline-offset-2 hover:underline"
                  >
                    Open {inwardDetail.supportTicket.ticketNumber}
                  </Link>
                ) : null}

                <ul className="divide-y divide-line rounded-[8px] border border-line">
                  {inwardDetail.lines.map((line) => {
                    const img =
                      line.orderItem?.imageUrl ||
                      line.variant?.product?.images?.[0]?.url;
                    const name =
                      line.orderItem?.productName ||
                      line.variant?.product?.name ||
                      "Line";
                    return (
                      <li
                        key={line.id}
                        className="flex items-center gap-2 px-3 py-2 text-xs"
                      >
                        <Thumb src={img} alt="" className="!h-9 !w-7" />
                        <div className="min-w-0 flex-1">
                          <p className="font-medium text-ink">{name}</p>
                          <p className="font-mono text-[10px] text-muted">
                            {line.variant?.sku || line.variantId}
                            {line.variant?.size
                              ? ` · ${line.variant.size}`
                              : ""}{" "}
                            · qty {line.quantity}
                            {line.qaResult ? ` · QA ${line.qaResult}` : ""}
                          </p>
                        </div>
                      </li>
                    );
                  })}
                </ul>

                <div className="flex flex-wrap gap-2">
                  {inwardDetail.status === "DRAFT" ? (
                    <Button
                      size="sm"
                      loading={inwardBusy === "receive"}
                      onClick={() =>
                        void runInward("receive", () =>
                          consoleApi.confirmInwardReceive(inwardDetail.id),
                        )
                      }
                    >
                      Confirm receive
                    </Button>
                  ) : null}
                  {inwardDetail.status === "RECEIVED" ? (
                    <div className="flex w-full flex-col gap-2">
                      <label className="block">
                        <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-muted">
                          QA fail reason (required to fail)
                        </span>
                        <textarea
                          value={qaFailReason}
                          onChange={(e) => setQaFailReason(e.target.value)}
                          rows={3}
                          placeholder="Customer-facing reason — emailed and written on the ticket"
                          className="mt-1 w-full resize-y border border-line bg-[var(--paper)] px-2.5 py-2 text-sm text-ink"
                        />
                      </label>
                      <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        loading={inwardBusy === "qa-pass"}
                        onClick={() =>
                          void runInward("qa-pass", () =>
                            consoleApi.qaInward(inwardDetail.id, {
                              result: "PASS",
                            }),
                          )
                        }
                      >
                        QA Pass
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        loading={inwardBusy === "qa-fail"}
                        disabled={qaFailReason.trim().length < 3}
                        onClick={() => {
                          const reason = qaFailReason.trim();
                          if (reason.length < 3) {
                            toast.error("Add a reason for QA fail");
                            return;
                          }
                          void runInward("qa-fail", () =>
                            consoleApi.qaInward(inwardDetail.id, {
                              result: "FAIL",
                              note: reason,
                            }),
                          );
                        }}
                      >
                        QA Fail
                      </Button>
                      </div>
                    </div>
                  ) : null}
                  {inwardDetail.status === "QA_PASSED" ? (
                    <Button
                      size="sm"
                      loading={inwardBusy === "post"}
                      onClick={() =>
                        void runInward("post", () =>
                          consoleApi.postInward(inwardDetail.id),
                        )
                      }
                    >
                      Post to stock
                    </Button>
                  ) : null}
                </div>
                {inwardDetail.qaNote ? (
                  <p className="text-[11px] text-muted">
                    QA note: {inwardDetail.qaNote}
                    {inwardDetail.qaBy ? ` · ${inwardDetail.qaBy}` : ""}
                  </p>
                ) : null}
              </div>
            )}
          </div>
        </div>
      )}
        </Panel>
      </div>
    </RequireRole>
  );
}

export default function InventoryPage() {
  return (
    <Suspense
      fallback={
        <SectionLoader
          label="Loading inventory…"
          minHeightClass="min-h-[480px]"
        />
      }
    >
      <InventoryPageInner />
    </Suspense>
  );
}
