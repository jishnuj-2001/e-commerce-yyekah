import type { ApiProduct } from "@/lib/api";
import { isFreeOrOneSize } from "@/lib/catalog-taxonomy";

export type VariantRow = {
  id?: string;
  size: string;
  sku: string;
  onHand: string;
};

export type SizeChartMatrix = {
  name: string;
  unit: "cm" | "in";
  columns: string[];
  rows: string[];
  cells: Record<string, Record<string, string>>;
};

export type MeasureState = {
  unit: "cm" | "in";
  /** Storefront matrix: rounded integers (cm) or auto 1-decimal / unit convert */
  displayMode: "rounded" | "auto";
  kind: "garment";
  fitNote: string;
  presetName?: string;
  /** Legacy single-chart grid (migrated into charts when present). */
  bySize: Record<string, Record<string, string>>;
  charts: SizeChartMatrix[];
  reference?: {
    kind: "top" | "bottom";
    bust?: string;
    waist?: string;
    hip?: string;
    inseam?: string;
    note?: string;
  };
};

export type ModelLinkRow = {
  modelId: string;
  fitNote: string;
  wearingSize: string;
  sortOrder: number;
};

export type FormState = {
  name: string;
  slug: string;
  description: string;
  categories: string[];
  /** Seasonal Edition (Collection) ids */
  editionIds: string[];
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
  metaobjectIds: string[];
  /** On-model profile links (PDP fit confidence) */
  modelLinks: ModelLinkRow[];
  /** PDP “Complete the style” companion product ids (ordered) */
  lookProductIds: string[];
};

function legacyBySizeToChart(
  bySize: Record<string, Record<string, string>>,
  unit: "cm" | "in",
  name?: string,
): SizeChartMatrix | null {
  const rows = Object.keys(bySize);
  if (!rows.length) return null;
  const colSet = new Set<string>();
  for (const r of rows) {
    for (const k of Object.keys(bySize[r] || {})) colSet.add(k);
  }
  const columns = [...colSet];
  if (!columns.length) return null;
  return {
    name: name || "Size chart",
    unit,
    columns,
    rows,
    cells: bySize,
  };
}

export function parseMeasurements(raw: unknown): MeasureState {
  const empty: MeasureState = {
    unit: "cm",
    displayMode: "auto",
    kind: "garment",
    fitNote: "",
    bySize: {},
    charts: [],
  };
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return empty;
  const obj = raw as Record<string, unknown>;
  const unit = obj.unit === "in" ? "in" : "cm";
  const displayMode = obj.displayMode === "rounded" ? "rounded" : "auto";
  const fitNote = typeof obj.fitNote === "string" ? obj.fitNote : "";
  const presetName =
    typeof obj.presetName === "string" ? obj.presetName : undefined;

  let charts: SizeChartMatrix[] = [];
  if (Array.isArray(obj.charts)) {
    charts = obj.charts
      .filter((c): c is Record<string, unknown> => !!c && typeof c === "object")
      .map((c) => ({
        name: typeof c.name === "string" ? c.name : "Size chart",
        unit: c.unit === "in" ? "in" : "cm",
        columns: Array.isArray(c.columns)
          ? c.columns.map(String)
          : [],
        rows: Array.isArray(c.rows) ? c.rows.map(String) : [],
        cells:
          c.cells && typeof c.cells === "object" && !Array.isArray(c.cells)
            ? (c.cells as Record<string, Record<string, string>>)
            : {},
      }));
  }

  let bySize: Record<string, Record<string, string>> = {};
  if (
    obj.bySize &&
    typeof obj.bySize === "object" &&
    !Array.isArray(obj.bySize)
  ) {
    bySize = obj.bySize as Record<string, Record<string, string>>;
  }

  if (!charts.length && Object.keys(bySize).length) {
    const migrated = legacyBySizeToChart(bySize, unit, presetName);
    if (migrated) charts = [migrated];
  }

  let reference: MeasureState["reference"];
  if (obj.reference && typeof obj.reference === "object") {
    const r = obj.reference as Record<string, unknown>;
    reference = {
      kind: r.kind === "bottom" ? "bottom" : "top",
      bust: typeof r.bust === "string" ? r.bust : undefined,
      waist: typeof r.waist === "string" ? r.waist : undefined,
      hip: typeof r.hip === "string" ? r.hip : undefined,
      inseam: typeof r.inseam === "string" ? r.inseam : undefined,
      note: typeof r.note === "string" ? r.note : undefined,
    };
  }

  return {
    unit,
    displayMode,
    kind: "garment",
    fitNote,
    presetName,
    bySize,
    charts,
    reference,
  };
}

