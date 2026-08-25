import fs from "fs";

function write(rel, content) {
  fs.writeFileSync(rel, content);
  console.log("wrote", rel);
}
function read(rel) {
  return fs.readFileSync(rel, "utf8");
}

// --- Catalog ---
{
  const rel = "console-ui/src/app/catalog/page.tsx";
  let t = read(rel);

  t = t.replace(
    `variants: [{ size: "Free Size", sku: "", onHand: "5" }],`,
    `variants: [{ size: "Free Size", sku: "", onHand: "0" }],`,
  );
  t = t.replace(
    `{ size: "S", sku: "", onHand: "2" },
                        { size: "M", sku: "", onHand: "3" },
                        { size: "L", sku: "", onHand: "2" },`,
    `{ size: "S", sku: "", onHand: "0" },
                        { size: "M", sku: "", onHand: "0" },
                        { size: "L", sku: "", onHand: "0" },`,
  );

  // Remove paste URL UI if present
  t = t.replace(
    /<input[\s\S]*?placeholder="Paste image URL"[\s\S]*?\/>\s*<Button[\s\S]*?>[\s\S]*?Add URL[\s\S]*?<\/Button>/,
    "",
  );

  // Wrap On hand field
  if (!t.includes("Stock is set in Inventory after create")) {
    const i = t.indexOf('<Field label="On hand">');
    if (i >= 0) {
      const end = t.indexOf("</Field>", i) + "</Field>".length;
      const block = t.slice(i, end);
      t =
        t.slice(0, i) +
        `{editingId ? (
                    ${block}
                  ) : (
                    <p className="text-[11px] text-muted">
                      Stock starts at 0 — adjust in Inventory after create.
                    </p>
                  )}` +
        t.slice(end);
    }
  }

  // Force 0 on create in payloads (both create & update paths that send variants)
  // Prefer editingId-aware mapping near save handlers
  t = t.replace(
    /onHand: Number\(v\.onHand\) \|\| 0,/g,
    "onHand: editingId ? Number(v.onHand) || 0 : 0,",
  );

  write(rel, t);
}

// --- Crop ---
{
  const rel = "console-ui/src/components/image-crop-modal.tsx";
  let t = read(rel);
  t = t.replace(
    "bg-ink/55 p-4 backdrop-blur-[2px]",
    "bg-ink/75 p-4 backdrop-blur-[3px]",
  );
  t = t.replace(
    "relative w-full max-w-lg border border-line bg-surface p-5 shadow-2xl",
    "relative w-full max-w-lg overflow-hidden rounded-lg border border-white/10 bg-surface p-5 shadow-2xl ring-1 ring-ink/10",
  );
  t = t.replace(
    "relative mt-4 h-80 w-full overflow-hidden bg-ink/10",
    "relative mt-4 h-80 w-full overflow-hidden rounded-md bg-ink/90",
  );
  t = t.replace(
    '{total > 1 && index + 1 < total ? "Crop & next" : "Use crop"}',
    '{total > 1 && index + 1 < total ? "Crop" : "Done"}',
  );
  t = t.replace(
    `{src && total > 1 && (
            <Button
              variant="ghost"
              size="sm"
              onClick={skip}
              disabled={busy}
            >
              Skip
            </Button>
          )}`,
    `{src ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={skip}
              disabled={busy}
            >
              Skip
            </Button>
          ) : null}`,
  );
  write(rel, t);
}

// --- Master data per-tab ---
{
  const rel = "console-ui/src/app/master-data/page.tsx";
  let t = read(rel);

  // Insert loadTab after load()
  if (!t.includes("async function loadTab")) {
    const marker = `  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);`;
    const loadTab = `
  async function loadTab(tabKey: string, silent = true) {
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
  }

`;
    if (!t.includes(marker)) throw new Error("master-data useEffect marker missing");
    t = t.replace(marker, loadTab + marker);
  }

  // After mutations, refetch only active tab
  t = t.replace(/await load\(true\)/g, "await loadTab(tab, true)");
  t = t.replace(/void load\(true\)/g, "void loadTab(tab, true)");

  // Prefer Tabs over SegmentedControl if present
  if (t.includes("SegmentedControl") && !t.includes("<Tabs")) {
    if (!t.includes("Tabs,")) {
      t = t.replace(
        /import \{([^}]+)\} from "@\/components\/ui-kit";/,
        (m, inner) => {
          if (inner.includes("Tabs")) return m;
          return `import {${inner}, Tabs} from "@/components/ui-kit";`;
        },
      );
    }
    // Replace SegmentedControl usage with Tabs if props compatible
    t = t.replace(
      /<SegmentedControl([\s\S]*?)\/>/,
      `<Tabs$1/>`,
    );
    t = t.replace(
      /<SegmentedControl([\s\S]*?)>([\s\S]*?)<\/SegmentedControl>/,
      `<Tabs$1>$2</Tabs>`,
    );
  }

  write(rel, t);
}

// --- Login Environment ---
{
  const rel = "console-ui/src/app/login/page.tsx";
  let t = read(rel);
  if (!t.includes("Environment ·")) {
    const idx = t.lastIndexOf("      </div>\n    </div>\n  );\n}");
    if (idx > 0) {
      t =
        t.slice(0, idx) +
        `        <p className="mt-6 text-center text-[11px] text-muted">
          Environment · {authMode === "cognito" ? "Production" : "Development"}
        </p>
` +
        t.slice(idx);
      write(rel, t);
    } else {
      // softer: before final return close
      const j = t.lastIndexOf("</form>");
      if (j > 0) {
        t =
          t.slice(0, j + "</form>".length) +
          `
        <p className="mt-6 text-center text-[11px] text-muted">
          Environment · {authMode === "cognito" ? "Production" : "Development"}
        </p>` +
          t.slice(j + "</form>".length);
        write(rel, t);
      } else {
        console.warn("login footer anchor missing");
      }
    }
  }
}

// Access / Audit permission props
for (const [rel, perm] of [
  ["console-ui/src/app/access/page.tsx", "iam"],
  ["console-ui/src/app/audit/page.tsx", "audit"],
]) {
  let t = read(rel);
  if (!t.includes(`permission="${perm}"`)) {
    t = t.replace(
      `<RequireRole roles={["OWNER", "ADMIN"]}>`,
      `<RequireRole roles={["OWNER", "ADMIN"]} permission="${perm}">`,
    );
    write(rel, t);
  }
}

console.log("catalog/master/crop/login done");
