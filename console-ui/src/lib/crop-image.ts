/** Center-crop an image file to a width:height ratio (e.g. 3/4) and return a JPEG File. */

export async function cropImageFileToRatio(
  file: File,
  ratioW: number,
  ratioH: number,
  maxWidth = 1800,
): Promise<File> {
  const bitmap = await createImageBitmap(file);
  const srcW = bitmap.width;
  const srcH = bitmap.height;
  const target = ratioW / ratioH;
  const src = srcW / srcH;
  let sx = 0;
  let sy = 0;
  let sw = srcW;
  let sh = srcH;
  if (src > target) {
    sw = Math.round(srcH * target);
    sx = Math.round((srcW - sw) / 2);
  } else if (src < target) {
    sh = Math.round(srcW / target);
    sy = Math.round((srcH - sh) / 2);
  }
  const outW = Math.min(maxWidth, sw);
  const outH = Math.round(outW / target);
  const canvas = document.createElement("canvas");
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    bitmap.close();
    throw new Error("Could not crop image");
  }
  ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, outW, outH);
  bitmap.close();
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("Crop encode failed"))),
      "image/jpeg",
      0.9,
    );
  });
  const base = file.name.replace(/\.[^.]+$/, "") || "crop";
  return new File([blob], `${base}-3x4.jpg`, { type: "image/jpeg" });
}
