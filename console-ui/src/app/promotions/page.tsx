"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { RequireRole } from "@/components/require-role";
import {
  ListPagination,
  ListSearch,
  ListSelect,
} from "@/components/list-controls";
import {
  Button,
  PageHeader,
  SoftBadge,
  TableSkeleton,
  SegmentedControl,
} from "@/components/ui-kit";
import { useToast } from "@/components/toast";
import { useConfirm } from "@/components/confirm-dialog";
import { consoleApi, type CatalogOption } from "@/lib/api";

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
};

type Banner = {
  id: string;
  title: string;
  subtitle: string | null;
  imageUrl: string;
  ctaLabel: string | null;
  ctaHref: string | null;
  sortOrder: number;
  active: boolean;
};

type SaleWindow = {
  id: string;
  name: string;
  label: string | null;
  scope: "ALL" | "COLLECTION" | "CATEGORY" | "OCCASION";
  target: string | null;
  percentOff: number;
  active: boolean;
  startsAt: string | null;
  endsAt: string | null;
};

const PAGE_SIZE = 15;

const emptyCouponForm = {
  code: "",
  label: "",
  type: "PERCENT" as "PERCENT" | "FIXED",
  value: "10",
  minOrder: "0",
  usageLimit: "",
  startsAt: "",
  endsAt: "",
  autoApply: false,
};

const emptyBannerForm = {
  title: "",
  subtitle: "",
  imageUrl: "",
  ctaLabel: "Shop now",
  ctaHref: "/shop",
  sortOrder: "0",
};

const emptySaleForm = {
  name: "",
  label: "",
  scope: "CATEGORY" as "ALL" | "COLLECTION" | "CATEGORY" | "OCCASION",
  target: "",
  percentOff: "15",
};

