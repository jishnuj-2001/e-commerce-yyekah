"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { RequireRole } from "@/components/require-role";
import {
  Button,
  PageHeader,
  Panel,
  SegmentedControl,
  SoftBadge,
  TableSkeleton,
  Tabs,
} from "@/components/ui-kit";
import { ListSelect } from "@/components/list-controls";
import { useToast } from "@/components/toast";
import {
  consoleApi,
  type AttributeDef,
  type CatalogOption,
  type MeasurementFieldDef,
  type SizeChartPreset,
} from "@/lib/api";
import { DEFAULT_SIZE_LABELS } from "@/lib/catalog-taxonomy";

type Tab = "taxonomy" | "attributes" | "measure-fields" | "size-charts";

const OPTION_TYPES: CatalogOption["type"][] = [
  "CATEGORY",
  "COLLECTION",
  "OCCASION",
  "FABRIC",
  "COLOR",
  "SIZE",
];

function tabFromSearch(raw: string | null): Tab {
  if (
    raw === "taxonomy" ||
    raw === "attributes" ||
    raw === "measure-fields" ||
    raw === "size-charts"
  ) {
    return raw;
  }
  if (raw === "charts" || raw === "sizeCharts") return "size-charts";
  if (raw === "measurements") return "measure-fields";
  return "taxonomy";
}

