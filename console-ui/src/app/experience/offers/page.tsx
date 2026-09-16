"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { createPortal } from "react-dom";
import { RequireRole } from "@/components/require-role";
import {
  ListMultiSelect,
  ListPagination,
  ListSearch,
  ListSelect,
  type ListSelectOption,
} from "@/components/list-controls";
import {
  Button,
  PageHeader,
  Panel,
  SoftBadge,
  TableSkeleton,
} from "@/components/ui-kit";
import { useToast } from "@/components/toast";
import { useConfirm } from "@/components/confirm-dialog";
import { consoleApi } from "@/lib/api";
import { formatINR } from "@/lib/mock-data";

type Coupon = {
  id: string;
  code: string;
  label: string | null;
  type: "PERCENT" | "FIXED";
  value: number;
  usedCount: number;
  usageLimit: number | null;
  active: boolean;
  autoApply: boolean;
  minSubtotalPaise: number;
  startsAt: string | null;
  endsAt: string | null;
  appliesTo?: "ALL" | "COLLECTION" | "PRODUCTS" | "CUSTOMERS";
  targetIds?: string[];
  marketId?: string | null;
};

type AppliesTo = "ALL" | "COLLECTION" | "PRODUCTS" | "CUSTOMERS";

const PAGE_SIZE = 15;

const APPLIES_LABEL: Record<AppliesTo, string> = {
  ALL: "Entire cart",
  COLLECTION: "Collections",
  PRODUCTS: "Products",
  CUSTOMERS: "Customers",
};

const emptyForm = {
  code: "",
  label: "",
  value: "10",
  minOrder: "0",
  usageLimit: "",
  startsAt: "",
  endsAt: "",
  appliesTo: "ALL" as AppliesTo,
  targetIds: [] as string[],
  marketId: "",
};

function validateForm(
  form: typeof emptyForm,
  editing: boolean,
): string | null {
  if (!editing) {
    const code = form.code.trim();
    if (!code) return "Promo code is required";
    if (code.length < 3) return "Code must be at least 3 characters";
  }
  const value = Number(form.value);
  if (!Number.isFinite(value) || value < 1 || value > 100) {
    return "Percent must be between 1 and 100";
  }
  const minOrder = Number(form.minOrder);
  if (!Number.isFinite(minOrder) || minOrder < 0) {
    return "Minimum order must be zero or more";
  }
  if (form.usageLimit.trim()) {
    const limit = Number(form.usageLimit);
    if (!Number.isFinite(limit) || limit < 1) {
      return "Usage limit must be at least 1";
    }
  }
  if (form.appliesTo !== "ALL" && form.targetIds.length === 0) {
    return `Select at least one ${APPLIES_LABEL[form.appliesTo].toLowerCase().slice(0, -1)}`;
  }
  if (form.startsAt && form.endsAt && form.endsAt < form.startsAt) {
    return "End date must be on or after start date";
  }
  return null;
}

