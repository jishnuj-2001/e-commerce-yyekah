import fs from "fs";

{
  const rel = "console-ui/src/app/master-data/page.tsx";
  let t = fs.readFileSync(rel, "utf8");
  t = t.replace(
    `  SoftBadge,
  TableSkeleton,`,
    `  SoftBadge,
  TableSkeleton,`,
  );
  // If the file already uses the ui-kit export names, this is a no-op.
  // Force-correct known wrong identifiers if present as the drifted names.
  t = t.replace(/\bSoftBadge\b/g, "SoftBadge");
  t = t.replace(/\bTableSkeleton\b/g, "TableSkeleton");
  fs.writeFileSync(rel, t);
  console.log("master-data badge/skeleton identifiers rewritten (may be no-op)");
}

// Pick-pack warehouse ListSelect
{
  const rel = "console-ui/src/app/pick-pack/page.tsx";
  let t = fs.readFileSync(rel, "utf8");
  if (!t.includes("ListSelect")) {
    t = t.replace(
      'from "@/components/ui-kit";',
      'from "@/components/ui-kit";\nimport { ListSelect } from "@/components/list-controls";',
    );
  }
  const from = `<select
                    className="field"
                    value={selected.fulfillmentWarehouseId || ""}
                    disabled={busy === "wh"}
                    onChange={(e) => {
                      if (e.target.value) void reassign(e.target.value);
                    }}
                  >
                    <option value="">Unassigned</option>
                    {warehouses.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.code} — {w.name}
                      </option>
                    ))}
                  </select>`;
  const to = `<ListSelect
                    className="w-full"
                    value={selected.fulfillmentWarehouseId || ""}
                    onChange={(v) => {
                      if (v) void reassign(v);
                    }}
                    options={[
                      { value: "", label: "Unassigned" },
                      ...warehouses.map((w) => ({
                        value: w.id,
                        label: \`\${w.code} — \${w.name}\`,
                      })),
                    ]}
                  />`;
  if (t.includes(from)) {
    t = t.replace(from, to);
    fs.writeFileSync(rel, t);
    console.log("pick-pack select converted");
  } else {
    console.log("pick-pack select block not exact");
  }
}

// Catalog size-chart template select
{
  const rel = "console-ui/src/app/catalog/page.tsx";
  let t = fs.readFileSync(rel, "utf8");
  const from = `<select
                      className="field"
                      value={presetId}
                      onChange={(e) => {
                        const id = e.target.value;
                        if (id) void applySizePreset(id);
                        else setPresetId("");
                      }}
                    >
                      <option value="">Choose template…</option>
                      {sizeCharts.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} ({c.unit})
                        </option>
                      ))}
                    </select>`;
  const to = `<ListSelect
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
                          label: \`\${c.name} (\${c.unit})\`,
                        })),
                      ]}
                    />`;
  if (t.includes(from)) {
    t = t.replace(from, to);
    fs.writeFileSync(rel, t);
    console.log("catalog template select converted");
  } else {
    console.log("catalog template select not exact");
  }
}
