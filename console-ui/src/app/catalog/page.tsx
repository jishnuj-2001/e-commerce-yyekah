"use client";

import {
  Button,
  EmptyState,
  PageHeader,
  Panel,
  SoftBadge,
  TableSkeleton,
} from "@/components/ui-kit";
import { useToast } from "@/components/toast";
import { useConfirm } from "@/components/confirm-dialog";
import { Thumb } from "@/components/thumb";
import { RequireRole } from "@/components/require-role";
import {
  ListPagination,
  ListSearch,
  ListSelect,
} from "@/components/list-controls";
import Link from "next/link";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  Suspense,
} from "react";
import { useSearchParams } from "next/navigation";
import { CatalogTabShell } from "@/components/panels/catalog-tab-shell";
import { MetaobjectsPanel } from "@/components/panels/metaobjects-panel";
import {
  consoleApi,
  type ApiProduct,
  type ApiRequestError,
  type CatalogOption,
} from "@/lib/api";
import { formatINR } from "@/lib/mock-data";
import { SegmentedControl } from "@/components/ui-kit";

function CatalogProductsList() {
  const toast = useToast();
  const confirm = useConfirm();
  const [products, setProducts] = useState<ApiProduct[]>([]);
  const [initialLoading, setInitialLoading] = useState(true);
  const [tableLoading, setTableLoading] = useState(false);
  const hasLoadedOnce = useRef(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [options, setOptions] = useState<CatalogOption[]>([]);
  const [q, setQ] = useState("");
  const [qDebounced, setQDebounced] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [lineFilter, setLineFilter] = useState<"ALL" | "ORIGINALS" | "SELECTS">(
    "ALL",
  );
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [sort, setSort] = useState("updated");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const pageSize = 20;

  const byType = useCallback(
    (type: CatalogOption["type"]) =>
      options.filter((o) => o.type === type).map((o) => o.label),
    [options],
  );

  async function load() {
    if (!hasLoadedOnce.current) setInitialLoading(true);
    else setTableLoading(true);
    try {
      const res = await consoleApi.listProducts({
        q: qDebounced || undefined,
        status: statusFilter === "ALL" ? undefined : statusFilter,
        category: categoryFilter === "ALL" ? undefined : categoryFilter,
        isOriginal:
          lineFilter === "ORIGINALS"
            ? true
            : lineFilter === "SELECTS"
              ? false
              : undefined,
        page,
        pageSize,
        sort,
      });
      setProducts(res.items);
      setTotal(res.total);
      setTotalPages(res.totalPages);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      hasLoadedOnce.current = true;
      setInitialLoading(false);
      setTableLoading(false);
    }
  }

  useEffect(() => {
    void consoleApi
      .listCatalogOptions()
      .then(setOptions)
      .catch((e) => toast.error((e as Error).message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const t = setTimeout(() => setQDebounced(q), 250);
    return () => clearTimeout(t);
  }, [q]);

  useEffect(() => {
    setPage(1);
    setSelectedIds(new Set());
  }, [
    qDebounced,
    statusFilter,
    categoryFilter,
    lineFilter,
    sort,
  ]);

  useEffect(() => {
    setSelectedIds(new Set());
  }, [page]);

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    qDebounced,
    statusFilter,
    categoryFilter,
    lineFilter,
    sort,
    page,
  ]);

  function toggleSelect(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleSelectAll() {
    if (selectedIds.size === products.length && products.length > 0) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(products.map((p) => p.id)));
    }
  }

  async function bulkStatus(status: "DRAFT" | "PUBLISHED" | "ARCHIVED") {
    const ids = [...selectedIds];
    if (!ids.length) return;
    setBusyKey(`bulk-${status}`);
    try {
      await consoleApi.bulkSetProductStatus({ ids, status });
      setSelectedIds(new Set());
      await load();
      toast.success(`${ids.length} product(s) marked ${status.toLowerCase()}`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusyKey(null);
    }
  }

  async function archiveInstead(p: ApiProduct) {
    setBusyKey(`delete-${p.id}`);
    try {
      await consoleApi.bulkSetProductStatus({
        ids: [p.id],
        status: "ARCHIVED",
      });
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(p.id);
        return next;
      });
      await load();
      toast.success(`“${p.name}” archived`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusyKey(null);
    }
  }

  async function deleteProductRow(p: ApiProduct) {
    const ok = await confirm({
      title: `Permanently delete “${p.name}”?`,
      description:
        "This hard-deletes the product and its variants from the catalog. If any past orders reference it, delete is blocked and you should Archive from the product editor instead.",
      confirmLabel: "Delete forever",
      tone: "danger",
      requireText: p.name,
      requireTextLabel: "Type the product name to confirm",
    });
    if (!ok) return;
    setBusyKey(`delete-${p.id}`);
    try {
      await consoleApi.deleteProduct(p.id);
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(p.id);
        return next;
      });
      await load();
      toast.success(`“${p.name}” permanently deleted`);
    } catch (e) {
      const err = e as ApiRequestError;
      if (err.status === 409) {
        const archiveOk = await confirm({
          title: "Cannot permanently delete",
          description:
            err.message ||
            "This product appears on past orders. Archive it instead so order history stays intact.",
          confirmLabel: "Archive instead",
          tone: "danger",
        });
        if (archiveOk) {
          await archiveInstead(p);
          return;
        }
      } else {
        toast.error(err.message);
      }
    } finally {
      setBusyKey(null);
    }
  }

  const categoryOptions = useMemo(
    () => [
      { value: "ALL", label: "All" },
      ...byType("CATEGORY").map((c) => ({ value: c, label: c })),
    ],
    [byType],
  );

  return (
    <RequireRole roles={["OWNER", "ADMIN"]}>
      <CatalogTabShell active="products" />
      <PageHeader
        title="Products"
        description="Originals and Selects. Stock lives in Inventory. Product details use Metadata (Audience, Fit, Fabric, Craft, Models)."
        actions={
          <div className="flex flex-wrap gap-2">
            <Link href="/catalog/new?line=originals">
              <Button variant="secondary">New Original</Button>
            </Link>
            <Link href="/catalog/new?line=selects">
              <Button>New Select</Button>
            </Link>
          </div>
        }
      />

      {initialLoading ? (
        <TableSkeleton rows={8} />
      ) : (
        <Panel flush className="overflow-hidden">
          <div className="flex flex-col gap-2 border-b border-line bg-[var(--paper-deep)]/40 px-3 py-2.5 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <SegmentedControl
                value={lineFilter}
                onChange={(v) =>
                  setLineFilter(v as "ALL" | "ORIGINALS" | "SELECTS")
                }
                options={[
                  { value: "ALL", label: "All" },
                  { value: "ORIGINALS", label: "Originals" },
                  { value: "SELECTS", label: "Selects" },
                ]}
              />
              <ListSelect
                label="Status"
                value={statusFilter}
                onChange={setStatusFilter}
                options={[
                  { value: "ALL", label: "All" },
                  { value: "PUBLISHED", label: "Published" },
                  { value: "DRAFT", label: "Draft" },
                  { value: "ARCHIVED", label: "Archived" },
                ]}
              />
              <ListSelect
                label="Category"
                value={categoryFilter}
                onChange={setCategoryFilter}
                options={categoryOptions}
              />
              <ListSelect
                label="Sort"
                value={sort}
                onChange={setSort}
                options={[
                  { value: "updated", label: "Updated" },
                  { value: "name", label: "Name" },
                  { value: "price_desc", label: "Price ↓" },
                  { value: "price_asc", label: "Price ↑" },
                ]}
              />
            </div>
            <ListSearch
              value={q}
              onChange={setQ}
              placeholder="Name, slug, category…"
            />
          </div>

          {selectedIds.size > 0 ? (
            <div className="flex flex-wrap items-center gap-2 border-b border-line bg-[var(--paper-deep)]/50 px-3 py-2">
              <span className="text-xs text-muted">
                {selectedIds.size} selected
              </span>
              <Button
                size="sm"
                variant="secondary"
                loading={busyKey === "bulk-PUBLISHED"}
                disabled={!!busyKey && busyKey !== "bulk-PUBLISHED"}
                onClick={() => void bulkStatus("PUBLISHED")}
              >
                Publish
              </Button>
              <button
                type="button"
                className="ml-auto text-xs text-muted hover:text-ink"
                onClick={() => setSelectedIds(new Set())}
              >
                Clear
              </button>
            </div>
          ) : null}

          <div
            className={`overflow-x-auto transition-opacity ${
              tableLoading ? "pointer-events-none opacity-50" : ""
            }`}
          >
            <table className="console-table min-w-[720px]">
              <thead>
                <tr>
                  <th className="w-10">
                    <input
                      type="checkbox"
                      aria-label="Select all on page"
                      checked={
                        products.length > 0 &&
                        selectedIds.size === products.length
                      }
                      onChange={toggleSelectAll}
                    />
                  </th>
                  <th className="w-12" />
                  <th>Product</th>
                  <th>Line</th>
                  <th>Category</th>
                  <th>Price</th>
                  <th>Stock</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {products.map((p) => {
                  const onHand = p.variants.reduce((s, v) => s + v.onHand, 0);
                  const rowBusy = busyKey === `delete-${p.id}`;
                  return (
                    <tr key={p.id}>
                      <td>
                        <input
                          type="checkbox"
                          aria-label={`Select ${p.name}`}
                          checked={selectedIds.has(p.id)}
                          onChange={() => toggleSelect(p.id)}
                        />
                      </td>
                      <td>
                        <Thumb
                          src={p.images[0]?.url}
                          alt=""
                          className="h-12 w-9"
                        />
                      </td>
                      <td>
                        <Link
                          href={`/catalog/${p.id}`}
                          className="font-medium leading-snug text-ink hover:text-[var(--accent)] hover:underline"
                        >
                          {p.name}
                        </Link>
                        <p className="text-[11px] text-muted">{p.slug}</p>
                      </td>
                      <td>
                        <SoftBadge
                          tone={p.isOriginal ? "terracotta" : "olive"}
                        >
                          {p.isOriginal ? "Originals" : "Selects"}
                        </SoftBadge>
                      </td>
                      <td className="text-[11px] text-muted">
                        {p.category}
                        {p.collection ? ` · ${p.collection}` : ""}
                        {p.occasion ? ` · ${p.occasion}` : ""}
                      </td>
                      <td className="font-medium tabular-nums">
                        {formatINR(p.pricePaise / 100)}
                      </td>
                      <td>
                        {onHand}
                        <span className="text-muted">
                          {" "}
                          · {p.variants.length} size
                          {p.variants.length === 1 ? "" : "s"}
                        </span>
                      </td>
                      <td>
                        <SoftBadge
                          tone={
                            p.status === "PUBLISHED" ? "olive" : "neutral"
                          }
                        >
                          {p.status}
                        </SoftBadge>
                      </td>
                      <td>
                        <div className="row-actions justify-end">
                          <Link href={`/catalog/${p.id}`}>
                            <Button size="sm" variant="secondary">
                              Edit
                            </Button>
                          </Link>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="text-[var(--danger)]"
                            loading={busyKey === `delete-${p.id}`}
                            disabled={rowBusy && busyKey !== `delete-${p.id}`}
                            onClick={() => void deleteProductRow(p)}
                          >
                            Delete
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {products.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="!py-10">
                      <EmptyState
                        title="No products match"
                        description="Try clearing filters, or create a New Original / New Select."
                      />
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
          <ListPagination
            page={page}
            totalPages={totalPages}
            total={total}
            pageSize={pageSize}
            onPageChange={setPage}
          />
        </Panel>
      )}
    </RequireRole>
  );
}

function CatalogPageRouter() {
  const tab = useSearchParams().get("tab");
  if (
    tab === "metadata" ||
    tab === "metaobjects" ||
    tab === "badges" ||
    tab === "craft"
  ) {
    return (
      <RequireRole roles={["OWNER", "ADMIN"]}>
        <CatalogTabShell active="metadata" />
        <PageHeader
          title="Metadata"
          description="Shopify-style product metadata: Audience, Fit, Fabric, Craft, and Models. Create entries here or inline on product create/edit."
        />
        <MetaobjectsPanel />
      </RequireRole>
    );
  }
  return <CatalogProductsList />;
}

export default function CatalogPage() {
  return (
    <Suspense fallback={<TableSkeleton rows={8} />}>
      <CatalogPageRouter />
    </Suspense>
  );
}