export default function PromotionsPage() {
  const toast = useToast();
  const confirm = useConfirm();
  const bannerFileRef = useRef<HTMLInputElement>(null);
  const [tab, setTab] = useState<"coupons" | "banners" | "sales">("coupons");
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [banners, setBanners] = useState<Banner[]>([]);
  const [sales, setSales] = useState<SaleWindow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [showBannerForm, setShowBannerForm] = useState(false);
  const [showSaleForm, setShowSaleForm] = useState(false);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("ALL");
  const [sort, setSort] = useState("code");
  const [page, setPage] = useState(1);
  const [form, setForm] = useState(emptyCouponForm);
  const [bannerForm, setBannerForm] = useState(emptyBannerForm);
  const [saleForm, setSaleForm] = useState(emptySaleForm);
  const [catalogOptions, setCatalogOptions] = useState<CatalogOption[]>([]);

  async function load(silent = false) {
    if (!silent) setLoading(true);
    try {
      const [c, b, s, opts] = await Promise.all([
        consoleApi.listCoupons(),
        consoleApi.listBanners(true),
        consoleApi.listSales(),
        consoleApi.listCatalogOptions(),
      ]);
      setCoupons(c);
      setBanners(b);
      setSales(s);
      setCatalogOptions(opts.filter((o) => o.active));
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
  }, [q, status, sort]);

  const saleTargetOptions = useMemo(() => {
    if (saleForm.scope === "ALL") return [];
    return catalogOptions
      .filter((o) => o.type === saleForm.scope)
      .slice()
      .sort((a, b) => a.sortOrder - b.sortOrder || a.label.localeCompare(b.label))
      .map((o) => ({ value: o.label, label: o.label }));
  }, [catalogOptions, saleForm.scope]);

  useEffect(() => {
    if (saleForm.scope === "ALL") {
      if (saleForm.target) setSaleForm((f) => ({ ...f, target: "" }));
      return;
    }
    const stillValid = saleTargetOptions.some((o) => o.value === saleForm.target);
    if (!stillValid) {
      setSaleForm((f) => ({
        ...f,
        target: saleTargetOptions[0]?.value || "",
      }));
    }
  }, [saleForm.scope, saleForm.target, saleTargetOptions]);

  const filtered = useMemo(() => {
    let rows = [...coupons];
    if (status === "ACTIVE") rows = rows.filter((c) => c.active);
    if (status === "OFF") rows = rows.filter((c) => !c.active);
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
    } else {
      rows.sort((a, b) => a.code.localeCompare(b.code));
    }
    return rows;
  }, [coupons, q, status, sort]);

  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const pageItems = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  async function toggle(c: Coupon) {
    if (c.active) {
      const ok = await confirm({
        title: "Disable coupon?",
        description: `${c.code} will stop applying at checkout.`,
        confirmLabel: "Disable",
        tone: "danger",
      });
      if (!ok) return;
    }
    setBusy(c.id);
    try {
      await consoleApi.updateCoupon(c.id, { active: !c.active });
      await load(true);
      toast.success(c.active ? "Coupon disabled" : "Coupon enabled");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function create() {
    setBusy("new");
    try {
      const value = Number(form.value);
      const minOrder = Number(form.minOrder) || 0;
      await consoleApi.createCoupon({
        code: form.code,
        label: form.label.trim() || undefined,
        type: form.type,
        value: form.type === "FIXED" ? Math.round(value * 100) : value,
        minSubtotalPaise: Math.round(minOrder * 100),
        usageLimit: form.usageLimit ? Number(form.usageLimit) : undefined,
        startsAt: form.startsAt || undefined,
        endsAt: form.endsAt || undefined,
        autoApply: form.autoApply,
      });
      setShowForm(false);
      setForm(emptyCouponForm);
      await load(true);
      toast.success("Promotion created");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function createSale() {
    if (!saleForm.name.trim()) {
      toast.error("Sale name is required");
      return;
    }
    if (saleForm.scope !== "ALL" && !saleForm.target.trim()) {
      toast.error(
        `Select a ${saleForm.scope.toLowerCase()} from Master data`,
      );
      return;
    }
    setBusy("sale-new");
    try {
      await consoleApi.createSale({
        name: saleForm.name,
        label: saleForm.label.trim() || undefined,
        scope: saleForm.scope,
        target: saleForm.scope === "ALL" ? undefined : saleForm.target,
        percentOff: Number(saleForm.percentOff),
      });
      setShowSaleForm(false);
      setSaleForm(emptySaleForm);
      await load(true);
      toast.success("Sale created");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function toggleSale(s: SaleWindow) {
    setBusy(`s-${s.id}`);
    try {
      await consoleApi.updateSale(s.id, { active: !s.active });
      await load(true);
      toast.success(s.active ? "Sale disabled" : "Sale enabled");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function createBanner() {
    setBusy("banner-new");
    try {
      await consoleApi.createBanner({
        title: bannerForm.title,
        subtitle: bannerForm.subtitle || undefined,
        imageUrl: bannerForm.imageUrl,
        ctaLabel: bannerForm.ctaLabel || undefined,
        ctaHref: bannerForm.ctaHref || undefined,
        sortOrder: Number(bannerForm.sortOrder) || 0,
      });
      setShowBannerForm(false);
      setBannerForm(emptyBannerForm);
      await load(true);
      toast.success("Banner added");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function toggleBanner(b: Banner) {
    setBusy(`b-${b.id}`);
    try {
      await consoleApi.updateBanner(b.id, { active: !b.active });
      await load(true);
      toast.success(b.active ? "Banner hidden" : "Banner live");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function removeBanner(b: Banner) {
    const ok = await confirm({
      title: `Delete banner “${b.title}”?`,
      description: "This removes the banner from the storefront carousel.",
      confirmLabel: "Delete",
      tone: "danger",
    });
    if (!ok) return;
    setBusy(`bd-${b.id}`);
    try {
      await consoleApi.deleteBanner(b.id);
      await load(true);
      toast.success("Banner deleted");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function uploadBannerImage(file: File) {
    setBusy("banner-upload");
    try {
      const presign = await consoleApi.presignMedia({
        contentType: file.type || "image/jpeg",
        folder: "banners",
        filename: file.name,
      });
      if (presign.mock || !presign.uploadUrl) {
        throw new Error(
          presign.message ||
            "S3 not configured — paste an image URL instead.",
        );
      }
      const put = await fetch(presign.uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": file.type || "image/jpeg" },
        body: file,
      });
      if (!put.ok) throw new Error(`Upload failed (${put.status})`);
      setBannerForm((f) => ({ ...f, imageUrl: presign.publicUrl }));
      toast.success("Banner image uploaded");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
      if (bannerFileRef.current) bannerFileRef.current.value = "";
    }
  }

  return (
    <RequireRole roles={["OWNER", "ADMIN"]}>
      <PageHeader
        eyebrow="Offers"
        title="Promotions"
        description="Coupons, auto discounts (e.g. 10% above ₹X), and home carousel banners."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <SegmentedControl
              value={tab}
              onChange={(v) => setTab(v as "coupons" | "banners" | "sales")}
              options={[
                { value: "coupons", label: "Coupons" },
                { value: "sales", label: "Sales" },
                { value: "banners", label: "Banners" },
              ]}
            />
            {tab === "coupons" ? (
              <Button size="sm" onClick={() => setShowForm((v) => !v)}>
                {showForm ? "Close" : "New promo"}
              </Button>
            ) : tab === "sales" ? (
              <Button size="sm" onClick={() => setShowSaleForm((v) => !v)}>
                {showSaleForm ? "Close" : "New sale"}
              </Button>
            ) : (
              <Button size="sm" onClick={() => setShowBannerForm((v) => !v)}>
                {showBannerForm ? "Close" : "Add banner"}
              </Button>
            )}
          </div>
        }
      />

      {tab === "coupons" && showForm && (
        <div className="mb-4 space-y-3 rounded-sm border border-line bg-surface p-4 shadow-[0_1px_0_rgba(26,35,50,0.03)]">
          <p className="text-[11px] text-muted">
            Examples: 10% off orders above ₹2,999 · ₹500 flat off · code{" "}
            <code>DIWALI20</code> · or auto-apply with no code needed.
          </p>
          <div className="flex flex-wrap items-end gap-2">
            <label className="block">
              <span className="text-xs font-medium text-muted">
                Code
              </span>
              <input
                className="field mt-1 max-w-[140px] uppercase"
                placeholder="SAVE10"
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value })}
              />
            </label>
            <label className="block min-w-[180px] flex-1">
              <span className="text-xs font-medium text-muted">
                Label (shopper-facing)
              </span>
              <input
                className="field mt-1"
                placeholder="10% off above ₹2,999"
                value={form.label}
                onChange={(e) => setForm({ ...form, label: e.target.value })}
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-muted">
                Type
              </span>
              <ListSelect
                className="mt-1 w-auto min-w-[140px]"
                value={form.type}
                onChange={(v) =>
                  setForm({
                    ...form,
                    type: v as "PERCENT" | "FIXED",
                  })
                }
                options={[
                  { value: "PERCENT", label: "Percent %" },
                  { value: "FIXED", label: "Flat ₹" },
                ]}
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-muted">
                {form.type === "PERCENT" ? "Percent" : "Amount ₹"}
              </span>
              <input
                className="field mt-1 w-24"
                value={form.value}
                onChange={(e) => setForm({ ...form, value: e.target.value })}
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-muted">
                Min order ₹
              </span>
              <input
                className="field mt-1 w-28"
                placeholder="0"
                value={form.minOrder}
                onChange={(e) => setForm({ ...form, minOrder: e.target.value })}
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-muted">
                Usage limit
              </span>
              <input
                className="field mt-1 w-24"
                placeholder="∞"
                value={form.usageLimit}
                onChange={(e) =>
                  setForm({ ...form, usageLimit: e.target.value })
                }
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-muted">
                Starts
              </span>
              <input
                type="date"
                className="field mt-1 w-auto"
                value={form.startsAt}
                onChange={(e) => setForm({ ...form, startsAt: e.target.value })}
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-muted">
                Ends
              </span>
              <input
                type="date"
                className="field mt-1 w-auto"
                value={form.endsAt}
                onChange={(e) => setForm({ ...form, endsAt: e.target.value })}
              />
            </label>
            <label className="flex items-center gap-2 pb-2 text-xs">
              <input
                type="checkbox"
                checked={form.autoApply}
                onChange={(e) =>
                  setForm({ ...form, autoApply: e.target.checked })
                }
              />
              Auto-apply (no code)
            </label>
            <Button size="sm" loading={busy === "new"} onClick={() => void create()}>
              Create
            </Button>
          </div>
        </div>
      )}

      {tab === "sales" && showSaleForm && (
        <div className="mb-4 space-y-3 rounded-sm border border-line bg-surface p-4">
          <p className="text-[11px] text-muted">
            Sale windows reduce prices on the storefront automatically — e.g. 15%
            off Kurtas category.
          </p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <input
              className="field"
              placeholder="Internal name"
              value={saleForm.name}
              onChange={(e) =>
                setSaleForm((f) => ({ ...f, name: e.target.value }))
              }
            />
            <input
              className="field"
              placeholder="Shopper label"
              value={saleForm.label}
              onChange={(e) =>
                setSaleForm((f) => ({ ...f, label: e.target.value }))
              }
            />
            <ListSelect
              className="w-full"
              value={saleForm.scope}
              onChange={(v) =>
                setSaleForm((f) => ({
                  ...f,
                  scope: v as SaleWindow["scope"],
                  target: "",
                }))
              }
              options={[
                { value: "ALL", label: "All products" },
                { value: "COLLECTION", label: "Collection" },
                { value: "CATEGORY", label: "Category" },
                { value: "OCCASION", label: "Occasion" },
              ]}
            />
            {saleForm.scope !== "ALL" ? (
              saleTargetOptions.length > 0 ? (
                <ListSelect
                  className="w-full"
                  value={saleForm.target}
                  onChange={(v) =>
                    setSaleForm((f) => ({ ...f, target: v }))
                  }
                  options={saleTargetOptions}
                />
              ) : (
                <p className="self-center text-[11px] text-terracotta">
                  No {saleForm.scope.toLowerCase()} options — add them in Master
                  data.
                </p>
              )
            ) : null}
            <input
              className="field"
              type="number"
              min={1}
              max={90}
              placeholder="Percent off"
              value={saleForm.percentOff}
              onChange={(e) =>
                setSaleForm((f) => ({ ...f, percentOff: e.target.value }))
              }
            />
          </div>
          <Button
            size="sm"
            loading={busy === "sale-new"}
            onClick={() => void createSale()}
          >
            Create sale
          </Button>
        </div>
      )}

      {tab === "banners" && showBannerForm && (
        <div className="mb-4 flex flex-wrap items-end gap-2 border border-line bg-surface p-4">
          <label className="block min-w-[160px] flex-1">
            <span className="text-xs font-medium text-muted">
              Title
            </span>
            <input
              className="field mt-1"
              value={bannerForm.title}
              onChange={(e) =>
                setBannerForm({ ...bannerForm, title: e.target.value })
              }
            />
          </label>
          <label className="block min-w-[160px] flex-1">
            <span className="text-xs font-medium text-muted">
              Subtitle
            </span>
            <input
              className="field mt-1"
              value={bannerForm.subtitle}
              onChange={(e) =>
                setBannerForm({ ...bannerForm, subtitle: e.target.value })
              }
            />
          </label>
          <label className="block min-w-[220px] flex-[2]">
            <span className="text-xs font-medium text-muted">
              Image URL
            </span>
            <div className="mt-1 flex flex-wrap gap-2">
              <input
                className="field min-w-[180px] flex-1"
                placeholder="https://… or upload"
                value={bannerForm.imageUrl}
                onChange={(e) =>
                  setBannerForm({ ...bannerForm, imageUrl: e.target.value })
                }
              />
              <input
                ref={bannerFileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void uploadBannerImage(file);
                }}
              />
              <Button
                size="sm"
                variant="secondary"
                loading={busy === "banner-upload"}
                onClick={() => bannerFileRef.current?.click()}
              >
                Upload image
              </Button>
            </div>
          </label>
          <label className="block">
            <span className="text-xs font-medium text-muted">
              CTA label
            </span>
            <input
              className="field mt-1 w-28"
              value={bannerForm.ctaLabel}
              onChange={(e) =>
                setBannerForm({ ...bannerForm, ctaLabel: e.target.value })
              }
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-muted">
              CTA link
            </span>
            <input
              className="field mt-1 w-28"
              value={bannerForm.ctaHref}
              onChange={(e) =>
                setBannerForm({ ...bannerForm, ctaHref: e.target.value })
              }
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-muted">
              Order
            </span>
            <input
              className="field mt-1 w-16"
              value={bannerForm.sortOrder}
              onChange={(e) =>
                setBannerForm({ ...bannerForm, sortOrder: e.target.value })
              }
            />
          </label>
          <Button
            size="sm"
            loading={busy === "banner-new"}
            onClick={() => void createBanner()}
          >
            Add
          </Button>
        </div>
      )}

      {tab === "coupons" && (
        <>
          <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap gap-2">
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
                label="Sort"
                value={sort}
                onChange={setSort}
                options={[
                  { value: "code", label: "Code" },
                  { value: "used", label: "Most used" },
                ]}
              />
            </div>
            <ListSearch value={q} onChange={setQ} placeholder="Search…" />
          </div>

          {loading ? (
            <TableSkeleton rows={6} />
          ) : (
            <div className="border border-line bg-surface">
              <table className="console-table">
                <thead>
                  <tr>
                    <th>Code / label</th>
                    <th>Offer</th>
                    <th>Min ₹</th>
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
                        {c.label && (
                          <p className="text-[11px] text-muted">{c.label}</p>
                        )}
                        {c.autoApply && (
                          <SoftBadge tone="terracotta">Auto</SoftBadge>
                        )}
                      </td>
                      <td>
                        {c.type === "PERCENT"
                          ? `${c.value}%`
                          : `₹${(c.value / 100).toFixed(0)}`}
                      </td>
                      <td>
                        {c.minSubtotalPaise > 0
                          ? `₹${(c.minSubtotalPaise / 100).toFixed(0)}`
                          : "—"}
                      </td>
                      <td>
                        {c.usedCount}
                        {c.usageLimit ? ` / ${c.usageLimit}` : ""}
                      </td>
                      <td>
                        <SoftBadge tone={c.active ? "olive" : "neutral"}>
                          {c.active ? "Active" : "Off"}
                        </SoftBadge>
                      </td>
                      <td>
                        <Button
                          size="sm"
                          variant="ghost"
                          loading={busy === c.id}
                          onClick={() => void toggle(c)}
                        >
                          {c.active ? "Disable" : "Enable"}
                        </Button>
                      </td>
                    </tr>
                  ))}
                  {pageItems.length === 0 && (
                    <tr>
                      <td colSpan={6} className="!py-10 text-center text-muted">
                        No promotions yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
              <ListPagination
                page={page}
                totalPages={totalPages}
                total={total}
                pageSize={PAGE_SIZE}
                onPageChange={setPage}
              />
            </div>
          )}
        </>
      )}

      {tab === "sales" &&
        (loading ? (
          <TableSkeleton rows={4} />
        ) : (
          <div className="space-y-3">
            {sales.length === 0 && (
              <p className="border border-dashed border-line py-12 text-center text-sm text-muted">
                No sale windows — create one to show reduced prices on the shop.
              </p>
            )}
            {sales.map((s) => (
              <div
                key={s.id}
                className="flex flex-wrap items-center gap-4 border border-line bg-surface p-4"
              >
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{s.name}</p>
                  <p className="text-[11px] text-muted">
                    {s.label || `${s.percentOff}% off`} ·{" "}
                    {s.scope === "ALL"
                      ? "All products"
                      : `${s.scope}: ${s.target}`}
                  </p>
                </div>
                <SoftBadge tone={s.active ? "olive" : "neutral"}>
                  {s.active ? "Live" : "Off"}
                </SoftBadge>
                <Button
                  size="sm"
                  variant="ghost"
                  loading={busy === `s-${s.id}`}
                  onClick={() => void toggleSale(s)}
                >
                  {s.active ? "Disable" : "Enable"}
                </Button>
              </div>
            ))}
          </div>
        ))}

      {tab === "banners" &&
        (loading ? (
          <TableSkeleton rows={5} />
        ) : (
          <div className="space-y-3">
            {banners.length === 0 && (
              <p className="border border-dashed border-line py-12 text-center text-sm text-muted">
                No banners — add slides for the storefront home carousel.
              </p>
            )}
            {banners.map((b) => (
              <div
                key={b.id}
                className="flex flex-wrap items-center gap-4 border border-line bg-surface p-3"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={b.imageUrl}
                  alt=""
                  className="h-16 w-24 object-cover"
                />
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{b.title}</p>
                  {b.subtitle && (
                    <p className="text-[11px] text-muted">{b.subtitle}</p>
                  )}
                  <p className="text-[10px] text-muted">
                    Order {b.sortOrder}
                    {b.ctaHref ? ` · ${b.ctaLabel || "CTA"} → ${b.ctaHref}` : ""}
                  </p>
                </div>
                <SoftBadge tone={b.active ? "olive" : "neutral"}>
                  {b.active ? "Live" : "Off"}
                </SoftBadge>
                <div className="row-actions">
                  <Button
                    size="sm"
                    variant="ghost"
                    loading={busy === `b-${b.id}`}
                    onClick={() => void toggleBanner(b)}
                  >
                    {b.active ? "Hide" : "Show"}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    loading={busy === `bd-${b.id}`}
                    onClick={() => void removeBanner(b)}
                  >
                    Delete
                  </Button>
                </div>
              </div>
            ))}
          </div>
        ))}
    </RequireRole>
  );
}