export function uniqFormLabels(values: string[]): string[] {
  const out: string[] = [];
  for (const raw of values) {
    const v = raw.trim();
    if (!v) continue;
    if (!out.some((x) => x.toLowerCase() === v.toLowerCase())) out.push(v);
  }
  return out;
}

export function taxonomyFromProduct(
  scalar: string | null | undefined,
  arr?: string[] | null,
): string[] {
  return uniqFormLabels([...(arr || []), ...(scalar ? [scalar] : [])]);
}

export function syncMeasureRows(
  bySize: Record<string, Record<string, string>>,
  sizes: string[],
): Record<string, Record<string, string>> {
  const next: Record<string, Record<string, string>> = {};
  for (const size of sizes) {
    next[size] = { ...(bySize[size] || {}) };
  }
  return next;
}

export function slugPointKey(label: string): string {
  const slug = label
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");
  return slug || `point_${Date.now()}`;
}

/** UI-native chart: sizes as columns, measurement points as rows. */
export type SpreadsheetChart = {
  name: string;
  unit: "cm" | "in";
  sizes: string[];
  points: { id: string; label: string }[];
  values: Record<string, Record<string, string>>;
};

export function measurementsToSpreadsheet(
  m: MeasureState,
  variantSizes: string[],
  fieldLabels?: { key: string; label: string }[],
): SpreadsheetChart {
  const chart = m.charts[0];
  const sizes = chart?.rows?.length
    ? [...chart.rows]
    : variantSizes.length
      ? [...variantSizes]
      : Object.keys(m.bySize);

  const pointMap = new Map<string, string>();
  if (chart?.columns?.length) {
    for (const col of chart.columns) {
      const label = fieldLabels?.find((f) => f.key === col)?.label ?? col;
      pointMap.set(col, label);
    }
  }
  for (const size of sizes) {
    for (const key of Object.keys(m.bySize[size] || {})) {
      if (!pointMap.has(key)) {
        pointMap.set(
          key,
          fieldLabels?.find((f) => f.key === key)?.label ?? key,
        );
      }
    }
  }
  if (!pointMap.size && fieldLabels?.length) {
    for (const f of fieldLabels) pointMap.set(f.key, f.label);
  }
  if (!pointMap.size) {
    pointMap.set("length", "Length");
    pointMap.set("chest", "Chest");
  }

  const values: Record<string, Record<string, string>> = {};
  for (const size of sizes) {
    values[size] = {};
    for (const [id] of pointMap) {
      values[size][id] = m.bySize[size]?.[id] ?? "";
    }
  }

  return {
    name: chart?.name || m.presetName || "Size chart",
    unit: chart?.unit || m.unit || "cm",
    sizes,
    points: [...pointMap.entries()].map(([id, label]) => ({ id, label })),
    values,
  };
}

export function spreadsheetToMeasurements(
  sheet: SpreadsheetChart,
  m: MeasureState,
): MeasureState {
  const bySize: Record<string, Record<string, string>> = {};
  for (const size of sheet.sizes) {
    bySize[size] = {};
    for (const p of sheet.points) {
      const v = sheet.values[size]?.[p.id]?.trim();
      if (v) bySize[size][p.id] = v;
    }
  }
  const matrix: SizeChartMatrix = {
    name: sheet.name,
    unit: sheet.unit,
    columns: sheet.points.map((p) => p.id),
    rows: sheet.sizes,
    cells: bySize,
  };
  return {
    ...m,
    unit: sheet.unit,
    presetName: sheet.name,
    bySize,
    charts: [matrix, ...m.charts.filter((c) => c.name !== sheet.name).slice(0, 4)],
  };
}

export function emptySpreadsheetChart(
  variantSizes: string[] = ["S", "M", "L"],
): SpreadsheetChart {
  const sizes = variantSizes.length ? variantSizes : ["S", "M", "L"];
  const points = [
    { id: "chest", label: "Chest" },
    { id: "length", label: "Length" },
  ];
  const values: Record<string, Record<string, string>> = {};
  for (const size of sizes) {
    values[size] = Object.fromEntries(points.map((p) => [p.id, ""]));
  }
  return {
    name: "Custom size chart",
    unit: "cm",
    sizes,
    points,
    values,
  };
}

export function parseLookProductIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw) {
    const id = String(item ?? "").trim();
    if (!id) continue;
    if (!out.includes(id)) out.push(id);
  }
  return out;
}

