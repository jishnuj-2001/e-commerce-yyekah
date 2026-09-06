"use client";

import {
  Button,
  FieldLabel,
  FormSkeleton,
  Panel,
  PanelHeader,
  SegmentedControl,
  SoftBadge,
} from "@/components/ui-kit";
import { ListSelect } from "@/components/list-controls";
import { useToast } from "@/components/toast";
import { useConfirm } from "@/components/confirm-dialog";
import { Thumb } from "@/components/thumb";
import { ImageCropModal } from "@/components/image-crop-modal";
import { LookProductPicker } from "@/components/look-product-picker";
import { RequireRole } from "@/components/require-role";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  consoleApi,
  type ApiCollection,
  type ApiMetaobjectDefinition,
  type ApiModelProfile,
  type CatalogOption,
  type MeasurementFieldDef,
  type SizeChartPreset,
} from "@/lib/api";
import { ROUTES } from "@/lib/routes";
import { DEFAULT_SIZE_LABELS, isFreeOrOneSize } from "@/lib/catalog-taxonomy";
import SizeChartSpreadsheet from "@/components/product-editor/size-chart-spreadsheet";
import {
  emptyForm,
  fromProduct,
  slugify,
  syncMeasureRows,
  spreadsheetToMeasurements,
  measurementsToSpreadsheet,
  type FormState,
} from "@/components/product-editor/form-state";
import {
  Field,
  ScalableOptionPicker,
  TaxonomySelect,
} from "@/components/product-editor/shared";

const SECTIONS = [
  { id: "basics", label: "Basics" },
  { id: "sizes", label: "Sizes" },
  { id: "size-guide", label: "Size guide" },
  { id: "details", label: "Details" },
  { id: "models", label: "Models" },
  { id: "look", label: "Look" },
] as const;

type SectionId = (typeof SECTIONS)[number]["id"];

