import fs from "fs";

const rel = "console-ui/src/app/master-data/page.tsx";
let t = fs.readFileSync(rel, "utf8");

// Fix loadTab keys to match actual tab values
const oldLoadTab = `  async function loadTab(tabKey: string, silent = true) {
    try {
      if (!silent) setLoading(true);
      if (tabKey === "options") {
        setOptions(await consoleApi.listCatalogOptions(undefined, true));
      } else if (tabKey === "attributes") {
        setAttrDefs(await consoleApi.listAttributeDefs(true));
      } else if (tabKey === "measurements") {
        setMeasureFields(await consoleApi.listMeasurementFields(true));
      } else if (tabKey === "charts" || tabKey === "sizeCharts") {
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
  }`;

const newLoadTab = `  async function loadTab(tabKey: string, silent = true) {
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
  }`;

if (t.includes(oldLoadTab)) {
  t = t.replace(oldLoadTab, newLoadTab);
} else if (t.includes("async function loadTab")) {
  // replace body via regex from function start to next blank-line before useEffect
  t = t.replace(
    /async function loadTab\(tabKey: string, silent = true\) \{[\s\S]*?\n  \}\n/,
    newLoadTab + "\n",
  );
}

// Ensure mutation reloads use loadTab(tab)
t = t.replace(/await load\(true\)/g, "await loadTab(tab, true)");
t = t.replace(/void load\(true\)/g, "void loadTab(tab, true)");

// If Tabs was half-converted and broken, restore SegmentedControl if Tabs has wrong props
// Check for broken <Tabs ... /> self-closing with Segmented props
if (t.includes("<Tabs") && t.includes("SegmentedControl")) {
  // leave both if intentional — prefer replacing remaining SegmentedControl usages
}

// Convert remaining SegmentedControl for tabs to Tabs component with matching API
// SegmentedControl typically: options, value, onChange
if (t.includes("SegmentedControl")) {
  if (!/\bTabs\b/.test(t.match(/import \{([^}]+)\} from "@\/components\/ui-kit";/)?.[0] || "")) {
    t = t.replace(
      /import \{([^}]+)\} from "@\/components\/ui-kit";/,
      (m, inner) => {
        if (inner.includes("Tabs")) return m;
        return `import { ${inner.trim().replace(/,$/, "")}, Tabs } from "@/components/ui-kit";`;
      },
    );
  }
  t = t.replace(/SegmentedControl/g, "Tabs");
}

fs.writeFileSync(rel, t);
console.log("master-data loadTab keys fixed");
console.log("loadTab calls", (t.match(/loadTab\(/g) || []).length);
console.log("Segmented", t.includes("SegmentedControl"), "Tabs usage", (t.match(/<Tabs/g) || []).length);