export const emptyForm = (): FormState => ({
  name: "",
  slug: "",
  description: "",
  categories: [],
  editionIds: [],
  care: "",
  priceInr: "4999",
  compareAtInr: "",
  hsnCode: "",
  gstPercent: "5",
  isOriginal: false,
  status: "DRAFT",
  variants: [{ size: "Free Size", sku: "", onHand: "0" }],
  measurements: {
    unit: "cm",
    displayMode: "auto",
    kind: "garment",
    fitNote: "",
    bySize: {},
    charts: [],
  },
  imageUrls: [],
  metaobjectIds: [],
  modelLinks: [],
  lookProductIds: [],
});

export function slugify(name: string) {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export function fromProduct(p: ApiProduct): FormState {
  const variants = p.variants.length
    ? p.variants.map((v) => ({
        id: v.id,
        size: v.size,
        sku: v.sku,
        onHand: String(v.onHand),
      }))
    : [{ size: "M", sku: "", onHand: "0" }];
  const draft =
    p.draft && typeof p.draft === "object"
      ? (p.draft as NonNullable<ApiProduct["draft"]>)
      : null;
  const measurements = parseMeasurements(
    draft?.measurementsJson !== undefined
      ? draft.measurementsJson
      : p.measurementsJson,
  );
  const free =
    variants.length === 1 && isFreeOrOneSize(variants[0]?.size || "");
  const liveEditionIds =
    (p.collectionLinks || [])
      .map((l) => l.collectionId || l.collection?.id || "")
      .filter(Boolean) || [];
  const editionIds =
    draft?.editionIds !== undefined ? draft.editionIds : liveEditionIds;
  const liveMetaIds = (p.metaobjectLinks || [])
    .slice()
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
    .map((l) => l.metaobjectId || l.metaobject?.id || "")
    .filter(Boolean);
  const liveModelLinks = (p.modelLinks || [])
    .slice()
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
    .map((l, i) => ({
      modelId: l.modelId || l.model?.id || "",
      fitNote: typeof l.fitNote === "string" ? l.fitNote : "",
      wearingSize: typeof l.wearingSize === "string" ? l.wearingSize : "",
      sortOrder: typeof l.sortOrder === "number" ? l.sortOrder : i,
    }))
    .filter((l) => l.modelId);
  const pricePaise =
    draft?.pricePaise !== undefined ? draft.pricePaise : p.pricePaise;
  const compareAtPaise =
    draft?.compareAtPaise !== undefined
      ? draft.compareAtPaise
      : p.compareAtPaise;
  const gstRateBps =
    draft?.gstRateBps !== undefined ? draft.gstRateBps : (p.gstRateBps ?? 500);
  const imageUrls =
    draft?.imageUrls !== undefined
      ? draft.imageUrls
          .slice()
          .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
          .map((i) => i.url)
          .filter(Boolean)
      : p.images.map((i) => i.url);
  return {
    name: draft?.name?.trim() || p.name,
    slug: draft?.slug?.trim() || p.slug,
    description:
      draft?.description !== undefined ? draft.description : p.description,
    categories:
      draft?.categories !== undefined
        ? uniqFormLabels(draft.categories)
        : taxonomyFromProduct(p.category, p.categories),
    editionIds,
    care:
      draft?.care !== undefined ? draft.care || "" : p.care || "",
    priceInr: String(Math.round(pricePaise / 100)),
    compareAtInr: compareAtPaise
      ? String(Math.round(compareAtPaise / 100))
      : "",
    hsnCode:
      draft?.hsnCode !== undefined
        ? draft.hsnCode || ""
        : p.hsnCode || "",
    gstPercent: String((gstRateBps / 100).toFixed(0)),
    isOriginal:
      draft?.isOriginal !== undefined ? Boolean(draft.isOriginal) : p.isOriginal,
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
    imageUrls,
    metaobjectIds:
      draft?.metaobjectIds !== undefined ? draft.metaobjectIds : liveMetaIds,
    modelLinks:
      draft?.modelLinks !== undefined
        ? draft.modelLinks
            .map((l, i) => ({
              modelId: String(l.modelId || "").trim(),
              fitNote: typeof l.fitNote === "string" ? l.fitNote : "",
              wearingSize:
                typeof (l as { wearingSize?: unknown }).wearingSize ===
                "string"
                  ? (l as { wearingSize: string }).wearingSize
                  : "",
              sortOrder: typeof l.sortOrder === "number" ? l.sortOrder : i,
            }))
            .filter((l) => l.modelId)
        : liveModelLinks,
    lookProductIds: parseLookProductIds(
      draft?.lookProductIds !== undefined
        ? draft.lookProductIds
        : p.lookProductIds,
    ),
  };
}
