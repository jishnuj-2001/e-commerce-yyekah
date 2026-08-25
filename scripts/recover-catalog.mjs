import fs from "fs";

const p =
  "C:/Users/nandu/.cursor/projects/c-Users-nandu-OneDrive-Documents-yyekah-phase-1-e-commerce-yyekah/agent-transcripts/398edc6c-075f-4d46-9019-2248286ff102/398edc6c-075f-4d46-9019-2248286ff102.jsonl";
const lines = fs.readFileSync(p, "utf8").split(/\n/);
let best = "";
for (const line of lines) {
  if (!line.includes('title=\\"Basics\\"') && !line.includes('title="Basics"'))
    continue;
  // Prefer Write tool payloads that include catalog page
  if (!line.includes("catalog/page.tsx") && !line.includes("Variants")) continue;
  if (line.length > best.length) best = line;
}
console.log("best len", best.length);
if (!best) {
  // broader
  for (const line of lines) {
    if (line.includes("Paste image URL") && line.includes("On hand") && line.length > best.length) {
      best = line;
    }
  }
  console.log("fallback len", best.length);
}
if (!best) process.exit(1);
const out = "scripts/_catalog-recovery.json";
fs.writeFileSync(out, best);
console.log("wrote", out);

// Try extract new_string from Write/StrReplace
const markers = ['"new_string":"', '"contents":"'];
for (const m of markers) {
  const i = best.indexOf(m);
  if (i < 0) continue;
  console.log("found marker", m, "at", i);
}
