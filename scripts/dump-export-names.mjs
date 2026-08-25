import fs from "fs";

const kit = fs.readFileSync("console-ui/src/components/ui-kit.tsx", "utf8");
const exportBlock = kit.match(/export \{\n([\s\S]*?)\n\}/)?.[1] || "";
console.log("ui-kit named exports:\n", exportBlock);

const master = fs.readFileSync("console-ui/src/app/master-data/page.tsx", "utf8");
const masterImport = master.match(/import \{\n([\s\S]*?)\n\} from "@\/components\/ui-kit";/)?.[1];
console.log("master-data ui-kit import:\n", masterImport);
