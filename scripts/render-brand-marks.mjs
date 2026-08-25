/**
 * Delegate to console-ui renderer (uses real YYEKAH monogram, not geometric Y).
 * Run: node scripts/render-brand-marks.mjs
 */
import { spawnSync } from "child_process";
import path from "path";
import { fileURLToPath } from "url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const script = path.join(root, "console-ui", "scripts", "render-brand-marks.mjs");
const r = spawnSync(process.execPath, [script], {
  cwd: path.join(root, "console-ui"),
  stdio: "inherit",
});
process.exit(r.status ?? 1);
