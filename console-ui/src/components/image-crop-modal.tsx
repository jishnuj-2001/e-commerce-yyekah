"use client";

import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Cropper, { Area } from "react-easy-crop";
import "react-easy-crop/react-easy-crop.css";
import { Button } from "@/components/ui-kit";

const ASPECT = 3 / 4;

async function cropToBlob(
  imageSrc: string,
  crop: Area,
  maxEdge = 1600,
): Promise<Blob> {
  const image = await createImage(imageSrc);
  const canvas = document.createElement("canvas");
  let { width, height } = crop;
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  width = Math.round(width * scale);
  height = Math.round(height * scale);
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unsupported");
  ctx.drawImage(
    image,
    crop.x,
    crop.y,
    crop.width,
    crop.height,
    0,
    0,
    width,
    height,
  );
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("Crop failed"))),
      "image/jpeg",
      0.9,
    );
  });
}

function createImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.addEventListener("load", () => resolve(img));
    img.addEventListener("error", reject);
    img.crossOrigin = "anonymous";
    img.src = url;
  });
}

type Props = {
  /** Called for each cropped image in the queue. */
  onCropped: (blob: Blob) => void | Promise<void>;
  onCancel: () => void;
  onComplete?: () => void;
};

export function ImageCropModal({ onCropped, onCancel, onComplete }: Props) {
  const [mounted, setMounted] = useState(false);
  const [queue, setQueue] = useState<string[]>([]);
  const [index, setIndex] = useState(0);
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [area, setArea] = useState<Area | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    return () => {
      queue.forEach((url) => URL.revokeObjectURL(url));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const src = queue[index] ?? null;
  const total = queue.length;

  const onFiles = (files: FileList | null) => {
    if (!files?.length) return;
    const urls = Array.from(files)
      .filter((f) => f.type.startsWith("image/"))
      .map((f) => URL.createObjectURL(f));
    if (!urls.length) return;
    setQueue(urls);
    setIndex(0);
    setCrop({ x: 0, y: 0 });
    setZoom(1);
    setArea(null);
  };

  const onCropComplete = useCallback((_: Area, pixels: Area) => {
    setArea(pixels);
  }, []);

  async function confirm() {
    if (!src || !area) return;
    setBusy(true);
    try {
      const blob = await cropToBlob(src, area);
      await onCropped(blob);
      URL.revokeObjectURL(src);
      if (index + 1 >= queue.length) {
        onComplete?.();
        onCancel();
      } else {
        setIndex((i) => i + 1);
        setCrop({ x: 0, y: 0 });
        setZoom(1);
        setArea(null);
      }
    } finally {
      setBusy(false);
    }
  }

  function skip() {
    if (!src) return;
    URL.revokeObjectURL(src);
    if (index + 1 >= queue.length) {
      onComplete?.();
      onCancel();
    } else {
      setIndex((i) => i + 1);
      setCrop({ x: 0, y: 0 });
      setZoom(1);
      setArea(null);
    }
  }

  if (!mounted) return null;

  return createPortal(
    <div className="fixed inset-0 z-[300] flex items-center justify-center bg-ink/75 p-4 backdrop-blur-[3px]">
      <div className="relative w-full max-w-lg overflow-hidden rounded-lg border border-white/10 bg-surface p-5 shadow-2xl ring-1 ring-ink/10">
        <h3 className="text-lg font-semibold text-ink">
          Crop image · 3:4
          {total > 0 ? (
            <span className="ml-2 font-sans text-xs uppercase tracking-wider text-muted">
              {index + 1} / {total}
            </span>
          ) : null}
        </h3>

        {!src ? (
          <label className="mt-4 flex cursor-pointer flex-col items-center border border-dashed border-line px-4 py-12 text-xs text-muted transition hover:border-terracotta hover:text-ink">
            <span className="font-medium uppercase tracking-wider">
              Select photos
            </span>
            <span className="mt-1 text-[11px]">
              Multi-select — crop each one in turn
            </span>
            <input
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => onFiles(e.target.files)}
            />
          </label>
        ) : (
          <>
            <div className="relative mt-4 h-80 w-full overflow-hidden rounded-md bg-ink/90">
              <Cropper
                image={src}
                crop={crop}
                zoom={zoom}
                aspect={ASPECT}
                onCropChange={setCrop}
                onZoomChange={setZoom}
                onCropComplete={onCropComplete}
              />
            </div>
            <label className="mt-3 block text-xs font-medium text-muted">
              Zoom
            </label>
            <input
              type="range"
              min={1}
              max={3}
              step={0.05}
              value={zoom}
              onChange={(e) => setZoom(Number(e.target.value))}
              className="w-full"
            />
          </>
        )}

        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <Button variant="ghost" size="sm" onClick={onCancel} disabled={busy}>
            Cancel
          </Button>
          {src ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={skip}
              disabled={busy}
            >
              Skip
            </Button>
          ) : null}
          <Button
            size="sm"
            loading={busy}
            disabled={!src || !area}
            onClick={() => void confirm()}
          >
            {total > 1 && index + 1 < total ? "Crop" : "Done"}
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

