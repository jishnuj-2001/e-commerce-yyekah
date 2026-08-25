import fs from "fs";

const t = fs.readFileSync("console-ui/src/components/console-shell.tsx", "utf8");
const imports = t.match(/import \{[\s\S]*?\} from "@\/components\/icons";/)?.[0] || "";
console.log(imports);
console.log("--- has IconCommerce", t.includes("IconCommerce"), "IconBusiness", t.includes("IconBusiness"));
console.log("--- toast", t.includes("useToast"), t.includes("firstPoll"));
console.log("--- NAV Fulfilment", t.includes("Fulfilment"), "Access", t.includes('href: "/access"'));
console.log("--- Production", t.includes("Production"));
console.log("--- canPermission", t.includes("canPermission"));
