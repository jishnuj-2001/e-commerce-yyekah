"use client";

import {
  Button,
  FieldLabel,
  PageHeader,
  Panel,
  SegmentedControl,
  SoftBadge,
  TableSkeleton,
} from "@/components/ui-kit";
import { useToast } from "@/components/toast";
import { useConfirm } from "@/components/confirm-dialog";
import { Thumb } from "@/components/thumb";
import { ImageCropModal } from "@/components/image-crop-modal";
import { RequireRole } from "@/components/require-role";
import {
  ListPagination,
  ListSearch,
  ListSelect,
} from "@/components/list-controls";
import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  consoleApi,
  type ApiBadgeDef,
  type ApiModelProfile,
  type ApiMetaobjectDefinition,
  type ApiProduct,
  type AttributeDef,
  type CatalogOption,
  type MeasurementFieldDef,
  type SizeChartPreset,
} from "@/lib/api";
import {
  DEFAULT_SIZE_LABELS,
  isFreeOrOneSize,
} from "@/lib/catalog-taxonomy";
import { formatINR } from "@/lib/mock-data";

type VariantRow = {
  id?: string;
  size: string;
  sku: string;
  onHand: string;
};

type AttrRow = { key: string; label: string; values: string[] };

type MeasureState = {
  unit: "cm" | "in";
  kind: "garment";
  fitNote: string;
  presetName?: string;
  bySize: Record<string, Record<string, string>>;
};

type FormState = {
  name: string;
  slug: string;
  description: string;
  categories: string[];
  collections: string[];
  occasions: string[];
  fabrics: string[];
  colors: string[];
  care: string;
  priceInr: string;
  compareAtInr: string;
  hsnCode: string;
  gstPercent: string;
  isOriginal: boolean;
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  variants: VariantRow[];
  measurements: MeasureState;
  imageUrls: string[];
  pasteUrl: string;
  attributes: AttrRow[];
  badgeIds: string[];
  modelLinks: { modelId: string; wearingSize: string }[];
  metaobjectIds: string[];
};

function parseMeasurements(raw: unknown): MeasureState {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { unit: "cm", kind: "garment", fitNote: "", bySize: {} };
  }
  const obj = raw as Record<string, unknown>;
  if (
    typeof obj.unit === "string" &&
    obj.bySize &&
    typeof obj.bySize === "object" &&
    !Array.isArray(obj.bySize)
  ) {
    return {
      unit: obj.unit === "in" ? "in" : "cm",
      kind: "garment",
      fitNote: typeof obj.fitNote === "string" ? obj.fitNote : "",
      presetName:
        typeof obj.presetName === "string" ? obj.presetName : undefined,
      bySize: obj.bySize as Record<string, Record<string, string>>,
    };
  }
  return {
    unit: "cm",
    kind: "garment",
    fitNote: "",
    bySize: obj as Record<string, Record<string, string>>,
  };
}

function parseBadges(_p: ApiProduct): string[] {
  return [];
}

function uniqFormLabels(values: string[]): string[] {
  const out: string[] = [];
  for (const raw of values) {
    const v = raw.trim();
    if (!v) continue;
    if (!out.some((x) => x.toLowerCase() === v.toLowerCase())) out.push(v);
  }
  return out;
}

function taxonomyFromProduct(
  scalar: string | null | undefined,
  arr?: string[] | null,
): string[] {
  return uniqFormLabels([...(arr || []), ...(scalar ? [scalar] : [])]);
}

/** Ensure every graded size has a bySize row (empty cells OK). */
function syncMeasureRows(
  bySize: Record<string, Record<string, string>>,
  sizes: string[],
): Record<string, Record<string, string>> {
  const next: Record<string, Record<string, string>> = {};
  for (const size of sizes) {
    next[size] = { ...(bySize[size] || {}) };
  }
  return next;
}

const emptyForm = (): FormState => ({
  name: "",
  slug: "",
  description: "",
  categories: [],
  collections: [],
  occasions: [],
  fabrics: [],
  colors: [],
  care: "",
  priceInr: "4999",
  compareAtInr: "",
  hsnCode: "",
  gstPercent: "5",
  isOriginal: false,
  status: "DRAFT",
  variants: [{ size: "Free Size", sku: "", onHand: "0" }],
  measurements: { unit: "cm", kind: "garment", fitNote: "", bySize: {} },
  imageUrls: [],
  pasteUrl: "",
  attributes: [],
  badgeIds: [],
  modelLinks: [],
  metaobjectIds: [],
});

