import fs from "fs";

const t = fs.readFileSync("console-ui/src/app/master-data/page.tsx", "utf8");
const lines = t.split(/\n/);
lines.forEach((l, i) => {
  if (l.includes("load(") || l.includes("loadTab(") || l.includes("<Tabs")) {
    console.log(String(i + 1).padStart(4), l.trim());
  }
});