export function ProductEditor({
  mode,
  productId,
  initialLine = "selects",
}: {
  mode: "create" | "edit";
  productId?: string;
  initialLine?: "originals" | "selects";
}) {
  const toast = useToast();
  const confirm = useConfirm();
  const router = useRouter();
  const pathname = usePathname();

  const id = useMemo(() => {
    if (productId) return productId;
    if (mode === "edit") {
      return pathname.split("/").filter(Boolean).pop() || "";
    }
    return "";
  }, [productId, mode, pathname]);

  const [loading, setLoading] = useState(mode === "edit");
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [metaBusy, setMetaBusy] = useState<string | null>(null);
  const [cropOpen, setCropOpen] = useState(false);
  const [form, setForm] = useState<FormState>(emptyForm);
  const formSnapshotRef = useRef<FormState>(emptyForm());
  const [hasPendingDraft, setHasPendingDraft] = useState(false);
  const [section, setSection] = useState<SectionId>("basics");

  const [options, setOptions] = useState<CatalogOption[]>([]);
  const [metaDefs, setMetaDefs] = useState<ApiMetaobjectDefinition[]>([]);
  const [editions, setEditions] = useState<ApiCollection[]>([]);
  const [modelProfiles, setModelProfiles] = useState<ApiModelProfile[]>([]);
  const [measureFields, setMeasureFields] = useState<MeasurementFieldDef[]>([]);
  const [sizeCharts, setSizeCharts] = useState<SizeChartPreset[]>([]);
  const [taxonomyDraft, setTaxonomyDraft] = useState<{ category?: string }>(
    {},
  );
  const [presetId, setPresetId] = useState("");
  const [metaDraft, setMetaDraft] = useState<
    Record<string, { title: string; wearingSize?: string }>
  >({});
  const [addModelId, setAddModelId] = useState("");

  const byType = useCallback(
    (type: CatalogOption["type"]) =>
      options.filter((o) => o.type === type).map((o) => o.label),
    [options],
  );

  const sizeOptions = useMemo(() => {
    const fromDb = options
      .filter((o) => o.type === "SIZE" && o.active)
      .map((o) => o.label);
    const base = fromDb.length ? fromDb : [...DEFAULT_SIZE_LABELS];
    const extras = form.variants
      .map((v) => v.size)
      .filter((s) => s && !base.includes(s));
    return [...base, ...extras];
  }, [options, form.variants]);

  const isFreeSizeProduct =
    form.variants.length === 1 && isFreeOrOneSize(form.variants[0]?.size || "");

  const publishBlocked =
    form.imageUrls.length === 0 || form.categories.length === 0;

  const detailMetaDefs = useMemo(
    () => metaDefs.filter((d) => d.active && d.type !== "model"),
    [metaDefs],
  );

  const refreshMeta = useCallback(async () => {
    await consoleApi.ensureMetaobjectDefinitions().catch(() => undefined);
    const [opts, fields, charts, meta, cols, models] = await Promise.all([
      consoleApi.listCatalogOptions(),
      consoleApi.listMeasurementFields(),
      consoleApi.listSizeCharts(),
      consoleApi.listMetaobjectDefinitions(true),
      consoleApi.listCollections().catch(() => [] as ApiCollection[]),
      consoleApi.listModels().catch(() => [] as ApiModelProfile[]),
    ]);
    setOptions(opts);
    setMetaDefs(meta);
    setEditions(cols);
    setModelProfiles(models);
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
    return { opts };
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { opts } = await refreshMeta();
        if (cancelled) return;
        if (mode === "edit" && id) {
          const p = await consoleApi.getProduct(id);
          if (cancelled) return;
          const next = fromProduct(p);
          setForm(next);
          formSnapshotRef.current = structuredClone(next);
          setHasPendingDraft(Boolean(p.hasPendingDraft));
        } else {
          const blank = emptyForm();
          blank.isOriginal = initialLine === "originals";
          const firstCat = opts
            .filter((o) => o.type === "CATEGORY")
            .map((o) => o.label)[0];
          if (firstCat) blank.categories = [firstCat];
          setForm(blank);
          formSnapshotRef.current = structuredClone(blank);
        }
      } catch (e) {
        if (!cancelled) toast.error((e as Error).message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, mode, initialLine]);

  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      const dirty =
        JSON.stringify(form) !== JSON.stringify(formSnapshotRef.current);
      if (!dirty) return;
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [form]);

  function flash(title: string, message?: string) {
    toast.success(message ? { title, message } : title);
  }

  async function withMetaBusy<T>(key: string, fn: () => Promise<T>): Promise<T> {
    setMetaBusy(key);
    try {
      return await fn();
    } catch (e) {
      toast.error({
        title: "Update failed",
        message: (e as Error).message,
      });
      throw e;
    } finally {
      setMetaBusy(null);
    }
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

  async function uploadBlob(blob: Blob) {
    const slug = form.slug.trim() || slugify(form.name) || "draft";
    const presign = await consoleApi.presignMedia({
      contentType: "image/jpeg",
      folder: `products/${slug}`,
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

  async function addCategoryInline() {
    const label = taxonomyDraft.category?.trim();
    if (!label) return;
    await withMetaBusy("tax-categories", async () => {
      const created = await addOption("CATEGORY", label);
      if (created) {
        setForm((f) => ({
          ...f,
          categories: [created.label],
        }));
        setTaxonomyDraft({});
        flash("Category added", `“${created.label}” is available on this product.`);
      }
    });
  }

  async function createMetadataEntry(def: ApiMetaobjectDefinition) {
    const draft = metaDraft[def.id] || { title: "" };
    const title = draft.title.trim();
    if (!title) {
      toast.error({
        title: "Title required",
        message: `Enter a name for the new ${def.label.toLowerCase()} entry.`,
      });
      return;
    }
    await withMetaBusy(`meta-create-${def.id}`, async () => {
      const handle = title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
      const created = await consoleApi.createMetaobject({
        definitionId: def.id,
        handle: handle || `entry-${Date.now()}`,
        title,
      });
      setForm((f) => ({
        ...f,
        metaobjectIds: [...f.metaobjectIds, created.id],
      }));
      setMetaDraft((d) => ({
        ...d,
        [def.id]: { title: "", wearingSize: "" },
      }));
      await refreshMeta();
      flash("Metadata created", `“${title}” linked to this product.`);
    });
  }

  async function applySizePreset(presetChoice: string) {
    const chart = sizeCharts.find((c) => c.id === presetChoice);
    if (!chart) return;
    const ok = await confirm({
      title: `Apply “${chart.name}”?`,
      description:
        "Existing measurement cells for matching sizes on this product will be overwritten.",
      confirmLabel: "Apply preset",
    });
    if (ok !== true) return;
    setPresetId(presetChoice);
    setForm((f) => {
      const sizes = f.variants.map((v) => v.size);
      const fieldLabels = measureFields.map((mf) => ({
        key: mf.key,
        label: mf.label,
      }));
      let sheet = measurementsToSpreadsheet(
        f.measurements,
        sizes,
        fieldLabels,
      );
      const bySize = syncMeasureRows(f.measurements.bySize, sizes);
      for (const size of sizes) {
        const row = chart.valuesJson[size] || {};
        bySize[size] = { ...bySize[size], ...row };
      }
      const pointIds = new Set(sheet.points.map((p) => p.id));
      for (const size of sizes) {
        for (const key of Object.keys(chart.valuesJson[size] || {})) {
          if (!pointIds.has(key)) {
            pointIds.add(key);
            sheet.points.push({
              id: key,
              label: fieldLabels.find((f) => f.key === key)?.label ?? key,
            });
          }
        }
      }
      const values: Record<string, Record<string, string>> = {};
      for (const size of sheet.sizes) {
        values[size] = {};
        for (const p of sheet.points) {
          values[size][p.id] = bySize[size]?.[p.id] ?? "";
        }
      }
      sheet = {
        ...sheet,
        name: chart.name,
        unit: chart.unit === "in" ? "in" : "cm",
        values,
      };
      return {
        ...f,
        measurements: spreadsheetToMeasurements(sheet, {
          ...f.measurements,
          presetName: chart.name,
        }),
      };
    });
    flash("Size chart applied", `Filled cells from “${chart.name}”.`);
  }

  function buildPayload(statusOverride?: FormState["status"]) {
    const pricePaise = Math.round(Number(form.priceInr) * 100);
    const slug = form.slug.trim() || slugify(form.name);
    const compareAtPaise = form.compareAtInr.trim()
      ? Math.round(Number(form.compareAtInr) * 100)
      : undefined;
    const charts = form.measurements.charts.length
      ? form.measurements.charts
      : undefined;
    const primary = charts?.[0];
    const status = statusOverride ?? form.status;
    return {
      name: form.name.trim(),
      slug,
      description: form.description,
      categories: form.categories.slice(0, 1),
      collections: [] as string[],
      occasions: [] as string[],
      colors: [] as string[],
      category: form.categories[0],
      collection: null,
      occasion: null,
      fabric: null,
      color: null,
      care: form.care || null,
      isOriginal: form.isOriginal,
      status,
      pricePaise,
      compareAtPaise: compareAtPaise ?? null,
      hsnCode: form.hsnCode.trim() || null,
      gstRateBps: Math.round(Number(form.gstPercent || "5") * 100),
      measurementsJson: {
        unit: "cm",
        displayMode: form.measurements.displayMode || "auto",
        kind: "garment",
        fitNote: form.measurements.fitNote.trim() || undefined,
        presetName: form.measurements.presetName?.trim() || undefined,
        charts: charts || [],
        reference: form.measurements.reference,
        bySize: isFreeSizeProduct ? {} : form.measurements.bySize,
      },
      // Omit badgeIds so backend preserves existing badge links (sending [] wipes them).
      modelLinks: form.modelLinks.map((l, i) => ({
        modelId: l.modelId,
        fitNote: l.fitNote.trim() || null,
        wearingSize: l.wearingSize.trim() || null,
        sortOrder: i,
      })),
      metaobjectIds: form.metaobjectIds,
      editionIds: form.editionIds.slice(0, 1),
      lookProductIds: form.lookProductIds.length ? form.lookProductIds : null,
    };
  }

  async function syncVariantsAfterSave() {
    const snapshot = formSnapshotRef.current;
    const keptIds = new Set(
      form.variants.map((v) => v.id).filter((x): x is string => Boolean(x)),
    );
    for (const prev of snapshot?.variants ?? []) {
      if (prev.id && !keptIds.has(prev.id)) {
        await consoleApi.deleteVariant(id, prev.id);
      }
    }
    for (const v of form.variants) {
      const prev = v.id
        ? snapshot?.variants.find((p) => p.id === v.id)
        : undefined;
      const isNew = !v.id;
      const sizeOrSkuChanged =
        !!prev && (prev.size !== v.size || prev.sku !== v.sku);
      if (!isNew && !sizeOrSkuChanged) continue;
      await consoleApi.upsertVariant(id, {
        id: v.id,
        sku: v.sku.trim() || undefined,
        size: v.size,
      });
    }
  }

  async function applyFreshProduct(
    fresh: Awaited<ReturnType<typeof consoleApi.getProduct>>,
  ) {
    const next = fromProduct(fresh);
    setForm(next);
    formSnapshotRef.current = structuredClone(next);
    setHasPendingDraft(Boolean(fresh.hasPendingDraft));
  }

  async function save(opts?: { publish?: boolean }) {
    setBusyKey(opts?.publish ? "publish" : "save");
    try {
      const pricePaise = Math.round(Number(form.priceInr) * 100);
      if (!form.name.trim()) throw new Error("Name is required");
      if (!form.categories.length) throw new Error("Category is required");
      if (!Number.isFinite(pricePaise)) throw new Error("Price is required");
      if (!form.variants.length) throw new Error("Add at least one size");

      if (opts?.publish && form.imageUrls.length === 0) {
        throw new Error("Add at least one image to publish");
      }

      // Create flow: still write live immediately (no draft yet).
      if (mode === "create") {
        const nextStatus: FormState["status"] = opts?.publish
          ? "PUBLISHED"
          : form.status;
        if (nextStatus === "PUBLISHED" && form.imageUrls.length === 0) {
          throw new Error("Add at least one image to publish");
        }
        const payload = buildPayload(nextStatus);
        const created = await consoleApi.createProduct({
          ...payload,
          images: form.imageUrls.map((url, i) => ({ url, sortOrder: i })),
          variants: form.variants.map((v) => ({
            size: v.size,
            sku: v.sku.trim() || undefined,
            onHand: 0,
          })),
        });
        formSnapshotRef.current = structuredClone({
          ...form,
          status: nextStatus,
        });
        flash(
          opts?.publish ? "Product published" : "Product created",
          "You can keep editing details and stock next.",
        );
        router.push(`/catalog/${created.id}`);
        return;
      }

      const isLivePublished = form.status === "PUBLISHED";
      const payload = buildPayload(
        isLivePublished ? "PUBLISHED" : form.status,
      );
      const draftBody = {
        ...payload,
        imageUrls: form.imageUrls.map((url, i) => ({ url, sortOrder: i })),
      };

      if (isLivePublished) {
        // Content + images stay in draftJson until Publish.
        await consoleApi.saveProductDraft(id, draftBody);
      } else {
        // Phase 0: images then update for DRAFT / ARCHIVED.
        await consoleApi.setImages(
          id,
          form.imageUrls.map((url, i) => ({ url, sortOrder: i })),
        );
        await consoleApi.updateProduct(id, payload);
      }

      await syncVariantsAfterSave();

      if (opts?.publish) {
        const published = await consoleApi.publishProduct(id);
        await applyFreshProduct(published);
        flash(
          "Product published",
          "Live on the storefront when inventory allows.",
        );
        return;
      }

      const fresh = await consoleApi.getProduct(id);
      await applyFreshProduct(fresh);
      flash(
        isLivePublished ? "Draft saved" : "Product updated",
        isLivePublished
          ? "Unpublished edits pending — Publish to push live."
          : "Changes are saved.",
      );
    } catch (e) {
      const msg = (e as Error).message;
      toast.error({ title: "Could not save product", message: msg });
    } finally {
      setBusyKey(null);
    }
  }

  async function resetPendingDraft() {
    if (!id || !hasPendingDraft) return;
    const ok = await confirm({
      title: "Discard unpublished edits?",
      description:
        "Pending draft changes will be removed. The live storefront product is unchanged.",
      confirmLabel: "Reset draft",
      tone: "danger",
    });
    if (ok !== true) return;
    setBusyKey("reset-draft");
    try {
      const fresh = await consoleApi.resetProductDraft(id);
      await applyFreshProduct(fresh);
      flash("Draft reset", "Editor shows the live product again.");
    } catch (e) {
      toast.error({
        title: "Could not reset draft",
        message: (e as Error).message,
      });
    } finally {
      setBusyKey(null);
    }
  }

  async function requestLeave() {
    const dirty =
      JSON.stringify(form) !== JSON.stringify(formSnapshotRef.current);
    if (dirty) {
      const ok = await confirm({
        title: "Leave product editor?",
        description: "Your unsaved changes will be lost.",
        confirmLabel: "Leave",
        cancelLabel: "Keep editing",
        tone: "danger",
      });
      if (ok !== true) return;
    }
    formSnapshotRef.current = structuredClone(form);
    router.push("/catalog");
  }

  const title =
    mode === "create"
      ? form.isOriginal
        ? "New Original"
        : "New Select"
      : form.name || "Edit product";

  const statusTone =
    form.status === "PUBLISHED"
      ? "olive"
      : form.status === "ARCHIVED"
        ? "terracotta"
        : undefined;

  return (
    <RequireRole roles={["OWNER", "ADMIN"]}>
      {loading ? (
        <FormSkeleton />
      ) : (
        <div className="animate-fade-up">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => void requestLeave()}
                className="inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-line px-2.5 text-xs text-muted transition hover:text-ink"
              >
                <span aria-hidden>←</span> Products
              </button>
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
                  Catalog · {mode === "create" ? "New product" : "Edit"}
                </p>
                <h1 className="truncate text-lg font-semibold tracking-tight text-ink md:text-xl">
                  {title}
                </h1>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                onClick={() => void requestLeave()}
                disabled={
                  busyKey === "save" ||
                  busyKey === "publish" ||
                  busyKey === "reset-draft"
                }
              >
                Cancel
              </Button>
              <Button
                variant="secondary"
                loading={busyKey === "save"}
                onClick={() => void save()}
              >
                {mode === "create" ? "Create product" : "Save"}
              </Button>
              <Button
                loading={busyKey === "publish"}
                disabled={publishBlocked}
                onClick={() => void save({ publish: true })}
              >
                Publish
              </Button>
            </div>
          </div>

          {mode === "edit" ? (
            <div
              className={`mb-4 rounded-[8px] border px-3 py-2 text-[12px] ${
                hasPendingDraft
                  ? "border-amber-700/25 bg-amber-50 text-amber-950"
                  : form.status === "PUBLISHED"
                    ? "border-line bg-[rgba(148,163,184,0.08)] text-muted"
                    : "border-line bg-[rgba(148,163,184,0.08)] text-muted"
              }`}
            >
              {hasPendingDraft
                ? "Unpublished edits pending"
                : form.status === "PUBLISHED"
                  ? "Live on store"
                  : form.status === "DRAFT"
                    ? "Draft · not on store"
                    : "Archived · not on store"}
            </div>
          ) : null}

          <div className="grid gap-3 lg:grid-cols-12">
            <div className="space-y-3 lg:col-span-8">
              <nav className="sticky top-0 z-10 -mx-1 mb-1 border-b border-line bg-[var(--paper)]/95 px-1 py-2 backdrop-blur-sm">
                <div className="flex flex-wrap gap-1">
                  {SECTIONS.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setSection(s.id)}
                      className={`rounded-[8px] px-3 py-1.5 text-xs font-medium transition ${
                        section === s.id
                          ? "bg-ink text-white"
                          : "text-muted hover:bg-[rgba(148,163,184,0.14)] hover:text-ink"
                      }`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </nav>

              <div key={section} className="animate-fade-up space-y-3">
                {section === "basics" ? (
                  <>
                    <Panel>
                      <PanelHeader
                        title="Title & description"
                        info="Shown on shop cards and the product page."
                      />
                      <div className="space-y-3">
                        <Field
                          label="Name"
                          required
                          info="Shown on shop cards and the product page."
                        >
                          <input
                            className="field"
                            placeholder="e.g. Handloom linen kurta"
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
                        <Field
                          label="Slug"
                          hint="optional"
                          info="URL path segment for the storefront."
                        >
                          <input
                            className="field font-mono text-xs"
                            placeholder="URL path (auto from name)"
                            value={form.slug}
                            onChange={(e) =>
                              setForm((f) => ({ ...f, slug: e.target.value }))
                            }
                          />
                        </Field>
                        <Field label="Description" hint="optional">
                          <textarea
                            className="field min-h-[96px]"
                            placeholder="Storefront product copy — fabric story, styling, fit…"
                            value={form.description}
                            onChange={(e) =>
                              setForm((f) => ({
                                ...f,
                                description: e.target.value,
                              }))
                            }
                          />
                        </Field>
                      </div>
                    </Panel>

                    <Panel>
                      <PanelHeader
                        title="Media"
                        info="Upload & crop portrait photos (3:4 default). At least one image is required to publish."
                      />
                      <div className="flex gap-2 overflow-x-auto pb-1">
                        {form.imageUrls.map((url, i) => (
                          <div key={url} className="relative shrink-0">
                            <Thumb src={url} alt="" className="h-24 w-18" />
                            <button
                              type="button"
                              className="absolute right-1 top-1 rounded bg-ink/80 px-1 text-[10px] text-white"
                              onClick={() =>
                                setForm((f) => ({
                                  ...f,
                                  imageUrls: f.imageUrls.filter(
                                    (_, j) => j !== i,
                                  ),
                                }))
                              }
                            >
                              ×
                            </button>
                          </div>
                        ))}
                        {form.imageUrls.length === 0 ? (
                          <p className="shrink-0 self-center text-[11px] text-muted">
                            No photos yet — add at least one 3:4 image to
                            publish.
                          </p>
                        ) : null}
                      </div>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => setCropOpen(true)}
                        >
                          Select &amp; crop photos
                        </Button>
                      </div>
                      <p className="mt-1.5 text-[11px] text-muted">
                        Multi-select images, crop each to a portrait ratio —
                        files upload to S3 when you tap Done.
                      </p>
                    </Panel>

                    <Panel>
                      <PanelHeader
                        title="Pricing"
                        info="Prices are the INR presentment base. Other markets convert from this rate."
                      />
                      <div className="grid gap-3 md:grid-cols-2">
                        <Field
                          label="Price (₹)"
                          required
                          info="Customer-facing price in INR (presentment base)."
                        >
                          <input
                            className="field"
                            inputMode="decimal"
                            placeholder="e.g. 4999"
                            value={form.priceInr}
                            onChange={(e) =>
                              setForm((f) => ({
                                ...f,
                                priceInr: e.target.value,
                              }))
                            }
                          />
                        </Field>
                        <Field
                          label="Compare-at (₹)"
                          hint="optional"
                          info="Strikethrough reference price."
                        >
                          <input
                            className="field"
                            inputMode="decimal"
                            placeholder="e.g. 6999"
                            value={form.compareAtInr}
                            onChange={(e) =>
                              setForm((f) => ({
                                ...f,
                                compareAtInr: e.target.value,
                              }))
                            }
                          />
                        </Field>
                      </div>
                    </Panel>

                    <Panel>
                      <PanelHeader
                        title="Organization"
                        info="Category for navigation. Collections are seasonal magazine drops (/collections)."
                      />
                      <div className="grid gap-4 md:grid-cols-2">
                        <div>
                          <Field
                            label="Category"
                            required
                            info="Primary product type. One category per product."
                          >
                            <ScalableOptionPicker
                              single
                              options={byType("CATEGORY").map((o) => ({
                                id: o,
                                value: o,
                                label: o,
                              }))}
                              selected={form.categories}
                              onChange={(values) =>
                                setForm((f) => ({
                                  ...f,
                                  categories: values.slice(0, 1),
                                }))
                              }
                            />
                          </Field>
                          <TaxonomyAdder
                            placeholder="Add category…"
                            value={taxonomyDraft.category || ""}
                            loading={metaBusy === "tax-categories"}
                            onChange={(val) =>
                              setTaxonomyDraft({ category: val })
                            }
                            onAdd={() => void addCategoryInline()}
                          />
                        </div>

                        <div>
                          <Field
                            label="Collection"
                            info="One seasonal collection per product. Managed under Products → Collections."
                          >
                            <ScalableOptionPicker
                              single
                              options={editions.map((e) => ({
                                id: e.id,
                                value: e.id,
                                label: e.periodCode
                                  ? `${e.title} (${e.periodCode})`
                                  : e.title,
                              }))}
                              selected={form.editionIds}
                              onChange={(ids) =>
                                setForm((f) => ({
                                  ...f,
                                  editionIds: ids.slice(0, 1),
                                }))
                              }
                            />
                          </Field>
                          <p className="mt-1.5 text-[11px] text-muted">
                            <Link href="/collections" className="underline">
                              Manage Collections →
                            </Link>
                          </p>
                        </div>
                      </div>
                    </Panel>
                  </>
                ) : null}

                {section === "sizes" ? (
                  <Panel>
                    <PanelHeader
                      title="Variants"
                      info="Sizes and SKUs. Stock is managed in Inventory."
                    />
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
                              placeholder="Optional"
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
                          {mode === "edit" ? (
                            <Field
                              label="On hand"
                              info="Read-only — change stock in Inventory."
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
                              Stock starts at 0 — adjust in Inventory after
                              create.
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
                                  variants: f.variants.filter(
                                    (_, i) => i !== idx,
                                  ),
                                }))
                              }
                            >
                              Remove
                            </Button>
                          </div>
                        </div>
                      ))}
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() =>
                            setForm((f) => ({
                              ...f,
                              variants: [
                                ...f.variants,
                                {
                                  size: sizeOptions[0] || "M",
                                  sku: "",
                                  onHand: "0",
                                },
                              ],
                            }))
                          }
                        >
                          Add size
                        </Button>
                        {mode === "edit" ? (
                          <Link
                            href="/inventory"
                            className="text-[11px] text-[var(--accent)] underline"
                          >
                            Manage stock in Inventory →
                          </Link>
                        ) : null}
                      </div>
                    </div>
                  </Panel>
                ) : null}

                {section === "size-guide" ? (
                  <Panel>
                    <PanelHeader
                      title="Size guide"
                      info="Care copy and garment size chart for the PDP."
                    />
                    <Field
                      label="Care instructions"
                      hint="optional"
                      info="Wash and care instructions shown on the product page."
                    >
                      <textarea
                        className="field min-h-[64px]"
                        placeholder="e.g. Dry clean only · Store flat"
                        value={form.care}
                        onChange={(e) =>
                          setForm((f) => ({ ...f, care: e.target.value }))
                        }
                      />
                    </Field>

                    {isFreeSizeProduct ? (
                      <p className="mt-3 text-[11px] text-muted">
                        Free / one size — no graded size chart. Shoppers
                        won&apos;t pick a size.
                      </p>
                    ) : (
                      <div className="mt-4 space-y-3">
                        <div>
                          <FieldLabel>Garment measurements</FieldLabel>
                          <p className="mt-1 text-[11px] text-muted">
                            Measured on the garment. Apply a template or edit
                            the grid.
                          </p>
                        </div>

                        <div className="flex flex-wrap items-end gap-2">
                          <Field
                            label="Apply template"
                            info="Optional starter — edit freely in the spreadsheet below."
                            className="min-w-[220px] flex-1"
                          >
                            <ListSelect
                              className="w-full"
                              value={presetId}
                              onChange={(pid) => {
                                if (pid) void applySizePreset(pid);
                                else setPresetId("");
                              }}
                              options={[
                                { value: "", label: "Choose template…" },
                                ...sizeCharts.map((c) => ({
                                  value: c.id,
                                  label: c.name,
                                })),
                              ]}
                            />
                          </Field>
                          <Field
                            label="PDP display"
                            info="Rounded shows whole cm. Auto keeps one decimal and unit conversion."
                            className="min-w-[160px]"
                          >
                            <ListSelect
                              className="w-full"
                              value={form.measurements.displayMode || "auto"}
                              onChange={(mode) =>
                                setForm((f) => ({
                                  ...f,
                                  measurements: {
                                    ...f.measurements,
                                    displayMode:
                                      mode === "rounded" ? "rounded" : "auto",
                                  },
                                }))
                              }
                              options={[
                                { value: "auto", label: "Auto" },
                                { value: "rounded", label: "Rounded" },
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

                        <SizeChartSpreadsheet
                          measurements={form.measurements}
                          variantSizes={form.variants.map((v) => v.size)}
                          measureFields={measureFields.map((mf) => ({
                            key: mf.key,
                            label: mf.label,
                          }))}
                          onChange={(next) =>
                            setForm((f) => ({ ...f, measurements: next }))
                          }
                        />
                      </div>
                    )}
                  </Panel>
                ) : null}

                {section === "details" ? (
                  <Panel>
                    <PanelHeader
                      title="Product details"
                      info="Metadata entries: Audience, Fit, Fabric, Craft."
                    />
                    <div className="space-y-5">
                      {detailMetaDefs.length === 0 ? (
                        <p className="text-sm text-muted">
                          No metadata types yet.{" "}
                          <Link
                            href={ROUTES.catalogMetadata}
                            className="underline"
                          >
                            Open Metadata
                          </Link>
                          .
                        </p>
                      ) : (
                        detailMetaDefs.map((def) => {
                          const entries = def.entries || [];
                          const draft = metaDraft[def.id] || {
                            title: "",
                            wearingSize: "",
                          };
                          return (
                            <div key={def.id}>
                              <FieldLabel>{def.label}</FieldLabel>
                              <div className="mt-2 flex flex-wrap gap-2">
                                {entries
                                  .filter((e) => e.active !== false)
                                  .map((e) => {
                                    const on = form.metaobjectIds.includes(
                                      e.id,
                                    );
                                    return (
                                      <button
                                        key={e.id}
                                        type="button"
                                        onClick={() =>
                                          setForm((f) => ({
                                            ...f,
                                            metaobjectIds: on
                                              ? f.metaobjectIds.filter(
                                                  (mid) => mid !== e.id,
                                                )
                                              : [...f.metaobjectIds, e.id],
                                          }))
                                        }
                                        className={`rounded-full border px-3 py-1.5 text-xs transition ${
                                          on
                                            ? "border-ink bg-ink text-white"
                                            : "border-line text-ink hover:border-ink/40"
                                        }`}
                                      >
                                        {e.title}
                                      </button>
                                    );
                                  })}
                              </div>
                              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                                <input
                                  className="field !h-8 min-w-[8rem] flex-1 text-xs"
                                  placeholder={`New ${def.label.toLowerCase()}…`}
                                  value={draft.title}
                                  onChange={(e) =>
                                    setMetaDraft((d) => ({
                                      ...d,
                                      [def.id]: {
                                        ...draft,
                                        title: e.target.value,
                                      },
                                    }))
                                  }
                                />
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  loading={
                                    metaBusy === `meta-create-${def.id}`
                                  }
                                  onClick={() => void createMetadataEntry(def)}
                                >
                                  Add
                                </Button>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </Panel>
                ) : null}

                {section === "models" ? (
                  <Panel>
                    <PanelHeader
                      title="Models"
                      info="Link storefront model profiles. Fit note is per product (e.g. wearing M · relaxed)."
                      actions={
                        <Link
                          href={ROUTES.models}
                          className="text-xs text-[var(--accent)] hover:underline"
                        >
                          Manage models
                        </Link>
                      }
                    />
                    <div className="space-y-4">
                      <div className="flex flex-wrap items-end gap-2">
                        <div className="min-w-[12rem] flex-1">
                          <FieldLabel>Add model</FieldLabel>
                          <ListSelect
                            className="mt-1.5 w-full"
                            value={addModelId}
                            onChange={setAddModelId}
                            options={[
                              { value: "", label: "Select…" },
                              ...modelProfiles
                                .filter(
                                  (m) =>
                                    !form.modelLinks.some(
                                      (l) => l.modelId === m.id,
                                    ),
                                )
                                .map((m) => ({
                                  value: m.id,
                                  label: m.name,
                                })),
                            ]}
                          />
                        </div>
                        <Button
                          size="sm"
                          disabled={!addModelId}
                          onClick={() => {
                            if (!addModelId) return;
                            setForm((f) => ({
                              ...f,
                              modelLinks: [
                                ...f.modelLinks,
                                {
                                  modelId: addModelId,
                                  fitNote: "",
                                  wearingSize: "",
                                  sortOrder: f.modelLinks.length,
                                },
                              ],
                            }));
                            setAddModelId("");
                          }}
                        >
                          Add
                        </Button>
                      </div>
                      {form.modelLinks.length === 0 ? (
                        <p className="text-sm text-muted">
                          No models linked. Create profiles under Models, then
                          add them here.
                        </p>
                      ) : (
                        <ul className="space-y-3">
                          {form.modelLinks.map((link, idx) => {
                            const profile = modelProfiles.find(
                              (m) => m.id === link.modelId,
                            );
                            return (
                              <li
                                key={link.modelId}
                                className="rounded-[8px] border border-line p-3"
                              >
                                <div className="flex items-start gap-3">
                                  <div className="h-10 w-10 shrink-0 overflow-hidden rounded-md border border-line bg-paper-deep">
                                    {profile?.imageUrl ? (
                                      // eslint-disable-next-line @next/next/no-img-element
                                      <img
                                        src={profile.imageUrl}
                                        alt=""
                                        className="h-full w-full object-cover"
                                      />
                                    ) : (
                                      <span className="flex h-full w-full items-center justify-center text-[10px] text-muted">
                                        {(
                                          profile?.name?.[0] || "M"
                                        ).toUpperCase()}
                                      </span>
                                    )}
                                  </div>
                                  <div className="min-w-0 flex-1 space-y-2">
                                    <p className="text-sm font-medium text-ink">
                                      {profile?.name || link.modelId}
                                    </p>
                                    <div>
                                      <FieldLabel>Wearing size</FieldLabel>
                                      <input
                                        className="field mt-1.5"
                                        value={link.wearingSize}
                                        placeholder="e.g. M"
                                        onChange={(e) => {
                                          const wearingSize = e.target.value;
                                          setForm((f) => ({
                                            ...f,
                                            modelLinks: f.modelLinks.map(
                                              (l, i) =>
                                                i === idx
                                                  ? { ...l, wearingSize }
                                                  : l,
                                            ),
                                          }));
                                        }}
                                      />
                                    </div>
                                    <div>
                                      <FieldLabel>Fit note</FieldLabel>
                                      <input
                                        className="field mt-1.5"
                                        value={link.fitNote}
                                        placeholder="e.g. relaxed drape"
                                        onChange={(e) => {
                                          const fitNote = e.target.value;
                                          setForm((f) => ({
                                            ...f,
                                            modelLinks: f.modelLinks.map(
                                              (l, i) =>
                                                i === idx
                                                  ? { ...l, fitNote }
                                                  : l,
                                            ),
                                          }));
                                        }}
                                      />
                                    </div>
                                  </div>
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    className="text-[var(--danger)]"
                                    onClick={() =>
                                      setForm((f) => ({
                                        ...f,
                                        modelLinks: f.modelLinks.filter(
                                          (_, i) => i !== idx,
                                        ),
                                      }))
                                    }
                                  >
                                    Remove
                                  </Button>
                                </div>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </div>
                  </Panel>
                ) : null}

                {section === "look" ? (
                  <Panel>
                    <PanelHeader
                      title="Complete the style"
                      info="Companion pieces on the product page — kurta + pants + stole, etc. Order controls carousel sequence."
                    />
                    <LookProductPicker
                      productIds={form.lookProductIds}
                      excludeProductId={mode === "edit" ? id : undefined}
                      onChange={(lookProductIds) =>
                        setForm((f) => ({ ...f, lookProductIds }))
                      }
                    />
                  </Panel>
                ) : null}
              </div>
            </div>

            {/* Sidebar */}
            <div className="space-y-3 lg:col-span-4">
              <Panel>
                <PanelHeader
                  title="Draft / Live"
                  info="Published products keep edits in a draft until you Publish."
                />
                <div className="flex flex-wrap items-center gap-2">
                  <SoftBadge tone={statusTone}>{form.status}</SoftBadge>
                  {hasPendingDraft ? (
                    <span className="rounded-[6px] border border-amber-700/20 bg-amber-50 px-2 py-0.5 text-[11px] text-amber-900">
                      Unpublished edits pending
                    </span>
                  ) : form.status === "PUBLISHED" ? (
                    <span className="text-[11px] text-muted">Live on store</span>
                  ) : form.status === "DRAFT" ? (
                    <span className="text-[11px] text-muted">
                      Draft · not on store
                    </span>
                  ) : (
                    <span className="text-[11px] text-muted">Not live</span>
                  )}
                </div>
                <Field label="Visibility" className="mt-3">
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
                {publishBlocked ? (
                  <div className="mt-3 rounded-[8px] border border-[var(--accent)]/25 bg-[var(--accent-soft)] px-3 py-2 text-[11px] text-[var(--accent)]">
                    To publish, add at least one image and one category.
                  </div>
                ) : null}
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={busyKey === "save"}
                    onClick={() => void save()}
                  >
                    Save
                  </Button>
                  <Button
                    size="sm"
                    loading={busyKey === "publish"}
                    disabled={publishBlocked}
                    onClick={() => void save({ publish: true })}
                  >
                    Publish
                  </Button>
                  {hasPendingDraft ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      loading={busyKey === "reset-draft"}
                      onClick={() => void resetPendingDraft()}
                    >
                      Reset draft
                    </Button>
                  ) : null}
                </div>
              </Panel>

              <Panel>
                <PanelHeader
                  title="Line"
                  info="Originals = our own designs. Selects = curated pieces we pick."
                />
                <SegmentedControl
                  value={form.isOriginal ? "originals" : "selects"}
                  onChange={(v) =>
                    setForm((f) => ({ ...f, isOriginal: v === "originals" }))
                  }
                  options={[
                    { value: "originals", label: "Originals" },
                    { value: "selects", label: "Selects" },
                  ]}
                />
                <p className="mt-2 text-[11px] text-muted">
                  {form.isOriginal
                    ? "Originals are YYEKAH designs — we usually keep very limited stock per size. Set quantities in Inventory."
                    : "Selects are curated pieces — regular inventory rules apply."}
                </p>
              </Panel>

              <Panel>
                <PanelHeader
                  title="Tax"
                  info="GST HSN code and rate used on invoices."
                />
                <div className="space-y-3">
                  <Field
                    label="HSN code"
                    required
                    info="GST Harmonized System Nomenclature code."
                  >
                    <input
                      className="field"
                      placeholder="e.g. 6109"
                      value={form.hsnCode}
                      onChange={(e) =>
                        setForm((f) => ({ ...f, hsnCode: e.target.value }))
                      }
                    />
                  </Field>
                  <Field
                    label="GST %"
                    required
                    info="Default 5% for apparel."
                  >
                    <input
                      className="field"
                      inputMode="decimal"
                      placeholder="5"
                      value={form.gstPercent}
                      onChange={(e) =>
                        setForm((f) => ({ ...f, gstPercent: e.target.value }))
                      }
                    />
                  </Field>
                </div>
              </Panel>

              <Panel>
                <PanelHeader title="Shortcuts" />
                <div className="flex flex-col gap-1.5 text-sm">
                  <Link
                    href="/inventory"
                    className="text-[var(--accent)] hover:underline"
                  >
                    Inventory →
                  </Link>
                  <Link
                    href="/media"
                    className="text-[var(--accent)] hover:underline"
                  >
                    Media →
                  </Link>
                  <Link
                    href={ROUTES.catalogMetadata}
                    className="text-[var(--accent)] hover:underline"
                  >
                    Metadata →
                  </Link>
                  <Link
                    href={ROUTES.models}
                    className="text-[var(--accent)] hover:underline"
                  >
                    Models →
                  </Link>
                </div>
              </Panel>
            </div>
          </div>
        </div>
      )}

      {cropOpen && (
        <ImageCropModal
          onCancel={() => setCropOpen(false)}
          onComplete={() =>
            flash("Images uploaded", "Photos are ready on this product.")
          }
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
    </RequireRole>
  );
}

function TaxonomyAdder({
  placeholder,
  value,
  loading,
  onChange,
  onAdd,
}: {
  placeholder: string;
  value: string;
  loading: boolean;
  onChange: (value: string) => void;
  onAdd: () => void;
}) {
  return (
    <div className="mt-1.5 flex gap-1.5">
      <input
        className="field !h-8 flex-1 text-xs"
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      <Button size="sm" variant="secondary" loading={loading} onClick={onAdd}>
        Add
      </Button>
    </div>
  );
}
