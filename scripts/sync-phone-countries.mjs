/**
 * Verifies console-ui and storefront-ui phone-countries.ts stay in sync.
 * Run: node scripts/sync-phone-countries.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const files = [
  "console-ui/src/lib/phone-countries.ts",
  "storefront-ui/lib/phone-countries.ts",
];

function extractCountries(src) {
  const m = src.match(
    /export const PHONE_COUNTRIES: PhoneCountry\[\] = (\[[\s\S]*?\]);/,
  );
  if (!m) throw new Error("PHONE_COUNTRIES block not found");
  return m[1].replace(/\s+/g, " ").trim();
}

const blocks = files.map((rel) => {
  const full = path.join(root, rel);
  const src = fs.readFileSync(full, "utf8");
  return { rel, block: extractCountries(src) };
});

const [a, b] = blocks;
if (a.block !== b.block) {
  console.error("PHONE_COUNTRIES mismatch:");
  console.error(`  ${a.rel}`);
  console.error(`  ${b.rel}`);
  process.exit(1);
}

console.log("phone-countries.ts lists match across console and storefront.");
