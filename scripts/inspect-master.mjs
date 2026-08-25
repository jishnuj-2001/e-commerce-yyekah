import fs from "fs";

fs.readFileSync; // keep
import("./patch-selects-toast.mjs").catch(() => {
  // run via spawn below if needed
});

const t = fs.readFileSync("console-ui/src/app/master-data/page.tsx", "utf8");
const i = t.indexOf("loadTab");
console.log(t.slice(i, i + 900));
console.log("--- tab values ---");
const re = /value:\s*["']([\w-]+)["']/g;
let m;
const s = new Set();
while ((m = re.exec(t))) s.add(m[1]);
console.log([...s]);
console.log("Segmented", t.indexOf("SegmentedControl"), "Tabs", t.indexOf("<Tabs"));
console.log("await loadTab", (t.match(/loadTab\(/g) || []).length);
console.log("await load(", (t.match(/load\(/g) || []).length);
