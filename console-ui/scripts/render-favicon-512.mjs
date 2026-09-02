/**
 * Build favicon-512 variants from public/brand/favicon-512.png.
 * Storefront: ink mark as-is. Console: accent blue (#2563eb) mark.
 *
 * Run from console-ui: node scripts/render-favicon-512.mjs
 */
import sharp from "sharp";
import { copyFile } from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const consoleRoot = path.resolve(__dirname, "..");
const storeRoot = path.resolve(consoleRoot, "..", "storefront-ui");
const source = path.join(consoleRoot, "public", "brand", "favicon-512.png");
const consoleBrand = path.join(consoleRoot, "public", "brand");
const storeBrand = path.join(storeRoot, "public", "brand");

/** Console accent — matches --accent in globals.css */
const ACCENT = [37, 99, 235];

async function tintInkToAccent(input, output) {
  const { data, info } = await sharp(input)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const a = data[i + 3];
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    if (a < 8 || lum > 210) continue;
    data[i] = ACCENT[0];
    data[i + 1] = ACCENT[1];
    data[i + 2] = ACCENT[2];
  }

  await sharp(data, {
    raw: { width: info.width, height: info.height, channels: 4 },
  })
    .png()
    .toFile(output);
  console.log("wrote", output);
}

async function writeSize(input, output, size) {
  await sharp(input).resize(size, size).png().toFile(output);
  console.log("wrote", output, size);
}

await copyFile(source, path.join(storeBrand, "favicon-512.png"));
await copyFile(source, path.join(consoleBrand, "favicon-512.png"));

await tintInkToAccent(
  source,
  path.join(consoleBrand, "favicon-512-console.png"),
);

await writeSize(
  path.join(storeBrand, "favicon-512.png"),
  path.join(storeBrand, "favicon-32.png"),
  32,
);
await writeSize(
  path.join(consoleBrand, "favicon-512-console.png"),
  path.join(consoleBrand, "favicon-32.png"),
  32,
);

console.log("done");