function slugify(name: string) {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function fromProduct(p: ApiProduct): FormState {
  const variants = p.variants.length
    ? p.variants.map((v) => ({
        id: v.id,
        size: v.size,
        sku: v.sku,
        onHand: String(v.onHand),
      }))
    : [{ size: "M", sku: "", onHand: "0" }];
  const measurements = parseMeasurements(p.measurementsJson);
  const free =
    variants.length === 1 && isFreeOrOneSize(variants[0]?.size || "");
  return {
    name: p.name,
    slug: p.slug,
    description: p.description,
    categories: taxonomyFromProduct(p.category, p.categories),
    collections: taxonomyFromProduct(p.collection, p.collections),
    occasions: taxonomyFromProduct(p.occasion, p.occasions),
    fabrics: taxonomyFromProduct(p.fabric, null),
    colors: taxonomyFromProduct(p.color, p.colors),
    care: p.care || "",
    priceInr: String(Math.round(p.pricePaise / 100)),
    compareAtInr: p.compareAtPaise
      ? String(Math.round(p.compareAtPaise / 100))
      : "",
    hsnCode: p.hsnCode || "",
    gstPercent: String(((p.gstRateBps ?? 500) / 100).toFixed(0)),
    isOriginal: p.isOriginal,
    status: p.status,
    variants,
    measurements: {
      ...measurements,
      bySize: free
        ? {}
        : syncMeasureRows(
            measurements.bySize,
            variants.map((v) => v.size),
          ),
    },
    imageUrls: p.images.map((i) => i.url),
    pasteUrl: "",
    attributes: (p.attributes || [])
      .filter((a) => !["color", "fabric", "occasion"].includes(a.key))
      .map((a) => ({
        key: a.key,
        label: a.label,
        values: a.values || [],
      })),
    badgeIds: (p.badgeLinks || [])
      .map((l) => l.badgeId || l.badge?.id)
      .filter((id): id is string => Boolean(id)),
    modelLinks: (p.modelLinks || [])
      .slice()
      .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
      .map((l) => ({
        modelId: l.modelId || l.model?.id || "",
        wearingSize: l.wearingSize || "",
      }))
      .filter((l) => l.modelId),
    metaobjectIds: (p.metaobjectLinks || [])
      .slice()
      .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
      .map((l) => l.metaobjectId || l.metaobject?.id || "")
      .filter(Boolean),
  };
}

export default function CatalogPage() {
  const toast = useToast();
  const confirm = useConfirm();
  const [products, setProducts] = useState<ApiProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [metaBusy, setMetaBusy] = useState<string | null>(null);
  const [cropOpen, setCropOpen] = useState(false);
  const [form, setForm] = useState<FormState>(emptyForm);
  const formSnapshotRef = useRef<FormState>(emptyForm());
  const [options, setOptions] = useState<CatalogOption[]>([]);
  const [attrDefs, setAttrDefs] = useState<AttributeDef[]>([]);
  const [metaDefs, setMetaDefs] = useState<ApiMetaobjectDefinition[]>([]);
  const [measureFields, setMeasureFields] = useState<MeasurementFieldDef[]>(
    [],
  );
  const [sizeCharts, setSizeCharts] = useState<SizeChartPreset[]>([]);
  const [modelProfiles, setModelProfiles] = useState<ApiModelProfile[]>([]);
  const [badgeDefs, setBadgeDefs] = useState<ApiBadgeDef[]>([]);
  const [taxonomyDraft, setTaxonomyDraft] = useState<
    Partial<Record<"category" | "collection" | "occasion" | "fabric", string>>
  >({});
  const [presetId, setPresetId] = useState("");
  const [q, setQ] = useState("");
  const [qDebounced, setQDebounced] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [lineFilter, setLineFilter] = useState<"ALL" | "ORIGINALS" | "SELECTS">(
    "ALL",
  );
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [collectionFilter, setCollectionFilter] = useState("ALL");
  const [sort, setSort] = useState("updated");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [newColorHex, setNewColorHex] = useState("#B05A3C");
  const [newColorLabel, setNewColorLabel] = useState("");
  const [newAttrKey, setNewAttrKey] = useState("");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const pageSize = 20;

  const sizeKeys = useMemo(
    () => form.variants.map((v) => v.size),
    [form.variants],
  );

  const sizeOptions = useMemo(() => {
    const fromDb = options
      .filter((o) => o.type === "SIZE" && o.active)
      .map((o) => o.label);
    const base = fromDb.length ? fromDb : [...DEFAULT_SIZE_LABELS];
    // Keep any custom sizes already on the product
    const extras = form.variants
      .map((v) => v.size)
      .filter((s) => s && !base.includes(s));
    return [...base, ...extras];
  }, [options, form.variants]);

  const isFreeSizeProduct =
    form.variants.length === 1 && isFreeOrOneSize(form.variants[0]?.size || "");

  useEffect(() => {
    if (!showForm) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      const dirty =
        JSON.stringify(form) !== JSON.stringify(formSnapshotRef.current);
      if (!dirty) return;
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [showForm, form]);

  const byType = useCallback(
    (type: CatalogOption["type"]) =>
      options.filter((o) => o.type === type).map((o) => o.label),
    [options],
  );

  const colors = useMemo(
    () => options.filter((o) => o.type === "COLOR"),
    [options],
  );

  async function refreshMeta() {
    const [opts, defs, fields, charts, models, badges, meta] =
      await Promise.all([
        consoleApi.listCatalogOptions(),
        consoleApi.listAttributeDefs(),
        consoleApi.listMeasurementFields(),
        consoleApi.listSizeCharts(),
        consoleApi.listModels(),
        consoleApi.listBadges(),
        consoleApi.listMetaobjectDefinitions(true),
      ]);
    setOptions(opts);
    setAttrDefs(defs);
    setMetaDefs(meta);
    setMeasureFields(fields);
    setSizeCharts(
      charts.map((c) => ({
        ...c,
        valuesJson:
          c.valuesJson && typeof c.valuesJson === "object"
            ? (c.valuesJson as SizeChartPreset["valuesJson"])
            : {},
      })),
    );
    setModelProfiles(models);
    setBadgeDefs(badges.filter((b) => b.active !== false));
  }

  async function load(silent = false) {
    if (!silent) setLoading(true);
    try {
      const res = await consoleApi.listProducts({
        q: qDebounced || undefined,
        status: statusFilter === "ALL" ? undefined : statusFilter,
        category: categoryFilter === "ALL" ? undefined : categoryFilter,
        collection:
          collectionFilter === "ALL" ? undefined : collectionFilter,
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
      setLoading(false);
    }
  }

  useEffect(() => {
    void refreshMeta().catch((e) => toast.error((e as Error).message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const t = setTimeout(() => setQDebounced(q), 250);
    return () => clearTimeout(t);
  }, [q]);

  useEffect(() => {
    setPage(1);
    setSelectedIds(new Set());
  }, [qDebounced, statusFilter, categoryFilter, collectionFilter, lineFilter, sort]);

  useEffect(() => {
    setSelectedIds(new Set());
  }, [page]);

  useEffect(() => {
    void load(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    qDebounced,
    statusFilter,
    categoryFilter,
    collectionFilter,
    lineFilter,
    sort,
    page,
  ]);

  function flash(msg: string) {
    toast.success(msg);
  }

  function openCreate(line: "originals" | "selects" = "selects") {
    setEditingId(null);
    const blank = emptyForm();
    const firstCat = byType("CATEGORY")[0];
    if (firstCat) blank.categories = [firstCat];
    blank.isOriginal = line === "originals";
    formSnapshotRef.current = structuredClone(blank);
    setForm(blank);
    setShowForm(true);
  }

  function openEdit(p: ApiProduct) {
    setEditingId(p.id);
    const next = fromProduct(p);
    formSnapshotRef.current = structuredClone(next);
    setForm(next);
    setShowForm(true);
  }

  async function addOption(
    type: CatalogOption["type"],
    label: string,
    hex?: string,
  ) {
    const trimmed = label.trim();
    if (!trimmed) return null;
    const created = await consoleApi.createCatalogOption({
      type,
      label: trimmed,
      hex,
    });
    await refreshMeta();
    return created;
  }

  async function withMetaBusy<T>(key: string, fn: () => Promise<T>): Promise<T> {
    setMetaBusy(key);
    try {
      return await fn();
    } catch (e) {
      toast.error((e as Error).message);
      throw e;
    } finally {
      setMetaBusy(null);
    }
  }

  async function uploadBlob(blob: Blob) {
    const presign = await consoleApi.presignMedia({
      contentType: "image/jpeg",
      folder: "products",
      filename: `crop-${Date.now()}.jpg`,
    });
    if (presign.mock || !presign.uploadUrl) {
      throw new Error(
        presign.message ||
          "S3 not configured — set MEDIA_BUCKET to upload product images.",
      );
    }
    const put = await fetch(presign.uploadUrl, {
      method: "PUT",
      headers: { "Content-Type": "image/jpeg" },
      body: blob,
    });
    if (!put.ok) throw new Error(`Upload failed (${put.status})`);
    return presign.publicUrl;
  }

  async function saveProduct() {
    setBusyKey("save");
    try {
      const pricePaise = Math.round(Number(form.priceInr) * 100);
      if (!form.name.trim()) throw new Error("Name is required");
      if (!form.categories.length) throw new Error("Category is required");
      if (!Number.isFinite(pricePaise)) throw new Error("Price is required");
      if (!form.variants.length) throw new Error("Add at least one size");
      if (form.status === "PUBLISHED" && form.imageUrls.length === 0) {
        throw new Error("Add at least one image to publish");
      }
      const slug = form.slug.trim() || slugify(form.name);
      const compareAtPaise = form.compareAtInr.trim()
        ? Math.round(Number(form.compareAtInr) * 100)
        : undefined;

      const payload = {
        name: form.name.trim(),
        slug,
        description: form.description,
        categories: form.categories,
        collections: form.collections,
        occasions: form.occasions,
        colors: form.colors,
        category: form.categories[0],
        collection: form.collections[0] || null,
        occasion: form.occasions[0] || null,
        fabric: form.fabrics[0] || null,
        color: form.colors[0] || null,
        badges: [] as string[],
        care: form.care || null,
        isOriginal: form.isOriginal,
        status: form.status,
        pricePaise,
        compareAtPaise: compareAtPaise ?? null,
        hsnCode: form.hsnCode.trim() || null,
        gstRateBps: Math.round(Number(form.gstPercent || "5") * 100),
        measurementsJson: {
          unit: "cm",
          kind: "garment",
          fitNote: form.measurements.fitNote.trim() || undefined,
          presetName: form.measurements.presetName?.trim() || undefined,
          bySize: isFreeSizeProduct
            ? {}
            : syncMeasureRows(
                form.measurements.bySize,
                form.variants.map((v) => v.size),
              ),
        },
        attributes: form.attributes
          .filter(
            (a) =>
              a.key &&
              a.values.length &&
              !["color", "fabric", "occasion"].includes(a.key),
          )
          .map((a) => ({ key: a.key, values: a.values })),
        badgeIds: form.badgeIds,
        modelLinks: form.modelLinks.map((l, i) => ({
          modelId: l.modelId,
          wearingSize: l.wearingSize.trim() || null,
          sortOrder: i,
        })),
        metaobjectIds: form.metaobjectIds,
      };

      let productId = editingId;
      if (!editingId) {
        const created = await consoleApi.createProduct({
          ...payload,
          images: form.imageUrls.map((url, i) => ({ url, sortOrder: i })),
          variants: form.variants.map((v) => ({
            size: v.size,
            sku: v.sku.trim() || undefined,
            onHand: editingId ? Number(v.onHand) || 0 : 0,
          })),
        });
        productId = created.id;
      } else {
        await consoleApi.updateProduct(editingId, payload);
        for (const v of form.variants) {
          await consoleApi.upsertVariant(editingId, {
            id: v.id,
            sku: v.sku.trim() || undefined,
            size: v.size,
            onHand: editingId ? Number(v.onHand) || 0 : 0,
          });
        }
        if (form.imageUrls.length) {
          await consoleApi.setImages(
            editingId,
            form.imageUrls.map((url, i) => ({ url, sortOrder: i })),
          );
        }
      }

      setShowForm(false);
      setEditingId(null);
      setForm(emptyForm());
      await load(true);
      flash(editingId ? "Product updated" : "Product saved");
      void productId;
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusyKey(null);
    }
  }

  async function togglePublish(p: ApiProduct) {
    setBusyKey(`publish-${p.id}`);
    try {
      await consoleApi.updateProduct(p.id, {
        status: p.status === "PUBLISHED" ? "DRAFT" : "PUBLISHED",
      });
      await load(true);
      toast.success(
        p.status === "PUBLISHED" ? "Unpublished" : "Published",
      );
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusyKey(null);
    }
  }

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
      await load(true);
      toast.success(`${ids.length} product(s) marked ${status.toLowerCase()}`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusyKey(null);
    }
  }

  async function archiveProduct(p: ApiProduct) {
    setBusyKey(`archive-${p.id}`);
    try {
      await consoleApi.bulkSetProductStatus({ ids: [p.id], status: "ARCHIVED" });
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(p.id);
        return next;
      });
      await load(true);
      toast.success(`“${p.name}” archived`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusyKey(null);
    }
  }

  async function deleteProductRow(p: ApiProduct) {
    const ok = await confirm({
      title: `Archive “${p.name}”?`,
      description: "It will be removed from the live catalog.",
      confirmLabel: "Archive",
      tone: "danger",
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
      await load(true);
      toast.success(`“${p.name}” archived`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusyKey(null);
    }
  }

  async function addTaxonomyInline(
    field: "categories" | "collections" | "occasions" | "fabrics",
    type: CatalogOption["type"],
  ) {
    const draftKey =
      field === "categories"
        ? "category"
        : field === "collections"
          ? "collection"
          : field === "occasions"
            ? "occasion"
            : "fabric";
    const label = taxonomyDraft[draftKey]?.trim();
    if (!label) return;
    await withMetaBusy(`tax-${field}`, async () => {
      const created = await addOption(type, label);
      if (created) {
        setForm((f) => ({
          ...f,
          [field]: uniqFormLabels([...f[field], created.label]),
        }));
        setTaxonomyDraft((d) => ({ ...d, [draftKey]: "" }));
        flash(`${type} added`);
      }
    });
  }

  async function addColorInline() {
    const label = newColorLabel.trim();
    if (!label) return;
    await withMetaBusy("tax-color", async () => {
      const created = await consoleApi.createCatalogOption({
        type: "COLOR",
        label,
        hex: newColorHex || undefined,
      });
      await refreshMeta();
      setForm((f) => ({
        ...f,
        colors: uniqFormLabels([...f.colors, created.label]),
      }));
      setNewColorLabel("");
      flash("Color added");
    });
  }

  async function applySizePreset(id: string) {
    const chart = sizeCharts.find((c) => c.id === id);
    if (!chart) return;
    const ok = await confirm({
      title: `Apply “${chart.name}”?`,
      description:
        "Existing measurement cells for matching sizes on this product will be overwritten.",
      confirmLabel: "Apply preset",
    });
    if (ok !== true) return;
    setPresetId(id);
    setForm((f) => {
      const sizes = f.variants.map((v) => v.size);
      const bySize = syncMeasureRows(f.measurements.bySize, sizes);
      for (const size of sizes) {
        const row = chart.valuesJson[size] || {};
        bySize[size] = { ...bySize[size], ...row };
      }
      return {
        ...f,
        measurements: {
          unit: chart.unit === "in" ? "in" : "cm",
          kind: "garment",
          fitNote: f.measurements.fitNote,
          presetName: chart.name,
          bySize,
        },
      };
    });
    flash(`Applied ${chart.name}`);
  }

  async function requestCloseForm() {
    if (!showForm) return;
    const dirty =
      JSON.stringify(form) !== JSON.stringify(formSnapshotRef.current);
    if (!dirty) {
      setShowForm(false);
      setEditingId(null);
      return;
    }
    const result = await confirm({
      title: "Leave product editor?",
      description:
        "Your progress will be lost. Save as draft to keep it.",
      confirmLabel: "Save draft",
      altLabel: "Discard",
      cancelLabel: "Keep editing",
    });
    if (result === true) {
      await saveProductDraft();
      return;
    }
    if (result === "alt") {
      setShowForm(false);
      setEditingId(null);
      setForm(emptyForm());
    }
  }

  async function saveProductDraft() {
    const pricePaise = Math.round(Number(form.priceInr) * 100);
    if (!form.name.trim()) throw new Error("Name is required to save a draft");
    if (!form.categories.length) {
      throw new Error("Add at least one category to save a draft");
    }
    setBusyKey("save");
    try {
      const slug = form.slug.trim() || slugify(form.name);
      const payload = {
        name: form.name.trim(),
        slug,
        description: form.description,
        categories: form.categories,
        collections: form.collections,
        occasions: form.occasions,
        colors: form.colors,
        category: form.categories[0],
        collection: form.collections[0] || null,
        occasion: form.occasions[0] || null,
        fabric: form.fabrics[0] || null,
        color: form.colors[0] || null,
        badges: [] as string[],
        care: form.care || null,
        isOriginal: form.isOriginal,
        status: "DRAFT" as const,
        pricePaise: Number.isFinite(pricePaise) ? pricePaise : 0,
        compareAtPaise: form.compareAtInr.trim()
          ? Math.round(Number(form.compareAtInr) * 100)
          : null,
        hsnCode: form.hsnCode.trim() || null,
        gstRateBps: Math.round(Number(form.gstPercent || "5") * 100),
        measurementsJson: {
          unit: "cm",
          kind: "garment",
          fitNote: form.measurements.fitNote.trim() || undefined,
          presetName: form.measurements.presetName?.trim() || undefined,
          bySize: isFreeSizeProduct
            ? {}
            : syncMeasureRows(
                form.measurements.bySize,
                form.variants.map((v) => v.size),
              ),
        },
        attributes: form.attributes
          .filter(
            (a) =>
              a.key &&
              a.values.length &&
              !["color", "fabric", "occasion"].includes(a.key),
          )
          .map((a) => ({ key: a.key, values: a.values })),
        badgeIds: form.badgeIds,
        modelLinks: form.modelLinks.map((l, i) => ({
          modelId: l.modelId,
          wearingSize: l.wearingSize.trim() || null,
          sortOrder: i,
        })),
        metaobjectIds: form.metaobjectIds,
        images: form.imageUrls.map((url, i) => ({ url, sortOrder: i })),
        variants: (form.variants.length
          ? form.variants
          : [{ size: "Free Size", sku: "", onHand: "0" }]
        ).map((v) => ({
          size: v.size,
          sku: v.sku.trim() || undefined,
        })),
      };
      if (!editingId) {
        await consoleApi.createProduct(payload);
      } else {
        await consoleApi.updateProduct(editingId, payload);
      }
      toast.success("Draft saved");
      setShowForm(false);
      setEditingId(null);
      setForm(emptyForm());
      await load(true);
    } catch (e) {
      toast.error((e as Error).message);
      throw e;
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <RequireRole roles={["OWNER", "ADMIN"]}>
      <PageHeader
        eyebrow="Catalog"
        title="Products"
        description="Originals (our designs) and Selects (pieces we pick). Taxonomy and attributes in Master data."
        actions={
          <div className="flex flex-wrap gap-2">
            <Link href="/master-data">
              <Button variant="secondary">Master data</Button>
            </Link>
            <Button
              variant="secondary"
              onClick={() => openCreate("originals")}
              disabled={busyKey === "save"}
            >
              New Original
            </Button>
            <Button
              onClick={() => openCreate("selects")}
              disabled={busyKey === "save"}
            >
              New Select
            </Button>
          </div>
        }
      />

      {showForm && (
        <div className="mb-6 space-y-5 rounded-2xl bg-[var(--surface-solid)] p-5 shadow-[var(--glass-shadow)]">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-xl font-semibold">
              {editingId
                ? "Edit product"
                : form.isOriginal
                  ? "New Original"
                  : "New Select"}
            </h2>
            <button
              type="button"
              className="text-xs text-muted hover:text-ink"
              onClick={() => void requestCloseForm()}
            >
              Close
            </button>
          </div>

          <Section
            title="Basics"
            hint="Sellable identity, pricing, and publish state."
          >
            <div className="grid gap-3 md:grid-cols-2">
              <Field
                label="Name"
                required
                hint="Shown on shop cards and product page."
              >
                <input
                  className="field"
                  value={form.name}
                  onChange={(e) => {
                    const name = e.target.value;
                    setForm((f) => ({
                      ...f,
                      name,
                      slug: f.slug || slugify(name),
                    }));
                  }}
                />
              </Field>
              <Field label="Slug" hint="URL path segment for the storefront.">
                <input
                  className="field font-mono text-xs"
                  value={form.slug}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, slug: e.target.value }))
                  }
                />
              </Field>
              <Field
                label="Price (₹)"
                required
                hint="Customer-facing price in INR."
              >
                <input
                  className="field"
                  inputMode="decimal"
                  value={form.priceInr}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, priceInr: e.target.value }))
                  }
                />
              </Field>
              <Field
                label="Compare-at (₹)"
                hint="Optional strikethrough price."
              >
                <input
                  className="field"
                  inputMode="decimal"
                  value={form.compareAtInr}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, compareAtInr: e.target.value }))
                  }
                />
              </Field>
              <Field label="Status" hint="Draft stays hidden from the shop.">
                <ListSelect
                  className="w-full"
                  value={form.status}
                  onChange={(v) =>
                    setForm((f) => ({
                      ...f,
                      status: v as FormState["status"],
                    }))
                  }
                  options={[
                    { value: "DRAFT", label: "Draft" },
                    { value: "PUBLISHED", label: "Published" },
                    { value: "ARCHIVED", label: "Archived" },
                  ]}
                />
              </Field>
              <Field label="Line" hint="Originals = our designs; Selects = curated.">
                <SegmentedControl
                  value={form.isOriginal ? "originals" : "selects"}
                  onChange={(v) =>
                    setForm((f) => ({
                      ...f,
                      isOriginal: v === "originals",
                    }))
                  }
                  options={[
                    { value: "originals", label: "Originals" },
                    { value: "selects", label: "Selects" },
                  ]}
                />
              </Field>
              <Field label="HSN" hint="Optional GST HSN code.">
                <input
                  className="field"
                  value={form.hsnCode}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, hsnCode: e.target.value }))
                  }
                />
              </Field>
              <Field label="GST %" hint="Default 5 for apparel.">
                <input
                  className="field"
                  inputMode="decimal"
                  value={form.gstPercent}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, gstPercent: e.target.value }))
                  }
                />
              </Field>
            </div>
            <Field
              className="mt-3"
              label="Description"
              hint="Storefront product copy."
            >
              <textarea
                className="field min-h-[88px]"
                value={form.description}
                onChange={(e) =>
                  setForm((f) => ({ ...f, description: e.target.value }))
                }
              />
            </Field>
            <div className="mt-3">
              <FieldLabel info="New arrival, Bestseller, and Sale are automatic from publish date, sales, and promotions. Line is Originals vs Selects above.">
                Product ribbons
              </FieldLabel>
              <p className="mt-1.5 text-[11px] text-muted">
                No manual promo chips — ribbons update from shop data and
                promotions (all / category / collection / occasion).
              </p>
            </div>
          </Section>

          <Section
            title="Craft badges & models"
            hint="Storefront PDP shows craft badges and model profiles (no gender labels)."
          >
            <Field
              label="Craft badges"
              hint="From Badges master data (handloom, natural dye, …)."
            >
              <ScalableOptionPicker
                options={badgeDefs.map((b) => ({
                  id: b.id,
                  value: b.id,
                  label: b.label,
                }))}
                selected={form.badgeIds}
                onChange={(ids) => setForm((f) => ({ ...f, badgeIds: ids }))}
              />
            </Field>
            <div className="mt-4">
              <Field
                label="Models"
                hint="Select models, then set optional wearing size for each."
              >
                <ScalableOptionPicker
                  options={modelProfiles.map((m) => ({
                    id: m.id,
                    value: m.id,
                    label: m.name,
                  }))}
                  selected={form.modelLinks.map((l) => l.modelId)}
                  onChange={(ids) =>
                    setForm((f) => {
                      const prev = new Map(
                        f.modelLinks.map((l) => [l.modelId, l.wearingSize]),
                      );
                      return {
                        ...f,
                        modelLinks: ids.map((modelId) => ({
                          modelId,
                          wearingSize: prev.get(modelId) || "",
                        })),
                      };
                    })
                  }
                />
              </Field>
              {form.modelLinks.length > 0 ? (
                <div className="mt-2 space-y-2">
                  {form.modelLinks.map((link) => {
                    const model = modelProfiles.find(
                      (m) => m.id === link.modelId,
                    );
                    return (
                      <div
                        key={link.modelId}
                        className="flex flex-wrap items-center gap-2"
                      >
                        <span className="min-w-[7rem] text-xs font-medium text-ink">
                          {model?.name || link.modelId}
                        </span>
                        <input
                          className="field !h-8 max-w-[12rem] flex-1 text-xs"
                          placeholder="Wearing size (optional)"
                          value={link.wearingSize}
                          onChange={(e) => {
                            const val = e.target.value;
                            setForm((f) => ({
                              ...f,
                              modelLinks: f.modelLinks.map((l) =>
                                l.modelId === link.modelId
                                  ? { ...l, wearingSize: val }
                                  : l,
                              ),
                            }));
                          }}
                        />
                      </div>
                    );
                  })}
                </div>
              ) : null}
            </div>
          </Section>

          <Section title="Taxonomy" hint="At least one category is required to publish.">
            <div className="grid gap-4 md:grid-cols-2">
              {(
                [
                  ["categories", "CATEGORY", "Categories", "category", true],
                  [
                    "collections",
                    "COLLECTION",
                    "Collections",
                    "collection",
                    false,
                  ],
                  ["occasions", "OCCASION", "Occasions", "occasion", false],
                  ["fabrics", "FABRIC", "Fabrics", "fabric", false],
                ] as const
              ).map(([field, type, label, draftKey, required]) => (
                <div key={field}>
                  <Field label={label} required={required}>
                    <ScalableOptionPicker
                      options={byType(type).map((o) => ({
                        id: o,
                        value: o,
                        label: o,
                      }))}
                      selected={form[field]}
                      onChange={(values) =>
                        setForm((f) => ({ ...f, [field]: values }))
                      }
                    />
                  </Field>
                  <div className="mt-1.5 flex gap-1.5">
                    <input
                      className="field !h-8 flex-1 text-xs"
                      placeholder={`Add ${label.slice(0, -1).toLowerCase()}…`}
                      value={taxonomyDraft[draftKey] || ""}
                      onChange={(e) =>
                        setTaxonomyDraft((d) => ({
                          ...d,
                          [draftKey]: e.target.value,
                        }))
                      }
                    />
                    <Button
                      size="sm"
                      variant="secondary"
                      loading={metaBusy === `tax-${field}`}
                      onClick={() => void addTaxonomyInline(field, type)}
                    >
                      Add
                    </Button>
                  </div>
                </div>
              ))}
              <div>
                <Field label="Colors" hint="Multi-select from master COLOR options.">
                  <ScalableOptionPicker
                    swatch
                    options={colors.map((c) => ({
                      id: c.id,
                      value: c.label,
                      label: c.label,
                      hex: c.hex,
                    }))}
                    selected={form.colors}
                    onChange={(vals) =>
                      setForm((f) => ({ ...f, colors: vals }))
                    }
                  />
                </Field>
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  <input
                    className="field !h-8 min-w-[8rem] flex-1 text-xs"
                    placeholder="New color name…"
                    value={newColorLabel}
                    onChange={(e) => setNewColorLabel(e.target.value)}
                  />
                  <input
                    type="color"
                    className="h-8 w-10 cursor-pointer rounded-lg border-0 bg-transparent"
                    value={newColorHex}
                    onChange={(e) => setNewColorHex(e.target.value)}
                    aria-label="Color hex"
                  />
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={metaBusy === "tax-color"}
                    onClick={() => void addColorInline()}
                  >
                    Add color
                  </Button>
                </div>
              </div>
            </div>
          </Section>

          <Section
            title="Metaobjects"
            hint="Shopify-style entries (audience, fit, fabric family). Replaces flat attributes for product create. Manage types under Metaobjects."
          >
            <div className="space-y-5">
              {metaDefs.filter((d) => d.active).length === 0 ? (
                <p className="text-sm text-neutral-500">
                  No metaobject types yet.{" "}
                  <Link href="/metaobjects" className="underline">
                    Create definitions
                  </Link>
                  .
                </p>
              ) : (
                metaDefs
                  .filter((d) => d.active)
                  .map((def) => {
                    const entries = def.entries || [];
                    return (
                      <div key={def.id}>
                        <FieldLabel>
                          {def.label}
                          {def.facetKey ? (
                            <span className="ml-2 font-normal text-neutral-400">
                              → facet {def.facetKey}
                            </span>
                          ) : null}
                        </FieldLabel>
                        <div className="mt-2 flex flex-wrap gap-2">
                          {entries
                            .filter((e) => e.active !== false)
                            .map((e) => {
                              const on = form.metaobjectIds.includes(e.id);
                              return (
                                <button
                                  key={e.id}
                                  type="button"
                                  onClick={() =>
                                    setForm((f) => ({
                                      ...f,
                                      metaobjectIds: on
                                        ? f.metaobjectIds.filter(
                                            (id) => id !== e.id,
                                          )
                                        : [...f.metaobjectIds, e.id],
                                    }))
                                  }
                                  className={`rounded-full border px-3 py-1.5 text-xs transition ${
                                    on
                                      ? "border-neutral-900 bg-neutral-900 text-white"
                                      : "border-neutral-200 text-neutral-700 hover:border-neutral-400"
                                  }`}
                                >
                                  {e.title}
                                </button>
                              );
                            })}
                        </div>
                      </div>
                    );
                  })
              )}
              <p className="text-xs text-neutral-500">
                Legacy attribute editor removed from create — use{" "}
                <Link href="/metaobjects" className="underline">
                  Metaobjects
                </Link>{" "}
                + models/badges below.
              </p>
            </div>
          </Section>

          <Section
            title="Attributes (legacy)"
            hint="Hidden from primary create. Kept for old products until migrated."
          >
            <details className="text-sm">
              <summary className="cursor-pointer text-neutral-500">
                Show legacy attributes ({form.attributes.length})
              </summary>
              <div className="mt-3">
            <AttributeEditor
              attrDefs={attrDefs.filter(
                (d) =>
                  d.active &&
                  !["color", "fabric", "occasion"].includes(d.key),
              )}
              formAttributes={form.attributes}
              metaBusy={metaBusy}
              onChange={(attributes) =>
                setForm((f) => ({ ...f, attributes }))
              }
              onCreateGroup={async (group, label, value) => {
                await withMetaBusy("attr-new", async () => {
                  const def = await consoleApi.createAttributeDef({
                    label,
                    group,
                    multi: false,
                    uiType: "SELECT",
                  });
                  if (value.trim()) {
                    await consoleApi.createAttributeOption({
                      definitionId: def.id,
                      label: value.trim(),
                    });
                  }
                  await refreshMeta();
                  if (value.trim()) {
                    setForm((f) => {
                      const rest = f.attributes.filter((a) => a.key !== def.key);
                      return {
                        ...f,
                        attributes: [
                          ...rest,
                          {
                            key: def.key,
                            label: def.label,
                            values: [value.trim()],
                          },
                        ],
                      };
                    });
                  }
                  flash("Attribute added");
                });
              }}
              onCreateValue={async (definitionId, key, label, valueLabel) => {
                await withMetaBusy(`attr-opt-${definitionId}`, async () => {
                  await consoleApi.createAttributeOption({
                    definitionId,
                    label: valueLabel.trim(),
                  });
                  await refreshMeta();
                  setForm((f) => {
                    const rest = f.attributes.filter((a) => a.key !== key);
                    return {
                      ...f,
                      attributes: [
                        ...rest,
                        { key, label, values: [valueLabel.trim()] },
                      ],
                    };
                  });
                  flash("Value added");
                });
              }}
            />
              </div>
            </details>
          </Section>

          <Section
            title="Variants"
            hint="Sizes and SKUs. Stock is managed in Inventory (starts at 0)."
          >
            <div className="space-y-2">
              {form.variants.map((v, idx) => (
                <div
                  key={idx}
                  className="grid gap-2 rounded-md border border-line p-2 md:grid-cols-4"
                >
                  <Field label="Size">
                    <TaxonomySelect
                      value={v.size}
                      options={sizeOptions}
                      onChange={(size) => {
                        setForm((f) => {
                          const variants = [...f.variants];
                          variants[idx] = { ...variants[idx], size };
                          return { ...f, variants };
                        });
                      }}
                    />
                  </Field>
                  <Field label="SKU">
                    <input
                      className="field font-mono text-xs"
                      value={v.sku}
                      onChange={(e) => {
                        const sku = e.target.value;
                        setForm((f) => {
                          const variants = [...f.variants];
                          variants[idx] = { ...variants[idx], sku };
                          return { ...f, variants };
                        });
                      }}
                    />
                  </Field>
                  {editingId ? (
                    <Field
                      label="On hand"
                      hint="Read-only — change stock in Inventory"
                    >
                      <input
                        className="field"
                        value={v.onHand}
                        readOnly
                        disabled
                      />
                    </Field>
                  ) : (
                    <p className="self-end pb-2 text-[11px] text-muted">
                      Stock starts at 0 — adjust in Inventory after create.
                    </p>
                  )}
                  <div className="flex items-end">
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={form.variants.length <= 1}
                      onClick={() =>
                        setForm((f) => ({
                          ...f,
                          variants: f.variants.filter((_, i) => i !== idx),
                        }))
                      }
                    >
                      Remove
                    </Button>
                  </div>
                </div>
              ))}
              <Button
                size="sm"
                variant="secondary"
                onClick={() =>
                  setForm((f) => ({
                    ...f,
                    variants: [
                      ...f.variants,
                      { size: sizeOptions[0] || "M", sku: "", onHand: "0" },
                    ],
                  }))
                }
              >
                Add size
              </Button>
            </div>
          </Section>

          <Section title="Images" hint="Upload & crop 3:4 photos to S3 — no URL paste.">
            <div className="flex flex-wrap gap-2">
              {form.imageUrls.map((url, i) => (
                <div key={url} className="relative">
                  <Thumb src={url} alt="" className="h-24 w-18" />
                  <button
                    type="button"
                    className="absolute right-1 top-1 rounded bg-ink/80 px-1 text-[10px] text-white"
                    onClick={() =>
                      setForm((f) => ({
                        ...f,
                        imageUrls: f.imageUrls.filter((_, j) => j !== i),
                      }))
                    }
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" onClick={() => setCropOpen(true)}>
                Select & crop photos
              </Button>
            </div>
            <p className="mt-1.5 text-[11px] text-muted">
              Multi-select images, crop each 3:4 — files upload to S3 and are referenced by URL automatically.
            </p>
          </Section>

          <Section
            title="Care & size chart"
            hint="Care copy and garment measurements for the PDP."
          >
            <Field
              label="Care"
              hint="Wash and care instructions shown on the product page."
            >
              <textarea
                className="field min-h-[64px]"
                value={form.care}
                onChange={(e) =>
                  setForm((f) => ({ ...f, care: e.target.value }))
                }
              />
            </Field>

            {isFreeSizeProduct ? (
              <p className="mt-3 text-[11px] text-muted">
                Free / one size — no graded size chart. Shoppers won&apos;t pick
                a size.
              </p>
            ) : (
              <div className="mt-4 space-y-3">
                <div>
                  <FieldLabel>
                    Garment measurements
                  </FieldLabel>
                  <p className="mt-1 text-[11px] text-muted">
                    Measured on the garment (laid flat / as worn). Values stored
                    in cm. Edit the grid anytime — a template is optional.
                  </p>
                </div>

                <Field
                  label="Fit note"
                  hint='Short tip e.g. "Relaxed fit · model wears M".'
                >
                  <input
                    className="field"
                    placeholder="Optional"
                    value={form.measurements.fitNote}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        measurements: {
                          ...f.measurements,
                          fitNote: e.target.value,
                        },
                      }))
                    }
                  />
                </Field>

                <div className="flex flex-wrap items-end gap-2">
                  <Field
                    label="Apply template"
                    hint="Fills cells from Master data size charts."
                    className="min-w-[220px] flex-1"
                  >
                    <ListSelect
                      className="w-full"
                      value={presetId}
                      onChange={(id) => {
                        if (id) void applySizePreset(id);
                        else setPresetId("");
                      }}
                      options={[
                        { value: "", label: "Choose template…" },
                        ...sizeCharts.map((c) => ({
                          value: c.id,
                          label: `${c.name} (${c.unit})`,
                        })),
                      ]}
                    />
                  </Field>
                  {presetId ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setPresetId("")}
                    >
                      Clear template pick
                    </Button>
                  ) : null}
                </div>

                {measureFields.length === 0 ? (
                  <p className="text-[11px] text-muted">
                    No measurement fields yet — add them under Master data.
                  </p>
                ) : sizeKeys.length === 0 ? (
                  <p className="text-[11px] text-muted">
                    Add graded sizes above to edit the chart.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="console-table text-xs">
                      <thead>
                        <tr>
                          <th className="sticky left-0 z-[1] bg-[var(--surface-solid)]">
                            Point
                          </th>
                          {sizeKeys.map((size) => (
                            <th key={size}>{size}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {measureFields.map((f) => (
                          <tr key={f.key}>
                            <td className="sticky left-0 z-[1] bg-[var(--surface-solid)] font-medium">
                              {f.label}{" "}
                              <span className="font-normal text-muted">
                                (cm)
                              </span>
                            </td>
                            {sizeKeys.map((size) => {
                              const row =
                                form.measurements.bySize[size] || {};
                              return (
                                <td key={size}>
                                  <input
                                    className="field"
                                    inputMode="decimal"
                                    value={row[f.key] || ""}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      setForm((prev) => ({
                                        ...prev,
                                        measurements: {
                                          ...prev.measurements,
                                          bySize: {
                                            ...prev.measurements.bySize,
                                            [size]: {
                                              ...(prev.measurements.bySize[
                                                size
                                              ] || {}),
                                              [f.key]: val,
                                            },
                                          },
                                        },
                                      }));
                                    }}
                                  />
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </Section>

          <Button loading={busyKey === "save"} onClick={() => void saveProduct()}>
            {editingId ? "Save changes" : "Create product"}
          </Button>
        </div>
      )}

      {cropOpen && (
        <ImageCropModal
          onCancel={() => setCropOpen(false)}
          onComplete={() => flash("Images uploaded")}
          onCropped={async (blob) => {
            setBusyKey("upload");
            try {
              const url = await uploadBlob(blob);
              setForm((f) => ({
                ...f,
                imageUrls: [...f.imageUrls, url],
              }));
            } catch (e) {
              toast.error((e as Error).message);
              throw e;
            } finally {
              setBusyKey(null);
            }
          }}
        />
      )}

      {loading ? (
        <TableSkeleton rows={8} />
      ) : (
        <Panel flush className="overflow-hidden">
          <div className="flex flex-col gap-2 border-b border-line px-3 py-2.5 lg:flex-row lg:items-center lg:justify-between">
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
                options={[
                  { value: "ALL", label: "All" },
                  ...byType("CATEGORY").map((c) => ({
                    value: c,
                    label: c,
                  })),
                ]}
              />
              <ListSelect
                label="Collection"
                value={collectionFilter}
                onChange={setCollectionFilter}
                options={[
                  { value: "ALL", label: "All" },
                  ...byType("COLLECTION").map((c) => ({
                    value: c,
                    label: c,
                  })),
                ]}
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
          {selectedIds.size > 0 && (
            <div className="flex flex-wrap items-center gap-2 border-b border-line bg-cream/50 px-3 py-2">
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
              <Button
                size="sm"
                variant="secondary"
                loading={busyKey === "bulk-ARCHIVED"}
                disabled={!!busyKey && busyKey !== "bulk-ARCHIVED"}
                onClick={() => void bulkStatus("ARCHIVED")}
              >
                Archive
              </Button>
              <Button
                size="sm"
                variant="ghost"
                loading={busyKey === "bulk-DRAFT"}
                disabled={!!busyKey && busyKey !== "bulk-DRAFT"}
                onClick={() => void bulkStatus("DRAFT")}
              >
                Draft
              </Button>
              <button
                type="button"
                className="ml-auto text-xs text-muted hover:text-ink"
                onClick={() => setSelectedIds(new Set())}
              >
                Clear
              </button>
            </div>
          )}
          <div className="overflow-x-auto">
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
                  <th>Taxonomy</th>
                  <th>Price</th>
                  <th>Stock</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {products.map((p) => {
                  const onHand = p.variants.reduce((s, v) => s + v.onHand, 0);
                  const rowBusy =
                    busyKey === `publish-${p.id}` ||
                    busyKey === `archive-${p.id}` ||
                    busyKey === `delete-${p.id}`;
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
                        <p className="font-medium leading-snug">{p.name}</p>
                        <p className="text-[11px] text-muted">{p.slug}</p>
                      </td>
                      <td>
                        <div className="flex flex-wrap gap-1">
                          <SoftBadge
                            tone={p.isOriginal ? "terracotta" : "olive"}
                          >
                            {p.isOriginal ? "Originals" : "Selects"}
                          </SoftBadge>
                          {(p.badges || []).slice(0, 2).map((b) => (
                            <SoftBadge key={b} tone="gold">
                              {b}
                            </SoftBadge>
                          ))}
                        </div>
                      </td>
                      <td className="text-[11px] text-muted">
                        {p.category}
                        {p.collection ? ` · ${p.collection}` : ""}
                        {p.occasion ? ` · ${p.occasion}` : ""}
                      </td>
                      <td className="font-medium">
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
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={rowBusy}
                            onClick={() => openEdit(p)}
                          >
                            Edit
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            loading={busyKey === `publish-${p.id}`}
                            disabled={rowBusy && busyKey !== `publish-${p.id}`}
                            onClick={() => void togglePublish(p)}
                          >
                            {p.status === "PUBLISHED" ? "Unpub" : "Publish"}
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            loading={busyKey === `archive-${p.id}`}
                            disabled={
                              p.status === "ARCHIVED" ||
                              (rowBusy && busyKey !== `archive-${p.id}`)
                            }
                            onClick={() => void archiveProduct(p)}
                          >
                            {p.status === "ARCHIVED" ? "Archived" : "Archive"}
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="text-terracotta"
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
                {products.length === 0 && (
                  <tr>
                    <td colSpan={9} className="!py-10 text-center text-muted">
                      No products match these filters.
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
            pageSize={pageSize}
            onPageChange={setPage}
          />
        </Panel>
      )}
    </RequireRole>
  );
}

function Section({
  title,
  hint,
  required,
  children,
}: {
  title: string;
  hint?: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <section className="border-t border-line pt-4">
      <h3 className="text-sm font-semibold">
        {title}
        {required ? <span className="text-terracotta"> *</span> : null}
      </h3>
      {hint ? <p className="mt-0.5 text-[11px] text-muted">{hint}</p> : null}
      <div className="mt-3">{children}</div>
    </section>
  );
}

function Field({
  label,
  required,
  hint,
  className = "",
  children,
}: {
  label: string;
  required?: boolean;
  hint?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={`block ${className}`}>
      <FieldLabel required={required} info={hint}>
        {label}
      </FieldLabel>
      <div>{children}</div>
    </div>
  );
}

function AttributeEditor({
  attrDefs,
  formAttributes,
  metaBusy,
  onChange,
  onCreateGroup,
  onCreateValue,
}: {
  attrDefs: AttributeDef[];
  formAttributes: AttrRow[];
  metaBusy: string | null;
  onChange: (attributes: AttrRow[]) => void;
  onCreateGroup: (
    group: string,
    label: string,
    value: string,
  ) => Promise<void>;
  onCreateValue: (
    definitionId: string,
    key: string,
    label: string,
    valueLabel: string,
  ) => Promise<void>;
}) {
  const [newGroup, setNewGroup] = useState("Fit");
  const [newLabel, setNewLabel] = useState("");
  const [newValue, setNewValue] = useState("");
  const [draftValue, setDraftValue] = useState<Record<string, string>>({});

  const groups = useMemo(() => {
    const map = new Map<string, AttributeDef[]>();
    for (const d of attrDefs) {
      const g = (d.group || "Other").trim() || "Other";
      const list = map.get(g) || [];
      list.push(d);
      map.set(g, list);
    }
    return [...map.entries()];
  }, [attrDefs]);

  function setSingleInGroup(def: AttributeDef, values: string[]) {
    const group = (def.group || "Other").trim() || "Other";
    const groupKeys = new Set(
      attrDefs
        .filter((d) => ((d.group || "Other").trim() || "Other") === group)
        .map((d) => d.key),
    );
    const rest = formAttributes.filter((a) => !groupKeys.has(a.key));
    const next = [...rest];
    if (values[0]) {
      next.push({ key: def.key, label: def.label, values: [values[0]] });
    }
    onChange(next);
  }

  if (!attrDefs.length) {
    return (
      <div className="space-y-3">
        <p className="text-[11px] text-muted">
          No attributes yet — create a group below.
        </p>
        <div className="flex flex-wrap gap-1.5">
          <input
            className="field !h-8 w-28 text-xs"
            placeholder="Group"
            value={newGroup}
            onChange={(e) => setNewGroup(e.target.value)}
          />
          <input
            className="field !h-8 min-w-[8rem] flex-1 text-xs"
            placeholder="Attribute name (e.g. Collar)"
            value={newLabel}
            onChange={(e) => setNewLabel(e.target.value)}
          />
          <input
            className="field !h-8 min-w-[8rem] flex-1 text-xs"
            placeholder="First value (optional)"
            value={newValue}
            onChange={(e) => setNewValue(e.target.value)}
          />
          <Button
            size="sm"
            variant="secondary"
            loading={metaBusy === "attr-new"}
            disabled={!newGroup.trim() || !newLabel.trim()}
            onClick={() =>
              void onCreateGroup(newGroup.trim(), newLabel.trim(), newValue)
            }
          >
            Add attribute
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {groups.map(([group, defs]) => (
        <div key={group} className="space-y-2">
          <p className="text-[10px] font-medium uppercase tracking-[0.14em] text-muted">
            {group}
          </p>
          {defs.map((d) => {
            const row = formAttributes.find((a) => a.key === d.key);
            const selected = row?.values || [];
            return (
              <div key={d.id} className="space-y-1.5">
                <Field label={d.label} hint="Single select within this group.">
                  <ScalableOptionPicker
                    single
                    options={(d.options || []).map((o) => ({
                      id: o.id,
                      value: o.value,
                      label: o.label,
                      hex: o.hex,
                    }))}
                    selected={selected}
                    onChange={(values) => setSingleInGroup(d, values)}
                  />
                </Field>
                <div className="flex gap-1.5">
                  <input
                    className="field !h-8 flex-1 text-xs"
                    placeholder={`Add value to ${d.label}…`}
                    value={draftValue[d.id] || ""}
                    onChange={(e) =>
                      setDraftValue((m) => ({ ...m, [d.id]: e.target.value }))
                    }
                  />
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={metaBusy === `attr-opt-${d.id}`}
                    disabled={!(draftValue[d.id] || "").trim()}
                    onClick={() => {
                      const v = (draftValue[d.id] || "").trim();
                      if (!v) return;
                      void onCreateValue(d.id, d.key, d.label, v).then(() =>
                        setDraftValue((m) => ({ ...m, [d.id]: "" })),
                      );
                    }}
                  >
                    Add value
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      ))}
      <div className="flex flex-wrap gap-1.5 border-t border-line pt-3">
        <input
          className="field !h-8 w-28 text-xs"
          placeholder="Group"
          value={newGroup}
          onChange={(e) => setNewGroup(e.target.value)}
        />
        <input
          className="field !h-8 min-w-[8rem] flex-1 text-xs"
          placeholder="New attribute (e.g. Collar)"
          value={newLabel}
          onChange={(e) => setNewLabel(e.target.value)}
        />
        <input
          className="field !h-8 min-w-[8rem] flex-1 text-xs"
          placeholder="First value"
          value={newValue}
          onChange={(e) => setNewValue(e.target.value)}
        />
        <Button
          size="sm"
          variant="secondary"
          loading={metaBusy === "attr-new"}
          disabled={!newGroup.trim() || !newLabel.trim()}
          onClick={() =>
            void onCreateGroup(newGroup.trim(), newLabel.trim(), newValue).then(
              () => {
                setNewLabel("");
                setNewValue("");
              },
            )
          }
        >
          Add attribute
        </Button>
      </div>
    </div>
  );
}

function ScalableOptionPicker({
  options,
  selected,
  swatch,
  single,
  onChange,
}: {
  options: { id: string; value: string; label: string; hex?: string | null }[];
  selected: string[];
  swatch?: boolean;
  single?: boolean;
  onChange: (values: string[]) => void;
}) {
  const [query, setQuery] = useState("");
  const searchable = options.length > 12;
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (o) =>
        o.label.toLowerCase().includes(q) ||
        o.value.toLowerCase().includes(q),
    );
  }, [options, query]);

  if (!options.length) {
    return (
      <input
        className="field"
        placeholder="No options yet — add values below"
        value={selected.join(", ")}
        onChange={(e) => {
          const values = e.target.value
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean);
          onChange(values);
        }}
      />
    );
  }

  return (
    <div>
      {searchable && (
        <input
          className="field mb-1.5"
          type="search"
          placeholder="Search options…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      )}
      <div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto overscroll-contain">
        {filtered.map((o) => {
          const on = selected.includes(o.value) || selected.includes(o.label);
          return (
            <button
              key={o.id}
              type="button"
              className={`inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11px] transition ${
                on
                  ? "bg-ink text-cream"
                  : "bg-[rgba(148,163,184,0.14)] text-ink hover:bg-[rgba(148,163,184,0.22)]"
              }`}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (single) {
                  onChange(on ? [] : [o.value]);
                  return;
                }
                onChange(
                  on
                    ? selected.filter((v) => v !== o.value && v !== o.label)
                    : [...selected, o.value],
                );
              }}
            >
              {swatch && o.hex && (
                <span
                  className="inline-block h-3 w-3 rounded-full"
                  style={{ background: o.hex }}
                />
              )}
              {o.label}
            </button>
          );
        })}
        {filtered.length === 0 && (
          <p className="text-[11px] text-muted">No matches</p>
        )}
      </div>
      {selected.length > 0 && (
        <p className="mt-1 text-[10px] text-muted">
          {selected.length} selected
        </p>
      )}
    </div>
  );
}

function TaxonomySelect({
  value,
  options,
  onChange,
  allowEmpty,
}: {
  value: string;
  options: string[];
  onChange: (value: string) => void;
  allowEmpty?: boolean;
}) {
  return (
    <ListSelect
      className="w-full"
      value={value}
      onChange={onChange}
      options={[
        ...(allowEmpty ? [{ value: "", label: "—" }] : []),
        ...options.map((o) => ({ value: o, label: o })),
      ]}
    />
  );
}
