"use client";

import { useEffect, useMemo, useRef, useState } from "react";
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
  SoftBadge,
  TableSkeleton,
  SegmentedControl,
} from "@/components/ui-kit";
import { useToast } from "@/components/toast";
import { useConfirm } from "@/components/confirm-dialog";
import { consoleApi, type CatalogOption } from "@/lib/api";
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
  linkKind: "SALE" | "COUPON" | null;
  linkId: string | null;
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
  linkKind: "" as "" | "SALE" | "COUPON",
  linkId: "",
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
  const [editingCouponId, setEditingCouponId] = useState<string | null>(null);
  const [editingSaleId, setEditingSaleId] = useState<string | null>(null);
  const [editingBannerId, setEditingBannerId] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("ALL");
  const [sort, setSort] = useState("code");
  const [bannerStatus, setBannerStatus] = useState("ALL");
  const [bannerSort, setBannerSort] = useState("order");
  const [page, setPage] = useState(1);
  const [form, setForm] = useState(emptyCouponForm);
  const [bannerForm, setBannerForm] = useState(emptyBannerForm);
  const [saleForm, setSaleForm] = useState(emptySaleForm);
  const [catalogOptions, setCatalogOptions] = useState<CatalogOption[]>([]);
  const [portalReady, setPortalReady] = useState(false);

  useEffect(() => setPortalReady(true), []);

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

  const filteredBanners = useMemo(() => {
    let rows = [...banners];
    if (bannerStatus === "LIVE") rows = rows.filter((b) => b.active);
    if (bannerStatus === "OFF") rows = rows.filter((b) => !b.active);
    if (bannerSort === "title") {
      rows.sort((a, b) => a.title.localeCompare(b.title));
    } else {
      rows.sort(
        (a, b) =>
          a.sortOrder - b.sortOrder || a.title.localeCompare(b.title),
      );
    }
    return rows;
  }, [banners, bannerStatus, bannerSort]);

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

  function closeCouponForm() {
    setShowForm(false);
    setEditingCouponId(null);
    setForm(emptyCouponForm);
  }

  function openCouponCreate() {
    setEditingCouponId(null);
    setForm(emptyCouponForm);
    setShowForm(true);
  }

  function openCouponEdit(c: Coupon) {
    setEditingCouponId(c.id);
    setForm({
      code: c.code,
      label: c.label || "",
      type: c.type,
      value:
        c.type === "FIXED"
          ? String(Math.round(c.value / 100))
          : String(c.value),
      minOrder:
        c.minSubtotalPaise > 0
          ? String(Math.round(c.minSubtotalPaise / 100))
          : "0",
      usageLimit: c.usageLimit != null ? String(c.usageLimit) : "",
      startsAt: c.startsAt ? c.startsAt.slice(0, 10) : "",
      endsAt: c.endsAt ? c.endsAt.slice(0, 10) : "",
      autoApply: c.autoApply,
    });
    setShowForm(true);
    setTab("coupons");
  }

  function closeSaleForm() {
    setShowSaleForm(false);
    setEditingSaleId(null);
    setSaleForm(emptySaleForm);
  }

  function openSaleCreate() {
    setEditingSaleId(null);
    setSaleForm(emptySaleForm);
    setShowSaleForm(true);
  }

  function openSaleEdit(s: SaleWindow) {
    setEditingSaleId(s.id);
    setSaleForm({
      name: s.name,
      label: s.label || "",
      scope: s.scope,
      target: s.target || "",
      percentOff: String(s.percentOff),
    });
    setShowSaleForm(true);
    setTab("sales");
  }

  async function create() {
    setBusy(editingCouponId ? `coupon-save-${editingCouponId}` : "new");
    try {
      const value = Number(form.value);
      const minOrder = Number(form.minOrder) || 0;
      const body = {
        label: form.label.trim() || null,
        type: form.type,
        value: form.type === "FIXED" ? Math.round(value * 100) : value,
        minSubtotalPaise: Math.round(minOrder * 100),
        usageLimit: form.usageLimit ? Number(form.usageLimit) : null,
        startsAt: form.startsAt || null,
        endsAt: form.endsAt || null,
        autoApply: form.autoApply,
      };
      if (editingCouponId) {
        await consoleApi.updateCoupon(editingCouponId, body);
        toast.success("Coupon updated");
      } else {
        await consoleApi.createCoupon({
          code: form.code,
          label: form.label.trim() || undefined,
          type: form.type,
          value: body.value,
          minSubtotalPaise: body.minSubtotalPaise,
          usageLimit: form.usageLimit ? Number(form.usageLimit) : undefined,
          startsAt: form.startsAt || undefined,
          endsAt: form.endsAt || undefined,
          autoApply: form.autoApply,
        });
        toast.success("Promotion created");
      }
      closeCouponForm();
      await load(true);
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
    setBusy(editingSaleId ? `sale-save-${editingSaleId}` : "sale-new");
    try {
      const body = {
        name: saleForm.name,
        label: saleForm.label.trim() || null,
        scope: saleForm.scope,
        target: saleForm.scope === "ALL" ? null : saleForm.target,
        percentOff: Number(saleForm.percentOff),
      };
      if (editingSaleId) {
        await consoleApi.updateSale(editingSaleId, body);
        toast.success("Sale updated");
      } else {
        await consoleApi.createSale({
          name: saleForm.name,
          label: saleForm.label.trim() || undefined,
          scope: saleForm.scope,
          target: saleForm.scope === "ALL" ? undefined : saleForm.target,
          percentOff: Number(saleForm.percentOff),
        });
        toast.success("Sale created");
      }
      closeSaleForm();
      await load(true);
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

  function closeBannerForm() {
    setShowBannerForm(false);
    setEditingBannerId(null);
    setBannerForm(emptyBannerForm);
  }

  function openBannerCreate() {
    setEditingBannerId(null);
    setBannerForm(emptyBannerForm);
    setShowBannerForm(true);
  }

  const formOpen = showForm || showSaleForm || showBannerForm;

  function closeActiveForm() {
    if (showForm) closeCouponForm();
    else if (showSaleForm) closeSaleForm();
    else if (showBannerForm) closeBannerForm();
  }

  useEffect(() => {
    if (!formOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (showForm) closeCouponForm();
        else if (showSaleForm) closeSaleForm();
        else if (showBannerForm) closeBannerForm();
      }
    };
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formOpen]);

  function openBannerEdit(b: Banner) {
    setEditingBannerId(b.id);
    setBannerForm({
      title: b.title,
      subtitle: b.subtitle || "",
      imageUrl: b.imageUrl,
      ctaLabel: b.ctaLabel || "",
      ctaHref: b.ctaHref || "",
      sortOrder: String(b.sortOrder),
      linkKind: b.linkKind || "",
      linkId: b.linkId || "",
    });
    setShowBannerForm(true);
    setTab("banners");
  }

  function linkedPromoLive(b: Banner): boolean | null {
    if (!b.linkKind || !b.linkId) return null;
    const now = Date.now();
    if (b.linkKind === "SALE") {
      const s = sales.find((x) => x.id === b.linkId);
      if (!s) return false;
      if (!s.active) return false;
      if (s.startsAt && new Date(s.startsAt).getTime() > now) return false;
      if (s.endsAt && new Date(s.endsAt).getTime() < now) return false;
      return true;
    }
    const c = coupons.find((x) => x.id === b.linkId);
    if (!c) return false;
    if (!c.active) return false;
    if (c.startsAt && new Date(c.startsAt).getTime() > now) return false;
    if (c.endsAt && new Date(c.endsAt).getTime() < now) return false;
    if (c.usageLimit != null && c.usedCount >= c.usageLimit) return false;
    return true;
  }

  function linkedPromoLabel(b: Banner): string | null {
    if (!b.linkKind || !b.linkId) return null;
    if (b.linkKind === "SALE") {
      const s = sales.find((x) => x.id === b.linkId);
      return s ? `Sale · ${s.name}` : "Sale · missing";
    }
    const c = coupons.find((x) => x.id === b.linkId);
    return c ? `Coupon · ${c.code}` : "Coupon · missing";
  }

  async function createBanner() {
    if (!bannerForm.title.trim()) {
      toast.error("Title is required");
      return;
    }
    if (!bannerForm.imageUrl.trim()) {
      toast.error("Image is required");
      return;
    }
    if (bannerForm.linkKind && !bannerForm.linkId) {
      toast.error("Select the linked sale or coupon");
      return;
    }
    setBusy(
      editingBannerId ? `banner-save-${editingBannerId}` : "banner-new",
    );
    try {
      const body = {
        title: bannerForm.title,
        subtitle: bannerForm.subtitle.trim() || null,
        imageUrl: bannerForm.imageUrl,
        ctaLabel: bannerForm.ctaLabel.trim() || null,
        ctaHref: bannerForm.ctaHref.trim() || null,
        sortOrder: Number(bannerForm.sortOrder) || 0,
        linkKind: bannerForm.linkKind || null,
        linkId: bannerForm.linkKind ? bannerForm.linkId : null,
      };
      if (editingBannerId) {
        await consoleApi.updateBanner(editingBannerId, body);
        toast.success("Banner updated");
      } else {
        await consoleApi.createBanner({
          title: bannerForm.title,
          subtitle: bannerForm.subtitle.trim() || undefined,
          imageUrl: bannerForm.imageUrl,
          ctaLabel: bannerForm.ctaLabel.trim() || undefined,
          ctaHref: bannerForm.ctaHref.trim() || undefined,
          sortOrder: Number(bannerForm.sortOrder) || 0,
          linkKind: bannerForm.linkKind || null,
          linkId: bannerForm.linkKind ? bannerForm.linkId : null,
        });
        toast.success("Banner added");
      }
      closeBannerForm();
      await load(true);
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
        eyebrow="Marketing"
        title="Offers"
        description="Coupons, auto discounts (e.g. 10% above ₹X), and home carousel banners."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <SegmentedControl
              value={tab}
              onChange={(v) => {
                closeActiveForm();
                setTab(v as "coupons" | "banners" | "sales");
              }}
              options={[
                { value: "coupons", label: "Coupons" },
                { value: "sales", label: "Sales" },
                { value: "banners", label: "Banners" },
              ]}
            />
            {tab === "coupons" ? (
              <Button size="sm" onClick={openCouponCreate}>
                New promo
              </Button>
            ) : tab === "sales" ? (
              <Button size="sm" onClick={openSaleCreate}>
                New sale
              </Button>
            ) : (
              <Button size="sm" onClick={openBannerCreate}>
                Add banner
              </Button>
            )}
          </div>
        }
      />

      {portalReady &&
        formOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[320] flex items-end justify-center p-3 sm:items-center sm:p-4"
            role="presentation"
          >
            <button
              type="button"
              className="absolute inset-0 bg-ink/35 backdrop-blur-md"
              aria-label="Dismiss"
              onClick={closeActiveForm}
            />
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="promo-form-title"
              className="glass-panel relative z-10 flex max-h-[min(40rem,90vh)] w-full max-w-2xl flex-col overflow-hidden !rounded-[22px] !shadow-[0_24px_64px_rgba(15,23,42,0.18)] animate-fade-up"
            >
              <div className="flex shrink-0 items-start justify-between gap-3 border-b border-line/70 px-5 py-4">
                <div className="min-w-0">
                  <p className="text-[10px] font-medium uppercase tracking-[0.16em] text-muted">
                    Promotions
                  </p>
                  <h2
                    id="promo-form-title"
                    className="mt-1 text-lg font-semibold tracking-tight text-ink"
                  >
                    {showForm
                      ? editingCouponId
                        ? `Edit ${form.code}`
                        : "New coupon"
                      : showSaleForm
                        ? editingSaleId
                          ? "Edit sale"
                          : "New sale"
                        : editingBannerId
                          ? "Edit banner"
                          : "Add banner"}
                  </h2>
                  <p className="mt-1 text-[11px] leading-relaxed text-muted">
                    {showForm
                      ? editingCouponId
                        ? "Code cannot be changed."
                        : "Percent or flat off, optional min order, code or auto-apply."
                      : showSaleForm
                        ? "Reduces storefront prices on matching products — no code needed."
                        : "Homepage carousel slide. Optionally link to a sale or coupon."}
                  </p>
                </div>
                <Button size="sm" variant="ghost" onClick={closeActiveForm}>
                  Close
                </Button>
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
                {showForm ? (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block">
                      <span className="text-xs font-medium text-muted">Code</span>
                      <input
                        className="field mt-1 uppercase"
                        placeholder="SAVE10"
                        value={form.code}
                        disabled={Boolean(editingCouponId)}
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
                      <span className="text-xs font-medium text-muted">Type</span>
                      <ListSelect
                        className="mt-1 w-full"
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
                        className="field mt-1"
                        value={form.value}
                        onChange={(e) =>
                          setForm({ ...form, value: e.target.value })
                        }
                      />
                    </label>
                    <label className="block">
                      <span className="text-xs font-medium text-muted">
                        Min order ₹
                      </span>
                      <input
                        className="field mt-1"
                        placeholder="0"
                        value={form.minOrder}
                        onChange={(e) =>
                          setForm({ ...form, minOrder: e.target.value })
                        }
                      />
                    </label>
                    <label className="block">
                      <span className="text-xs font-medium text-muted">
                        Usage limit
                      </span>
                      <input
                        className="field mt-1"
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
                        className="field mt-1"
                        value={form.startsAt}
                        onChange={(e) =>
                          setForm({ ...form, startsAt: e.target.value })
                        }
                      />
                    </label>
                    <label className="block">
                      <span className="text-xs font-medium text-muted">Ends</span>
                      <input
                        type="date"
                        className="field mt-1"
                        value={form.endsAt}
                        onChange={(e) =>
                          setForm({ ...form, endsAt: e.target.value })
                        }
                      />
                    </label>
                    <label className="flex items-center gap-2 text-xs sm:col-span-2">
                      <input
                        type="checkbox"
                        checked={form.autoApply}
                        onChange={(e) =>
                          setForm({ ...form, autoApply: e.target.checked })
                        }
                      />
                      Auto-apply (no code)
                    </label>
                  </div>
                ) : null}

                {showSaleForm ? (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block">
                      <span className="text-xs font-medium text-muted">
                        Internal name
                      </span>
                      <input
                        className="field mt-1"
                        value={saleForm.name}
                        onChange={(e) =>
                          setSaleForm((f) => ({ ...f, name: e.target.value }))
                        }
                      />
                    </label>
                    <label className="block">
                      <span className="text-xs font-medium text-muted">
                        Shopper label
                      </span>
                      <input
                        className="field mt-1"
                        value={saleForm.label}
                        onChange={(e) =>
                          setSaleForm((f) => ({ ...f, label: e.target.value }))
                        }
                      />
                    </label>
                    <label className="block">
                      <span className="text-xs font-medium text-muted">Scope</span>
                      <ListSelect
                        className="mt-1 w-full"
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
                    </label>
                    {saleForm.scope !== "ALL" ? (
                      saleTargetOptions.length > 0 ? (
                        <label className="block">
                          <span className="text-xs font-medium text-muted">
                            Target
                          </span>
                          <ListSelect
                            className="mt-1 w-full"
                            value={saleForm.target}
                            onChange={(v) =>
                              setSaleForm((f) => ({ ...f, target: v }))
                            }
                            options={saleTargetOptions}
                          />
                        </label>
                      ) : (
                        <p className="self-end text-[11px] text-terracotta">
                          No {saleForm.scope.toLowerCase()} options — add them in
                          Master data.
                        </p>
                      )
                    ) : null}
                    <label className="block">
                      <span className="text-xs font-medium text-muted">
                        Percent off
                      </span>
                      <input
                        className="field mt-1"
                        type="number"
                        min={1}
                        max={90}
                        value={saleForm.percentOff}
                        onChange={(e) =>
                          setSaleForm((f) => ({
                            ...f,
                            percentOff: e.target.value,
                          }))
                        }
                      />
                    </label>
                  </div>
                ) : null}

                {showBannerForm ? (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block sm:col-span-2">
                      <span className="text-xs font-medium text-muted">
                        Title
                      </span>
                      <input
                        className="field mt-1"
                        value={bannerForm.title}
                        onChange={(e) =>
                          setBannerForm({
                            ...bannerForm,
                            title: e.target.value,
                          })
                        }
                      />
                    </label>
                    <label className="block sm:col-span-2">
                      <span className="text-xs font-medium text-muted">
                        Subtitle
                      </span>
                      <input
                        className="field mt-1"
                        value={bannerForm.subtitle}
                        onChange={(e) =>
                          setBannerForm({
                            ...bannerForm,
                            subtitle: e.target.value,
                          })
                        }
                      />
                    </label>
                    <label className="block sm:col-span-2">
                      <span className="text-xs font-medium text-muted">
                        Image URL
                      </span>
                      <div className="mt-1 flex flex-wrap gap-2">
                        <input
                          className="field min-w-[180px] flex-1"
                          placeholder="https://… or upload"
                          value={bannerForm.imageUrl}
                          onChange={(e) =>
                            setBannerForm({
                              ...bannerForm,
                              imageUrl: e.target.value,
                            })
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
                        className="field mt-1"
                        value={bannerForm.ctaLabel}
                        onChange={(e) =>
                          setBannerForm({
                            ...bannerForm,
                            ctaLabel: e.target.value,
                          })
                        }
                      />
                    </label>
                    <label className="block">
                      <span className="text-xs font-medium text-muted">
                        CTA link
                      </span>
                      <input
                        className="field mt-1"
                        value={bannerForm.ctaHref}
                        onChange={(e) =>
                          setBannerForm({
                            ...bannerForm,
                            ctaHref: e.target.value,
                          })
                        }
                      />
                    </label>
                    <label className="block">
                      <span className="text-xs font-medium text-muted">
                        Order
                      </span>
                      <input
                        className="field mt-1"
                        value={bannerForm.sortOrder}
                        onChange={(e) =>
                          setBannerForm({
                            ...bannerForm,
                            sortOrder: e.target.value,
                          })
                        }
                      />
                    </label>
                    <ListSelect
                      label="Link to promo"
                      value={bannerForm.linkKind || "NONE"}
                      onChange={(v) =>
                        setBannerForm({
                          ...bannerForm,
                          linkKind:
                            v === "NONE" ? "" : (v as "SALE" | "COUPON"),
                          linkId: "",
                        })
                      }
                      options={[
                        {
                          value: "NONE",
                          label: "None (always show when live)",
                        },
                        { value: "SALE", label: "Sale window" },
                        { value: "COUPON", label: "Coupon" },
                      ]}
                    />
                    {bannerForm.linkKind === "SALE" ? (
                      <ListSelect
                        label="Sale"
                        value={bannerForm.linkId}
                        onChange={(v) =>
                          setBannerForm({ ...bannerForm, linkId: v || "" })
                        }
                        options={sales.map((s) => ({
                          value: s.id,
                          label: `${s.active ? "" : "(off) "}${s.name}`,
                          detail: s.label || undefined,
                        }))}
                        placeholder="Select sale"
                      />
                    ) : null}
                    {bannerForm.linkKind === "COUPON" ? (
                      <ListSelect
                        label="Coupon"
                        value={bannerForm.linkId}
                        onChange={(v) =>
                          setBannerForm({ ...bannerForm, linkId: v || "" })
                        }
                        options={coupons.map((c) => ({
                          value: c.id,
                          label: `${c.active ? "" : "(off) "}${c.code}`,
                          detail: c.label || undefined,
                        }))}
                        placeholder="Select coupon"
                      />
                    ) : null}
                    {bannerForm.linkKind ? (
                      <p className="text-[11px] text-muted sm:col-span-2">
                        Storefront hides this banner when the linked{" "}
                        {bannerForm.linkKind === "SALE" ? "sale" : "coupon"} is
                        off, expired, or used up — even if the banner is still
                        Live.
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </div>

              <div className="panel-toolbar flex shrink-0 flex-wrap justify-end gap-2 border-t border-line/70 px-5 py-3.5">
                <Button size="sm" variant="ghost" onClick={closeActiveForm}>
                  Cancel
                </Button>
                {showForm ? (
                  <Button
                    size="sm"
                    loading={
                      busy === "new" ||
                      Boolean(
                        editingCouponId &&
                          busy === `coupon-save-${editingCouponId}`,
                      )
                    }
                    onClick={() => void create()}
                  >
                    {editingCouponId ? "Save changes" : "Create"}
                  </Button>
                ) : null}
                {showSaleForm ? (
                  <Button
                    size="sm"
                    loading={
                      busy === "sale-new" ||
                      Boolean(
                        editingSaleId && busy === `sale-save-${editingSaleId}`,
                      )
                    }
                    onClick={() => void createSale()}
                  >
                    {editingSaleId ? "Save changes" : "Create sale"}
                  </Button>
                ) : null}
                {showBannerForm ? (
                  <Button
                    size="sm"
                    loading={
                      busy === "banner-new" ||
                      Boolean(
                        editingBannerId &&
                          busy === `banner-save-${editingBannerId}`,
                      )
                    }
                    onClick={() => void createBanner()}
                  >
                    {editingBannerId ? "Save changes" : "Add"}
                  </Button>
                ) : null}
              </div>
            </div>
          </div>,
          document.body,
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
                          : formatINR(c.value / 100)}
                      </td>
                      <td>
                        {c.minSubtotalPaise > 0
                          ? formatINR(c.minSubtotalPaise / 100)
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
                        <div className="flex flex-wrap justify-end gap-1">
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => openCouponEdit(c)}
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
                  onClick={() => openSaleEdit(s)}
                >
                  Edit
                </Button>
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
            <div className="flex flex-wrap gap-2">
              <ListSelect
                label="Status"
                value={bannerStatus}
                onChange={setBannerStatus}
                options={[
                  { value: "ALL", label: "All" },
                  { value: "LIVE", label: "Live" },
                  { value: "OFF", label: "Off" },
                ]}
              />
              <ListSelect
                label="Sort"
                value={bannerSort}
                onChange={setBannerSort}
                options={[
                  { value: "order", label: "Order" },
                  { value: "title", label: "Title" },
                ]}
              />
            </div>
            {filteredBanners.length === 0 && (
              <p className="border border-dashed border-line py-12 text-center text-sm text-muted">
                {banners.length === 0
                  ? "No banners — add slides for the storefront home carousel."
                  : "No banners match this filter."}
              </p>
            )}
            {filteredBanners.map((b) => (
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
                    {linkedPromoLabel(b) ? ` · ${linkedPromoLabel(b)}` : ""}
                  </p>
                </div>
                <SoftBadge tone={b.active ? "olive" : "neutral"}>
                  {b.active ? "Live" : "Off"}
                </SoftBadge>
                {b.active && linkedPromoLive(b) === false ? (
                  <SoftBadge tone="terracotta">Promo off</SoftBadge>
                ) : null}
                <div className="row-actions">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => openBannerEdit(b)}
                  >
                    Edit
                  </Button>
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
