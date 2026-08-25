/**
 * Favicon marks only: transparent outside, console/shop silhouette,
 * single brand Y (logo-y-single.png) — not the double-y monogram.
 *
 * Run from console-ui: node scripts/render-brand-marks.mjs
 */
import sharp from "sharp";
import { writeFile, unlink } from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";
import toIco from "to-ico";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const consoleRoot = path.resolve(__dirname, "..");
const storeRoot = path.resolve(consoleRoot, "..", "storefront-ui");
const yPath = path.join(consoleRoot, "public", "brand", "logo-y-single.png");

async function singleYGlyph() {
  const { data, info } = await sharp(yPath)
    .ensureAlpha()
    .resize(480, 480, {
      fit: "contain",
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    })
    .raw()
    .toBuffer({ resolveWithObject: true });

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const a = data[i + 3];
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    // Generated asset is white-on-black (no alpha) — keep bright glyph only
    if (a < 12 || lum < 80) {
      data[i] = 0;
      data[i + 1] = 0;
      data[i + 2] = 0;
      data[i + 3] = 0;
    } else {
      data[i] = 255;
      data[i + 1] = 255;
      data[i + 2] = 255;
      data[i + 3] = Math.min(255, Math.round(((lum - 80) / 140) * a));
    }
  }

  return sharp(data, {
    raw: { width: info.width, height: info.height, channels: 4 },
  })
    .png()
    .trim()
    .toBuffer();
}

async function tintGlyph(glyphPng, rgb) {
  const { data, info } = await sharp(glyphPng)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 8) continue;
    data[i] = rgb[0];
    data[i + 1] = rgb[1];
    data[i + 2] = rgb[2];
  }

  return sharp(data, {
    raw: { width: info.width, height: info.height, channels: 4 },
  })
    .png()
    .toBuffer();
}

const consoleFrameSvg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512" fill="none">
  <rect x="56" y="80" width="400" height="352" rx="36" fill="#2563EB"/>
  <rect x="56" y="80" width="400" height="68" rx="36" fill="#1E40AF"/>
  <rect x="56" y="114" width="400" height="34" fill="#1E40AF"/>
  <circle cx="108" cy="114" r="13" fill="#93C5FD"/>
  <circle cx="152" cy="114" r="13" fill="#BFDBFE"/>
  <circle cx="196" cy="114" r="13" fill="#DBEAFE"/>
</svg>`;

const storeFrameSvg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512" fill="none">
  <path d="M48 176 L96 80 L416 80 L464 176 Z" fill="#C45C3E"/>
  <rect x="64" y="176" width="384" height="28" fill="#A84A32"/>
  <rect x="80" y="204" width="352" height="268" rx="16" fill="#FFFFFF" stroke="#C45C3E" stroke-width="16"/>
</svg>`;

async function composeMark(frameSvg, yGlyph, rgb, maxW, bodyTop, bodyH) {
  const frame = await sharp(Buffer.from(frameSvg)).ensureAlpha().png().toBuffer();
  const tinted = await tintGlyph(yGlyph, rgb);
  const fitted = await sharp(tinted)
    .resize({
      width: maxW,
      height: Math.round(bodyH * 0.88),
      fit: "inside",
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    })
    .png()
    .toBuffer();
  const meta = await sharp(fitted).metadata();
  const gw = meta.width ?? maxW;
  const gh = meta.height ?? maxW;
  const left = Math.round((512 - gw) / 2);
  const top = Math.round(bodyTop + (bodyH - gh) / 2);

  const composed = await sharp(frame)
    .composite([{ input: fitted, top, left }])
    .png()
    .toBuffer();

  return sharp(composed).trim({ threshold: 0 }).png().toBuffer();
}

async function writeTrimmed(buf, file) {
  await sharp(buf).png().toFile(file);
  const m = await sharp(file).metadata();
  console.log("wrote", file, `${m.width}x${m.height}`);
}

async function writeFaviconSquare(buf, file, size) {
  const meta = await sharp(buf).metadata();
  const w = meta.width ?? size;
  const h = meta.height ?? size;
  const side = Math.max(w, h);
  await sharp(buf)
    .extend({
      top: Math.floor((side - h) / 2),
      bottom: Math.ceil((side - h) / 2),
      left: Math.floor((side - w) / 2),
      right: Math.ceil((side - w) / 2),
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    })
    .resize(size, size)
    .png()
    .toFile(file);
  console.log("wrote", file, size);
}

async function writeIco(pngPath, icoPath) {
  const png = await sharp(pngPath).resize(32, 32).png().toBuffer();
  await writeFile(icoPath, await toIco([png]));
  console.log("wrote", icoPath);
}

const yGlyph = await singleYGlyph();
const consoleMark = await composeMark(
  consoleFrameSvg,
  yGlyph,
  [255, 255, 255],
  240,
  168,
  240,
);
const storeMark = await composeMark(
  storeFrameSvg,
  yGlyph,
  [15, 23, 42],
  220,
  220,
  230,
);

const consoleBrand = path.join(consoleRoot, "public", "brand");
const storeBrand = path.join(storeRoot, "public", "brand");

await writeTrimmed(consoleMark, path.join(consoleBrand, "mark-console.png"));
await writeFaviconSquare(consoleMark, path.join(consoleBrand, "favicon.png"), 180);
await writeFaviconSquare(consoleMark, path.join(consoleBrand, "favicon-32.png"), 32);
await writeFaviconSquare(
  consoleMark,
  path.join(consoleBrand, "apple-touch-icon.png"),
  180,
);
await writeFaviconSquare(
  consoleMark,
  path.join(consoleRoot, "src", "app", "icon.png"),
  192,
);

await writeTrimmed(storeMark, path.join(storeBrand, "mark-store.png"));
await writeFaviconSquare(storeMark, path.join(storeBrand, "favicon.png"), 180);
await writeFaviconSquare(storeMark, path.join(storeBrand, "favicon-32.png"), 32);
await writeFaviconSquare(
  storeMark,
  path.join(storeBrand, "apple-touch-icon.png"),
  180,
);
await writeFaviconSquare(storeMark, path.join(storeRoot, "app", "icon.png"), 192);

await writeIco(
  path.join(consoleBrand, "favicon-32.png"),
  path.join(consoleRoot, "src", "app", "favicon.ico"),
);
await writeIco(
  path.join(storeBrand, "favicon-32.png"),
  path.join(storeRoot, "app", "favicon.ico"),
);

for (const p of [
  path.join(consoleBrand, "mark-console.svg"),
  path.join(storeBrand, "mark-store.svg"),
]) {
  try {
    await unlink(p);
  } catch {
    /* ignore */
  }
}

console.log("done");