export default function MasterDataPage() {
  const toast = useToast();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [tab, setTab] = useState<Tab>(() =>
    tabFromSearch(searchParams.get("tab")),
  );
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const [options, setOptions] = useState<CatalogOption[]>([]);
  const [attrDefs, setAttrDefs] = useState<AttributeDef[]>([]);
  const [measureFields, setMeasureFields] = useState<MeasurementFieldDef[]>([]);
  const [charts, setCharts] = useState<SizeChartPreset[]>([]);

  const [optType, setOptType] = useState<CatalogOption["type"]>("CATEGORY");
  const [optLabel, setOptLabel] = useState("");
  const [optHex, setOptHex] = useState("#B05A3C");
  const [attrLabel, setAttrLabel] = useState("");
  const [attrUiType, setAttrUiType] =
    useState<NonNullable<AttributeDef["uiType"]>>("MULTI_SELECT");
  const [attrGroup, setAttrGroup] = useState("");
  const [expandedAttrId, setExpandedAttrId] = useState<string | null>(null);
  const [optDraft, setOptDraft] = useState({ label: "", hex: "#9E4638" });
  const [fieldLabel, setFieldLabel] = useState("");
  const [chartName, setChartName] = useState("");
  const [chartUnit, setChartUnit] = useState<"cm" | "in">("cm");

  async function load(silent = false) {
    if (!silent) setLoading(true);
    try {
      const [o, a, m, c] = await Promise.all([
        consoleApi.listCatalogOptions(undefined, true),
        consoleApi.listAttributeDefs(true),
        consoleApi.listMeasurementFields(true),
        consoleApi.listSizeCharts(true),
      ]);
      setOptions(o);
      setAttrDefs(a);
      setMeasureFields(m);
      setCharts(
        c.map((x) => ({
          ...x,
          valuesJson:
            x.valuesJson && typeof x.valuesJson === "object"
              ? (x.valuesJson as SizeChartPreset["valuesJson"])
              : {},
        })),
      );
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setLoading(false);
    }
  }


  async function loadTab(tabKey: string, silent = true) {
    try {
      if (!silent) setLoading(true);
      if (tabKey === "taxonomy" || tabKey === "options") {
        setOptions(await consoleApi.listCatalogOptions(undefined, true));
      } else if (tabKey === "attributes") {
        setAttrDefs(await consoleApi.listAttributeDefs(true));
      } else if (tabKey === "measure-fields" || tabKey === "measurements") {
        setMeasureFields(await consoleApi.listMeasurementFields(true));
      } else if (
        tabKey === "size-charts" ||
        tabKey === "charts" ||
        tabKey === "sizeCharts"
      ) {
        const c = await consoleApi.listSizeCharts(true);
        setCharts(
          c.map((x) => ({
            ...x,
            valuesJson:
              x.valuesJson && typeof x.valuesJson === "object"
                ? (x.valuesJson as SizeChartPreset["valuesJson"])
                : {},
          })),
        );
      }
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      if (!silent) setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    setTab(tabFromSearch(searchParams.get("tab")));
  }, [searchParams]);

  function selectTab(next: Tab) {
    setTab(next);
    const qs = next === "taxonomy" ? "" : `?tab=${next}`;
    router.replace(`/master-data${qs}`, { scroll: false });
  }

  async function run(key: string, fn: () => Promise<void>, okMsg = "Saved") {
    setBusyKey(key);
    try {
      await fn();
      await loadTab(tab, true);
      toast.success(okMsg);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusyKey(null);
    }
  }

  const filteredOptions = useMemo(
    () =>
      options
        .filter((o) => o.type === optType)
        .sort(
          (a, b) =>
            (a.sortOrder ?? 0) - (b.sortOrder ?? 0) ||
            a.label.localeCompare(b.label),
        ),
    [options, optType],
  );

  const sizeLabels = useMemo(() => {
    const fromDb = options
      .filter((o) => o.type === "SIZE" && o.active)
      .map((o) => o.label);
    return fromDb.length ? fromDb : [...DEFAULT_SIZE_LABELS];
  }, [options]);

  return (
    <RequireRole roles={["OWNER", "ADMIN"]}>
      <PageHeader
        eyebrow="Merch"
        title="Master data"
        description="Taxonomy, sizes (XXS–XXXL, Free Size…), attributes, measure fields, and one default size chart."
      />

      <Tabs
        className="mb-4"
        value={tab}
        onChange={(v) => selectTab(v as Tab)}
        options={[
          { value: "taxonomy", label: "Taxonomy" },
          { value: "attributes", label: "Attributes" },
          { value: "measure-fields", label: "Measure fields" },
          { value: "size-charts", label: "Size charts" },
        ]}
      />

      {loading ? (
        <TableSkeleton rows={6} />
      ) : (
        <>
          {tab === "taxonomy" && (
            <Panel>
              <div className="segmented mb-4 flex-wrap">
                {OPTION_TYPES.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setOptType(t)}
                    className={optType === t ? "is-active" : ""}
                  >
                    {t.charAt(0) + t.slice(1).toLowerCase()}
                  </button>
                ))}
              </div>
              <p className="mb-3 text-[11px] text-muted">
                Order matters for SIZE — storefront lists small → large using this
                order. Use ↑ ↓ to reorder.
              </p>
              <div className="mt-4 flex flex-wrap items-end gap-2">
                <label className="block min-w-[160px] flex-1">
                  <span className="text-xs font-medium text-muted">
                    New label
                  </span>
                  <input
                    className="field mt-1"
                    value={optLabel}
                    onChange={(e) => setOptLabel(e.target.value)}
                  />
                </label>
                {optType === "COLOR" && (
                  <label className="block">
                    <span className="text-xs font-medium text-muted">
                      Hex
                    </span>
                    <div className="mt-1 flex gap-2">
                      <input
                        type="color"
                        value={optHex}
                        onChange={(e) => setOptHex(e.target.value)}
                        className="h-9 w-10 border border-line bg-cream p-0.5"
                      />
                      <input
                        className="field w-24 font-mono"
                        value={optHex}
                        onChange={(e) => setOptHex(e.target.value)}
                      />
                    </div>
                  </label>
                )}
                <Button
                  size="sm"
                  loading={busyKey === "opt-add"}
                  disabled={!optLabel.trim() || busyKey === "opt-add"}
                  onClick={() =>
                    void run("opt-add", async () => {
                      await consoleApi.createCatalogOption({
                        type: optType,
                        label: optLabel.trim(),
                        hex: optType === "COLOR" ? optHex : undefined,
                      });
                      setOptLabel("");
                    })
                  }
                >
                  Add
                </Button>
              </div>
              <ul className="mt-4 divide-y divide-line border border-line">
                {filteredOptions.map((o, idx) => (
                  <li
                    key={o.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
                  >
                    <div className="flex items-center gap-2">
                      {o.hex && (
                        <span
                          className="h-3.5 w-3.5 rounded-full border border-line"
                          style={{ background: o.hex }}
                        />
                      )}
                      <span className="font-medium">{o.label}</span>
                      <SoftBadge tone={o.active ? "olive" : "neutral"}>
                        {o.active ? "On" : "Off"}
                      </SoftBadge>
                    </div>
                    <div className="flex items-center gap-1">
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={idx === 0 || busyKey === `opt-up-${o.id}`}
                        loading={busyKey === `opt-up-${o.id}`}
                        onClick={() => {
                          const prev = filteredOptions[idx - 1];
                          if (!prev) return;
                          void run(`opt-up-${o.id}`, async () => {
                            const a = o.sortOrder ?? idx;
                            const b = prev.sortOrder ?? idx - 1;
                            await consoleApi.updateCatalogOption(o.id, {
                              sortOrder: b,
                            });
                            await consoleApi.updateCatalogOption(prev.id, {
                              sortOrder: a,
                            });
                          }, "Order updated");
                        }}
                      >
                        ↑
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={
                          idx >= filteredOptions.length - 1 ||
                          busyKey === `opt-down-${o.id}`
                        }
                        loading={busyKey === `opt-down-${o.id}`}
                        onClick={() => {
                          const next = filteredOptions[idx + 1];
                          if (!next) return;
                          void run(`opt-down-${o.id}`, async () => {
                            const a = o.sortOrder ?? idx;
                            const b = next.sortOrder ?? idx + 1;
                            await consoleApi.updateCatalogOption(o.id, {
                              sortOrder: b,
                            });
                            await consoleApi.updateCatalogOption(next.id, {
                              sortOrder: a,
                            });
                          }, "Order updated");
                        }}
                      >
                        ↓
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        loading={busyKey === `opt-${o.id}`}
                        onClick={() =>
                          void run(`opt-${o.id}`, async () => {
                            await consoleApi.updateCatalogOption(o.id, {
                              active: !o.active,
                            });
                          })
                        }
                      >
                        {o.active ? "Disable" : "Enable"}
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            </Panel>
          )}

          {tab === "attributes" && (
            <Panel>
              <p className="mb-3 text-[11px] text-muted">
                Category stays navigation. Attributes power shop filters and PDP
                specs. Add options for SELECT / SWATCH types.
              </p>
              <div className="flex flex-wrap items-end gap-2">
                <label className="block min-w-[160px] flex-1">
                  <span className="text-xs font-medium text-muted">
                    New attribute
                  </span>
                  <input
                    className="field mt-1"
                    placeholder="e.g. Weave"
                    value={attrLabel}
                    onChange={(e) => setAttrLabel(e.target.value)}
                  />
                </label>
                <label className="block w-[140px]">
                  <span className="text-xs font-medium text-muted">
                    UI type
                  </span>
                  <ListSelect
                    className="mt-1 w-full"
                    value={attrUiType}
                    onChange={(v) =>
                      setAttrUiType(
                        v as NonNullable<AttributeDef["uiType"]>,
                      )
                    }
                    options={(
                      [
                        "TEXT",
                        "SELECT",
                        "MULTI_SELECT",
                        "SWATCH",
                        "BOOLEAN",
                      ] as const
                    ).map((t) => ({ value: t, label: t }))}
                  />
                </label>
                <label className="block w-[120px]">
                  <span className="text-xs font-medium text-muted">
                    Group
                  </span>
                  <input
                    className="field mt-1"
                    placeholder="Craft"
                    value={attrGroup}
                    onChange={(e) => setAttrGroup(e.target.value)}
                  />
                </label>
                <Button
                  size="sm"
                  loading={busyKey === "attr-add"}
                  disabled={!attrLabel.trim() || busyKey === "attr-add"}
                  onClick={() =>
                    void run("attr-add", async () => {
                      await consoleApi.createAttributeDef({
                        label: attrLabel.trim(),
                        uiType: attrUiType,
                        group: attrGroup.trim() || undefined,
                        multi:
                          attrUiType === "MULTI_SELECT" ||
                          attrUiType === "SWATCH" ||
                          attrUiType === "TEXT",
                      });
                      setAttrLabel("");
                      setAttrGroup("");
                    })
                  }
                >
                  Add
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  loading={busyKey === "attr-backfill"}
                  onClick={() =>
                    void run(
                      "attr-backfill",
                      async () => {
                        await consoleApi.backfillAttributes();
                      },
                      "Attributes backfilled",
                    )
                  }
                >
                  Backfill from fabric/color
                </Button>
              </div>
              <ul className="mt-4 space-y-3">
                {attrDefs.map((d) => {
                  const open = expandedAttrId === d.id;
                  return (
                    <li
                      key={d.id}
                      className="border border-line bg-cream/30 text-xs"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2 px-3 py-2">
                        <div>
                          <p className="font-medium">{d.label}</p>
                          <p className="text-[10px] text-muted">
                            {d.key} · {d.uiType || "MULTI_SELECT"}
                            {d.group ? ` · ${d.group}` : ""}
                          </p>
                        </div>
                        <div className="flex flex-wrap gap-1">
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() =>
                              setExpandedAttrId(open ? null : d.id)
                            }
                          >
                            {open ? "Hide" : "Edit"}
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            loading={busyKey === `attr-${d.id}`}
                            onClick={() =>
                              void run(`attr-${d.id}`, async () => {
                                await consoleApi.updateAttributeDef(d.id, {
                                  active: !d.active,
                                });
                              })
                            }
                          >
                            {d.active ? "Disable" : "Enable"}
                          </Button>
                        </div>
                      </div>
                      {open && (
                        <div className="space-y-3 border-t border-line px-3 py-3">
                          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                            <label className="block">
                              <span className="text-[10px] uppercase text-muted">
                                Label
                              </span>
                              <input
                                className="field mt-1"
                                defaultValue={d.label}
                                onBlur={(e) => {
                                  const label = e.target.value.trim();
                                  if (!label || label === d.label) return;
                                  void run(`attr-lbl-${d.id}`, async () => {
                                    await consoleApi.updateAttributeDef(d.id, {
                                      label,
                                    });
                                  });
                                }}
                              />
                            </label>
                            <label className="block">
                              <span className="text-[10px] uppercase text-muted">
                                UI type
                              </span>
                              <ListSelect
                                className="mt-1 w-full"
                                value={d.uiType || "MULTI_SELECT"}
                                onChange={(v) =>
                                  void run(`attr-ui-${d.id}`, async () => {
                                    await consoleApi.updateAttributeDef(d.id, {
                                      uiType: v as AttributeDef["uiType"],
                                    });
                                  })
                                }
                                options={(
                                  [
                                    "TEXT",
                                    "SELECT",
                                    "MULTI_SELECT",
                                    "SWATCH",
                                    "BOOLEAN",
                                  ] as const
                                ).map((t) => ({ value: t, label: t }))}
                              />
                            </label>
                            <label className="block">
                              <span className="text-[10px] uppercase text-muted">
                                Group
                              </span>
                              <input
                                className="field mt-1"
                                defaultValue={d.group || ""}
                                placeholder="Craft / Fit / Look"
                                onBlur={(e) => {
                                  const group = e.target.value.trim() || null;
                                  if (group === (d.group || null)) return;
                                  void run(`attr-grp-${d.id}`, async () => {
                                    await consoleApi.updateAttributeDef(d.id, {
                                      group,
                                    });
                                  });
                                }}
                              />
                            </label>
                          </div>
                          <div className="flex flex-wrap gap-3 text-[11px]">
                            {(
                              [
                                ["filterable", "Filterable"],
                                ["facetable", "Facetable"],
                                ["primaryFacet", "Primary facet"],
                                ["showOnPdp", "Show on PDP"],
                                ["showOnCard", "Show on card"],
                                ["multi", "Multi-value"],
                              ] as const
                            ).map(([key, label]) => (
                              <label
                                key={key}
                                className="inline-flex items-center gap-1.5"
                              >
                                <input
                                  type="checkbox"
                                  checked={Boolean(d[key] ?? (key === "multi" ? d.multi : true))}
                                  onChange={(e) =>
                                    void run(
                                      `attr-flag-${key}-${d.id}`,
                                      async () => {
                                        await consoleApi.updateAttributeDef(
                                          d.id,
                                          { [key]: e.target.checked },
                                        );
                                      },
                                    )
                                  }
                                />
                                {label}
                              </label>
                            ))}
                          </div>
                          {d.uiType !== "TEXT" && d.uiType !== "BOOLEAN" && (
                            <div>
                              <p className="mb-2 text-xs font-medium text-muted">
                                Options
                              </p>
                              <ul className="mb-2 max-h-48 divide-y divide-line overflow-y-auto border border-line">
                                {(d.options || []).map((o) => (
                                  <li
                                    key={o.id}
                                    className="flex items-center justify-between gap-2 px-2 py-1.5"
                                  >
                                    <span className="flex items-center gap-2">
                                      {o.hex && (
                                        <span
                                          className="inline-block h-3 w-3 rounded-full border border-line"
                                          style={{ background: o.hex }}
                                        />
                                      )}
                                      {o.label}
                                      <span className="text-muted">
                                        ({o.value})
                                      </span>
                                    </span>
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      onClick={() =>
                                        void run(
                                          `aopt-${o.id}`,
                                          async () => {
                                            await consoleApi.updateAttributeOption(
                                              o.id,
                                              { active: !o.active },
                                            );
                                          },
                                        )
                                      }
                                    >
                                      {o.active ? "Disable" : "Enable"}
                                    </Button>
                                  </li>
                                ))}
                              </ul>
                              <div className="flex flex-wrap items-end gap-2">
                                <input
                                  className="field max-w-[160px]"
                                  placeholder="Option label"
                                  value={
                                    expandedAttrId === d.id
                                      ? optDraft.label
                                      : ""
                                  }
                                  onChange={(e) =>
                                    setOptDraft((s) => ({
                                      ...s,
                                      label: e.target.value,
                                    }))
                                  }
                                />
                                {d.uiType === "SWATCH" && (
                                  <input
                                    className="field w-24"
                                    type="color"
                                    value={optDraft.hex}
                                    onChange={(e) =>
                                      setOptDraft((s) => ({
                                        ...s,
                                        hex: e.target.value,
                                      }))
                                    }
                                  />
                                )}
                                <Button
                                  size="sm"
                                  disabled={!optDraft.label.trim()}
                                  loading={busyKey === `aopt-add-${d.id}`}
                                  onClick={() =>
                                    void run(`aopt-add-${d.id}`, async () => {
                                      await consoleApi.createAttributeOption({
                                        definitionId: d.id,
                                        label: optDraft.label.trim(),
                                        hex:
                                          d.uiType === "SWATCH"
                                            ? optDraft.hex
                                            : undefined,
                                      });
                                      setOptDraft({
                                        label: "",
                                        hex: "#9E4638",
                                      });
                                    })
                                  }
                                >
                                  Add option
                                </Button>
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </Panel>
          )}

          {tab === "measure-fields" && (
            <Panel>
              <p className="mb-3 text-[11px] text-muted">
                These columns appear on product measurement charts (bust, waist,
                custom…).
              </p>
              <div className="flex flex-wrap items-end gap-2">
                <label className="block min-w-[180px] flex-1">
                  <span className="text-xs font-medium text-muted">
                    New field
                  </span>
                  <input
                    className="field mt-1"
                    placeholder="e.g. Across chest"
                    value={fieldLabel}
                    onChange={(e) => setFieldLabel(e.target.value)}
                  />
                </label>
                <Button
                  size="sm"
                  loading={busyKey === "mf-add"}
                  disabled={!fieldLabel.trim() || busyKey === "mf-add"}
                  onClick={() =>
                    void run("mf-add", async () => {
                      await consoleApi.createMeasurementField({
                        label: fieldLabel.trim(),
                      });
                      setFieldLabel("");
                    })
                  }
                >
                  Add
                </Button>
              </div>
              <ul className="mt-4 divide-y divide-line border border-line">
                {measureFields.map((f) => (
                  <li
                    key={f.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                  >
                    <div>
                      <p className="font-medium">{f.label}</p>
                      <p className="text-[10px] text-muted">{f.key}</p>
                    </div>
                    <Button
                      size="sm"
                      variant="ghost"
                      loading={busyKey === `mf-${f.id}`}
                      onClick={() =>
                        void run(`mf-${f.id}`, async () => {
                          await consoleApi.updateMeasurementField(f.id, {
                            active: !f.active,
                          });
                        })
                      }
                    >
                      {f.active ? "Disable" : "Enable"}
                    </Button>
                  </li>
                ))}
              </ul>
            </Panel>
          )}

          {tab === "size-charts" && (
            <Panel className="overflow-hidden">
              <p className="mb-4 text-[11px] leading-relaxed text-muted">
                Start empty — add sizes one by one (M, XL, XXXL…) with
                measurements. Each custom size is also saved under Taxonomy →
                SIZE for product variants. Charts are optional on products.
              </p>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                <label className="block min-w-0 flex-1">
                  <span className="text-xs font-medium text-muted">
                    Chart name
                  </span>
                  <input
                    className="field mt-1"
                    value={chartName}
                    onChange={(e) => setChartName(e.target.value)}
                    placeholder="Default size chart"
                  />
                </label>
                <div className="shrink-0">
                  <span className="mb-1 block text-xs font-medium text-muted">
                    Unit
                  </span>
                  <SegmentedControl
                    value={chartUnit}
                    onChange={(v) => setChartUnit(v as "cm" | "in")}
                    options={[
                      { value: "cm", label: "cm" },
                      { value: "in", label: "in" },
                    ]}
                  />
                </div>
                <Button
                  className="shrink-0"
                  loading={busyKey === "sc-add"}
                  disabled={!chartName.trim() || busyKey === "sc-add"}
                  onClick={() =>
                    void run("sc-add", async () => {
                      await consoleApi.createSizeChart({
                        name: chartName.trim(),
                        unit: chartUnit,
                        valuesJson: {},
                      });
                      setChartName("");
                    })
                  }
                >
                  Add chart
                </Button>
              </div>
              <div className="mt-5 space-y-4">
                {charts.map((c) => (
                  <SizeChartEditor
                    key={c.id}
                    chart={c}
                    availableSizes={sizeLabels}
                    fields={measureFields.filter((f) => f.active)}
                    saveBusy={busyKey === `sc-save-${c.id}`}
                    toggleBusy={busyKey === `sc-toggle-${c.id}`}
                    onSave={(patch) =>
                      void run(`sc-save-${c.id}`, async () => {
                        await consoleApi.updateSizeChart(c.id, patch);
                      })
                    }
                    onToggle={() =>
                      void run(`sc-toggle-${c.id}`, async () => {
                        await consoleApi.updateSizeChart(c.id, {
                          active: !c.active,
                        });
                      })
                    }
                    onEnsureSizeLabel={(label) =>
                      void run(`size-opt-${label}`, async () => {
                        const exists = options.some(
                          (o) =>
                            o.type === "SIZE" &&
                            o.label.toLowerCase() === label.toLowerCase(),
                        );
                        if (!exists) {
                          await consoleApi.createCatalogOption({
                            type: "SIZE",
                            label,
                          });
                        }
                      })
                    }
                  />
                ))}
                {charts.length === 0 && (
                  <p className="text-xs text-muted">
                    No charts yet — add one above, or open this page once so the
                    default chart seeds.
                  </p>
                )}
              </div>
            </Panel>
          )}
        </>
      )}
    </RequireRole>
  );
}

type ChartValues = Record<string, Record<string, string>>;

function SizeChartEditor({
  chart,
  availableSizes,
  fields,
  saveBusy,
  toggleBusy,
  onSave,
  onToggle,
  onEnsureSizeLabel,
}: {
  chart: SizeChartPreset;
  availableSizes: string[];
  fields: MeasurementFieldDef[];
  saveBusy: boolean;
  toggleBusy: boolean;
  onSave: (patch: {
    name?: string;
    unit?: string;
    valuesJson?: unknown;
  }) => void;
  onToggle: () => void;
  onEnsureSizeLabel: (label: string) => void;
}) {
  const [name, setName] = useState(chart.name);
  const [unit, setUnit] = useState<"cm" | "in">(
    chart.unit === "in" ? "in" : "cm",
  );
  const [values, setValues] = useState<ChartValues>(
    (chart.valuesJson as ChartValues) || {},
  );
  const [addSize, setAddSize] = useState("");

  useEffect(() => {
    setName(chart.name);
    setUnit(chart.unit === "in" ? "in" : "cm");
    setValues((chart.valuesJson as ChartValues) || {});
  }, [chart]);

  const rowSizes = useMemo(() => {
    const keys = Object.keys(values || {});
    const ordered = availableSizes.filter((s) => keys.includes(s));
    const extras = keys.filter((k) => !availableSizes.includes(k));
    return [...ordered, ...extras];
  }, [values, availableSizes]);

  const quickAddSizes = useMemo(
    () =>
      availableSizes.filter(
        (s) => !rowSizes.some((r) => r.toLowerCase() === s.toLowerCase()),
      ),
    [availableSizes, rowSizes],
  );

  function blankRow(): Record<string, string> {
    const blank: Record<string, string> = {};
    for (const f of fields) blank[f.key] = "";
    return blank;
  }

  function addSizeRow(labelRaw: string) {
    const label = labelRaw.trim();
    if (!label) return;
    if (rowSizes.some((s) => s.toLowerCase() === label.toLowerCase())) {
      setAddSize("");
      return;
    }
    setValues((prev) => ({
      ...prev,
      [label]: prev[label] || blankRow(),
    }));
    onEnsureSizeLabel(label);
    setAddSize("");
  }

  function renameSize(from: string, toRaw: string) {
    const to = toRaw.trim();
    if (!to || to === from) return;
    if (
      rowSizes.some(
        (s) => s !== from && s.toLowerCase() === to.toLowerCase(),
      )
    ) {
      return;
    }
    setValues((prev) => {
      const next: ChartValues = {};
      for (const [k, v] of Object.entries(prev)) {
        next[k === from ? to : k] = v;
      }
      return next;
    });
    onEnsureSizeLabel(to);
  }

  function removeSize(size: string) {
    setValues((prev) => {
      const next = { ...prev };
      delete next[size];
      return next;
    });
  }

  return (
    <div className="glass-panel overflow-hidden !rounded-2xl !shadow-none">
      <div className="flex flex-col gap-3 border-b border-line/70 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-3">
          <input
            className="field min-w-[10rem] max-w-xs flex-1"
            value={name}
            onChange={(e) => setName(e.target.value)}
            aria-label="Chart name"
          />
          <SegmentedControl
            value={unit}
            onChange={(v) => setUnit(v as "cm" | "in")}
            options={[
              { value: "cm", label: "cm" },
              { value: "in", label: "in" },
            ]}
          />
          <SoftBadge tone={chart.active ? "olive" : "neutral"}>
            {chart.active ? "On" : "Off"}
          </SoftBadge>
        </div>
        <div className="row-actions shrink-0">
          <Button
            size="sm"
            variant="secondary"
            loading={saveBusy}
            disabled={toggleBusy}
            onClick={() => onSave({ name, unit, valuesJson: values })}
          >
            Save
          </Button>
          <Button
            size="sm"
            variant="ghost"
            loading={toggleBusy}
            disabled={saveBusy}
            onClick={onToggle}
          >
            {chart.active ? "Disable" : "Enable"}
          </Button>
        </div>
      </div>

      <div className="overflow-x-auto px-2 py-2">
        <table className="console-table text-[11px]">
          <thead>
            <tr>
              <th>Size</th>
              {fields.map((f) => (
                <th key={f.key}>{f.label}</th>
              ))}
              <th className="w-12" />
            </tr>
          </thead>
          <tbody>
            {rowSizes.map((size) => (
              <tr key={size}>
                <td>
                  <input
                    className="field !h-8 min-w-[4.5rem] uppercase"
                    defaultValue={size}
                    aria-label={`Rename size ${size}`}
                    onBlur={(e) => renameSize(size, e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        (e.target as HTMLInputElement).blur();
                      }
                    }}
                  />
                </td>
                {fields.map((f) => (
                  <td key={f.key}>
                    <input
                      className="field !h-8"
                      value={values[size]?.[f.key] || ""}
                      onChange={(e) => {
                        const v = e.target.value;
                        setValues((prev) => ({
                          ...prev,
                          [size]: { ...(prev[size] || {}), [f.key]: v },
                        }));
                      }}
                    />
                  </td>
                ))}
                <td>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`Remove ${size}`}
                    onClick={() => removeSize(size)}
                  >
                    −
                  </Button>
                </td>
              </tr>
            ))}
            {rowSizes.length === 0 && (
              <tr>
                <td
                  colSpan={Math.max(fields.length + 2, 2)}
                  className="!py-8 text-center text-muted"
                >
                  No sizes yet — add a size below, then enter measurements.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="space-y-3 border-t border-line/70 px-4 py-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <label className="block min-w-0 flex-1">
            <span className="text-xs font-medium text-muted">Add size</span>
            <input
              className="field mt-1 uppercase"
              placeholder="M, XL, XXXL…"
              value={addSize}
              onChange={(e) => setAddSize(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addSizeRow(addSize);
                }
              }}
            />
          </label>
          <Button
            size="sm"
            variant="secondary"
            className="shrink-0"
            disabled={!addSize.trim()}
            onClick={() => addSizeRow(addSize)}
          >
            Add size row
          </Button>
        </div>
        {quickAddSizes.length > 0 && (
          <div>
            <p className="mb-1.5 text-[10px] font-medium uppercase tracking-[0.12em] text-muted">
              From taxonomy SIZE
            </p>
            <div className="flex flex-wrap gap-1.5">
              {quickAddSizes.map((s) => (
                <button
                  key={s}
                  type="button"
                  className="rounded-lg border border-line bg-panel-2/50 px-2.5 py-1 text-[11px] font-medium text-ink transition hover:bg-panel-2"
                  onClick={() => addSizeRow(s)}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
        <p className="text-[11px] text-muted">
          New labels also appear under Taxonomy → SIZE for product variants.
          Removing a row here does not delete the global SIZE option.
        </p>
      </div>
    </div>
  );
}