export default function OffersPage() {
  const toast = useToast();
  const confirm = useConfirm();
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [markets, setMarkets] = useState<
    { id: string; name: string; handle: string }[]
  >([]);
  const [targetOptions, setTargetOptions] = useState<ListSelectOption[]>([]);
  const [targetsLoading, setTargetsLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("ALL");
  const [scopeFilter, setScopeFilter] = useState("ANY");
  const [marketFilter, setMarketFilter] = useState("ALL");
  const [sort, setSort] = useState("code");
  const [page, setPage] = useState(1);
  const [form, setForm] = useState(emptyForm);
  const [portalReady, setPortalReady] = useState(false);

  useEffect(() => setPortalReady(true), []);

  async function load(silent = false) {
    if (!silent) setLoading(true);
    try {
      const [c, m] = await Promise.all([
        consoleApi.listCoupons(),
        consoleApi.listMarketsAdmin().catch(() => []),
      ]);
      setCoupons(Array.isArray(c) ? (c as Coupon[]) : []);
      setMarkets(
        (m as { id: string; name: string; handle: string; status?: string }[])
          .filter((x) => x.status === "ACTIVE")
          .map((x) => ({
            id: x.id,
            name: x.name,
            handle: x.handle,
          })),
      );
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    setPage(1);
  }, [q, status, scopeFilter, marketFilter, sort]);

  useEffect(() => {
    if (!showForm || form.appliesTo === "ALL") {
      setTargetOptions([]);
      return;
    }
    let cancelled = false;
    setTargetsLoading(true);
    void (async () => {
      try {
        let opts: ListSelectOption[] = [];
        if (form.appliesTo === "PRODUCTS") {
          const res = await consoleApi.listProducts({
            pageSize: 250,
            sort: "name",
            status: "PUBLISHED",
          });
          opts = res.items.map((p) => ({
            value: p.id,
            label: p.name,
            detail: p.slug || p.variants[0]?.sku || undefined,
            imageUrl: p.images[0]?.url ?? null,
          }));
        } else if (form.appliesTo === "COLLECTION") {
          const rows = await consoleApi.listCollections();
          const list = Array.isArray(rows) ? rows : [];
          opts = list.map((c) => ({
            value: c.id,
            label: c.title,
            detail: c.periodCode || c.slug || undefined,
          }));
        } else if (form.appliesTo === "CUSTOMERS") {
          const res = await consoleApi.listCustomers({
            pageSize: 250,
            sort: "recent",
          });
          opts = res.items.map((c) => ({
            value: c.email.toLowerCase(),
            label: c.email,
            detail: c.name || c.city || undefined,
          }));
        }
        if (!cancelled) setTargetOptions(opts);
      } catch (e) {
        if (!cancelled) toast.error((e as Error).message);
      } finally {
        if (!cancelled) setTargetsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [showForm, form.appliesTo, toast]);

  const marketName = useMemo(() => {
    const map = new Map(markets.map((m) => [m.id, m.name]));
    return (id: string | null | undefined) =>
      id ? map.get(id) ?? "Market" : "All markets";
  }, [markets]);

  const filtered = useMemo(() => {
    let rows = [...coupons];
    if (status === "ACTIVE") rows = rows.filter((c) => c.active);
    if (status === "OFF") rows = rows.filter((c) => !c.active);
    if (scopeFilter !== "ANY") {
      rows = rows.filter((c) => (c.appliesTo || "ALL") === scopeFilter);
    }
    if (marketFilter === "GLOBAL") {
      rows = rows.filter((c) => !c.marketId);
    } else if (marketFilter !== "ALL") {
      rows = rows.filter((c) => c.marketId === marketFilter);
    }
    const needle = q.trim().toLowerCase();
    if (needle) {
      rows = rows.filter(
        (c) =>
          c.code.toLowerCase().includes(needle) ||
          (c.label || "").toLowerCase().includes(needle),
      );
    }
    if (sort === "used") {
      rows.sort((a, b) => b.usedCount - a.usedCount);
    } else if (sort === "value") {
      rows.sort((a, b) => b.value - a.value);
    } else if (sort === "ending") {
      rows.sort((a, b) => {
        const ae = a.endsAt ? new Date(a.endsAt).getTime() : Infinity;
        const be = b.endsAt ? new Date(b.endsAt).getTime() : Infinity;
        return ae - be;
      });
    } else {
      rows.sort((a, b) => a.code.localeCompare(b.code));
    }
    return rows;
  }, [coupons, q, status, scopeFilter, marketFilter, sort]);

  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const pageItems = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  function closeForm() {
    setShowForm(false);
    setEditingId(null);
    setForm(emptyForm);
  }

  function openCreate() {
    setEditingId(null);
    setForm(emptyForm);
    setShowForm(true);
  }

  function openEdit(c: Coupon) {
    setEditingId(c.id);
    setForm({
      code: c.code,
      label: c.label || "",
      value: String(c.value),
      minOrder:
        c.minSubtotalPaise > 0
          ? String(Math.round(c.minSubtotalPaise / 100))
          : "0",
      usageLimit: c.usageLimit != null ? String(c.usageLimit) : "",
      startsAt: c.startsAt ? c.startsAt.slice(0, 10) : "",
      endsAt: c.endsAt ? c.endsAt.slice(0, 10) : "",
      appliesTo: c.appliesTo || "ALL",
      targetIds: [...(c.targetIds || [])],
      marketId: c.marketId || "",
    });
    setShowForm(true);
  }

  async function toggle(c: Coupon) {
    if (c.active) {
      const ok = await confirm({
        title: "Disable offer?",
        description: `${c.code} will stop auto-applying at checkout.`,
        confirmLabel: "Disable",
        tone: "danger",
      });
      if (!ok) return;
    }
    setBusy(c.id);
    try {
      await consoleApi.updateCoupon(c.id, { active: !c.active });
      await load(true);
      toast.success(c.active ? "Offer disabled" : "Offer enabled");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function save() {
    const err = validateForm(form, Boolean(editingId));
    if (err) {
      toast.error(err);
      return;
    }
    setBusy(editingId ? `save-${editingId}` : "new");
    try {
      const body = {
        label: form.label.trim() || undefined,
        type: "PERCENT" as const,
        value: Number(form.value),
        minSubtotalPaise: Math.round((Number(form.minOrder) || 0) * 100),
        usageLimit: form.usageLimit.trim()
          ? Number(form.usageLimit)
          : null,
        startsAt: form.startsAt || null,
        endsAt: form.endsAt || null,
        autoApply: true,
        appliesTo: form.appliesTo,
        targetIds: form.appliesTo === "ALL" ? [] : form.targetIds,
        marketId: form.marketId.trim() || null,
      };
      if (editingId) {
        await consoleApi.updateCoupon(editingId, body);
        toast.success("Offer updated");
      } else {
        const created = (await consoleApi.createCoupon({
          code: form.code.trim().toUpperCase(),
          ...body,
        })) as Coupon;
        if (created?.id) {
          setCoupons((prev) => {
            const list = Array.isArray(prev) ? prev : [];
            if (list.some((x) => x.id === created.id)) return list;
            return [created, ...list];
          });
        }
        setQ("");
        setStatus("ALL");
        setScopeFilter("ANY");
        setMarketFilter("ALL");
        setPage(1);
        toast.success("Offer created");
      }
      closeForm();
      await load(true);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  useEffect(() => {
    if (!showForm) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeForm();
    };
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [showForm]);

  return (
    <RequireRole permission="promotions">
      <PageHeader
        eyebrow="Experience"
        title="Offers"
        description="Checkout percent discounts. Collection and product scopes discount matching items. Customer-scoped offers stay private. The shop “On offer” filter only uses collection and product scopes."
        actions={
          <>
            <Link href="/experience/announcements">
              <Button size="sm" variant="ghost">
                Store bar
              </Button>
            </Link>
            <Link href="/experience/campaigns">
              <Button size="sm" variant="ghost">
                Email campaigns
              </Button>
            </Link>
            <Button size="sm" onClick={openCreate}>
              New offer
            </Button>
          </>
        }
      />

      <Panel flush className="overflow-hidden">
        <div className="flex flex-col gap-2 border-b border-line bg-[var(--paper-deep)]/40 px-3 py-2.5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <ListSelect
              label="Status"
              value={status}
              onChange={setStatus}
              options={[
                { value: "ALL", label: "All" },
                { value: "ACTIVE", label: "Active" },
                { value: "OFF", label: "Off" },
              ]}
            />
            <ListSelect
              label="Scope"
              value={scopeFilter}
              onChange={setScopeFilter}
              options={[
                { value: "ANY", label: "All scopes" },
                { value: "ALL", label: "Entire cart" },
                { value: "COLLECTION", label: "Collections" },
                { value: "PRODUCTS", label: "Products" },
                { value: "CUSTOMERS", label: "Customers" },
              ]}
            />
            <ListSelect
              label="Market"
              value={marketFilter}
              onChange={setMarketFilter}
              searchable
              options={[
                { value: "ALL", label: "All markets" },
                { value: "GLOBAL", label: "Global (any market)" },
                ...markets.map((m) => ({
                  value: m.id,
                  label: m.name,
                  detail: m.handle,
                })),
              ]}
            />
            <ListSelect
              label="Sort"
              value={sort}
              onChange={setSort}
              options={[
                { value: "code", label: "Code A–Z" },
                { value: "used", label: "Most used" },
                { value: "value", label: "Highest %" },
                { value: "ending", label: "Ending soon" },
              ]}
            />
          </div>
          <ListSearch value={q} onChange={setQ} placeholder="Search code or label…" />
        </div>

        {loading ? (
          <TableSkeleton rows={6} />
        ) : (
          <>
            <div className="overflow-x-auto">
            <table className="console-table min-w-[960px]">
              <thead>
                <tr>
                  <th>Code / label</th>
                  <th>Scope</th>
                  <th>Offer</th>
                  <th>Min order</th>
                  <th>Market</th>
                  <th>Used</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {pageItems.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <p className="font-medium uppercase">{c.code}</p>
                      {c.label ? (
                        <p className="text-[11px] text-muted">{c.label}</p>
                      ) : null}
                      {c.autoApply ? (
                        <span title="Best eligible auto offer wins at checkout">
                          <SoftBadge tone="terracotta">Auto</SoftBadge>
                        </span>
                      ) : (
                        <SoftBadge tone="neutral">Legacy code</SoftBadge>
                      )}
                    </td>
                    <td className="text-[12px] text-ink-soft">
                      {APPLIES_LABEL[c.appliesTo || "ALL"]}
                      {(c.targetIds?.length ?? 0) > 0 ? (
                        <span className="text-muted">
                          {" "}
                          · {c.targetIds!.length}
                        </span>
                      ) : null}
                    </td>
                    <td>{c.type === "PERCENT" ? `${c.value}%` : formatINR(c.value / 100)}</td>
                    <td>
                      {c.minSubtotalPaise > 0
                        ? formatINR(c.minSubtotalPaise / 100)
                        : "—"}
                    </td>
                    <td className="text-[12px] text-ink-soft">
                      {marketName(c.marketId)}
                    </td>
                    <td className="tabular-nums">
                      {c.usedCount}
                      {c.usageLimit ? ` / ${c.usageLimit}` : ""}
                    </td>
                    <td>
                      <SoftBadge tone={c.active ? "olive" : "neutral"}>
                        {c.active ? "Active" : "Off"}
                      </SoftBadge>
                    </td>
                    <td>
                      <div className="flex flex-wrap justify-end gap-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => openEdit(c)}
                        >
                          Edit
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          loading={busy === c.id}
                          onClick={() => void toggle(c)}
                        >
                          {c.active ? "Disable" : "Enable"}
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
                {pageItems.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="!py-10 text-center text-muted">
                      No offers match these filters.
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
              pageSize={PAGE_SIZE}
              onPageChange={setPage}
            />
          </>
        )}
      </Panel>

      {portalReady &&
        showForm &&
        createPortal(
          <div
            className="fixed inset-0 z-[320] flex items-end justify-center p-3 sm:items-center sm:p-4"
            role="presentation"
          >
            <button
              type="button"
              className="absolute inset-0 bg-ink/35 backdrop-blur-md"
              aria-label="Dismiss"
              onClick={closeForm}
            />
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="offer-form-title"
              className="glass-panel relative z-10 flex max-h-[min(40rem,90vh)] w-full max-w-2xl flex-col overflow-hidden !rounded-[22px] !shadow-[0_24px_64px_rgba(15,23,42,0.18)] animate-fade-up"
            >
              <div className="flex shrink-0 items-start justify-between gap-3 border-b border-line/70 px-5 py-4">
                <div className="min-w-0">
                  <p className="text-[10px] font-medium uppercase tracking-[0.16em] text-muted">
                    Offers
                  </p>
                  <h2
                    id="offer-form-title"
                    className="mt-1 text-lg font-semibold tracking-tight text-ink"
                  >
                    {editingId ? `Edit ${form.code}` : "New offer"}
                  </h2>
                  <p className="mt-1 text-[11px] leading-relaxed text-muted">
                    Auto-applies at checkout when criteria match. Shoppers never
                    enter a code. Collection and product offers percent-off
                    matching items only — the rest of the bag stays full price.
                    Multiple auto offers: the highest discount wins.
                  </p>
                </div>
                <Button size="sm" variant="ghost" onClick={closeForm}>
                  Close
                </Button>
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block">
                    <span className="text-xs font-medium text-muted">Code</span>
                    <input
                      className="field mt-1 uppercase"
                      placeholder="SAVE10"
                      value={form.code}
                      disabled={Boolean(editingId)}
                      onChange={(e) =>
                        setForm({ ...form, code: e.target.value })
                      }
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-medium text-muted">
                      Label (shopper-facing)
                    </span>
                    <input
                      className="field mt-1"
                      placeholder="10% off above ₹2,999"
                      value={form.label}
                      onChange={(e) =>
                        setForm({ ...form, label: e.target.value })
                      }
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-medium text-muted">
                      Percent off
                    </span>
                    <input
                      className="field mt-1"
                      inputMode="numeric"
                      value={form.value}
                      onChange={(e) =>
                        setForm({ ...form, value: e.target.value })
                      }
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-medium text-muted">
                      Min order (₹)
                    </span>
                    <input
                      className="field mt-1"
                      inputMode="numeric"
                      value={form.minOrder}
                      onChange={(e) =>
                        setForm({ ...form, minOrder: e.target.value })
                      }
                    />
                  </label>
                  <label className="block sm:col-span-2">
                    <ListSelect
                      label="Applies to"
                      className="w-full"
                      value={form.appliesTo}
                      onChange={(v) =>
                        setForm({
                          ...form,
                          appliesTo: v as AppliesTo,
                          targetIds: [],
                        })
                      }
                      options={[
                        { value: "ALL", label: "Entire cart" },
                        { value: "COLLECTION", label: "Specific collections" },
                        { value: "PRODUCTS", label: "Specific products" },
                        { value: "CUSTOMERS", label: "Specific customers" },
                      ]}
                    />
                    {form.appliesTo === "COLLECTION" ||
                    form.appliesTo === "PRODUCTS" ? (
                      <p className="mt-1.5 text-[11px] text-muted">
                        Percent applies only to matching items. Other bag lines
                        stay full price. Min order is on those items.
                      </p>
                    ) : form.appliesTo === "CUSTOMERS" ? (
                      <p className="mt-1.5 text-[11px] text-muted">
                        Qualifying customers get this percent on their whole
                        bag.
                      </p>
                    ) : (
                      <p className="mt-1.5 text-[11px] text-muted">
                        Percent off the entire bag.
                      </p>
                    )}
                  </label>
                  {form.appliesTo !== "ALL" ? (
                    <div className="sm:col-span-2">
                      <ListMultiSelect
                        label={
                          targetsLoading
                            ? `Targets (loading…)`
                            : `Targets · ${APPLIES_LABEL[form.appliesTo]}`
                        }
                        className="w-full"
                        value={form.targetIds}
                        onChange={(targetIds) =>
                          setForm({ ...form, targetIds })
                        }
                        options={targetOptions}
                        emptyLabel="Select one or more…"
                      />
                    </div>
                  ) : null}
                  <label className="block sm:col-span-2">
                    <ListSelect
                      label="Market"
                      className="w-full"
                      value={form.marketId}
                      onChange={(v) => setForm({ ...form, marketId: v })}
                      searchable
                      placeholder="All markets"
                      options={[
                        { value: "", label: "All markets" },
                        ...markets.map((m) => ({
                          value: m.id,
                          label: m.name,
                          detail: m.handle,
                        })),
                      ]}
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-medium text-muted">
                      Starts (optional)
                    </span>
                    <input
                      type="date"
                      className="field mt-1"
                      value={form.startsAt}
                      onChange={(e) =>
                        setForm({ ...form, startsAt: e.target.value })
                      }
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-medium text-muted">
                      Ends (optional)
                    </span>
                    <input
                      type="date"
                      className="field mt-1"
                      value={form.endsAt}
                      onChange={(e) =>
                        setForm({ ...form, endsAt: e.target.value })
                      }
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-medium text-muted">
                      Usage limit (optional)
                    </span>
                    <input
                      className="field mt-1"
                      inputMode="numeric"
                      placeholder="Unlimited"
                      value={form.usageLimit}
                      onChange={(e) =>
                        setForm({ ...form, usageLimit: e.target.value })
                      }
                    />
                  </label>
                </div>
              </div>

              <div className="panel-toolbar flex shrink-0 flex-wrap justify-end gap-2 border-t border-line/70 px-5 py-3.5">
                <Button size="sm" variant="ghost" onClick={closeForm}>
                  Cancel
                </Button>
                <Button
                  size="sm"
                  loading={busy === "new" || busy === `save-${editingId}`}
                  onClick={() => void save()}
                >
                  {editingId ? "Save changes" : "Create offer"}
                </Button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </RequireRole>
  );
}
