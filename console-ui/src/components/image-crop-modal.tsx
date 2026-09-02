"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Cropper, { Area } from "react-easy-crop";
import "react-easy-crop/react-easy-crop.css";
import { Button } from "@/components/ui-kit";

/** Portrait ratios used on PDP + Meta / Instagram placements */
const ASPECT_PRESETS = [
  { id: "3-4", label: "3:4 Product", aspect: 3 / 4, hint: "Storefront PDP" },
  { id: "4-5", label: "4:5 Feed", aspect: 4 / 5, hint: "Instagram portrait" },
  { id: "1-1", label: "1:1 Square", aspect: 1, hint: "Feed / carousel" },
  { id: "9-16", label: "9:16 Story", aspect: 9 / 16, hint: "Stories / Reels" },
] as const;

type AspectId = (typeof ASPECT_PRESETS)[number]["id"];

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
  /** Only when at least one image was saved via Crop/Done */
  onComplete?: () => void;
  /** Initial / locked aspect preset */
  defaultAspectId?: AspectId;
  /** Hide aspect picker and lock to defaultAspectId */
  lockAspect?: boolean;
};

export function ImageCropModal({
  onCropped,
  onCancel,
  onComplete,
  defaultAspectId = "3-4",
  lockAspect = false,
}: Props) {
  const [mounted, setMounted] = useState(false);
  const [queue, setQueue] = useState<string[]>([]);
  const [index, setIndex] = useState(0);
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [area, setArea] = useState<Area | null>(null);
  const [busy, setBusy] = useState(false);
  const [aspectId, setAspectId] = useState<AspectId>(defaultAspectId);
  const savedCountRef = useRef(0);
  const aspect =
    ASPECT_PRESETS.find((p) => p.id === aspectId)?.aspect ?? 3 / 4;

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    return () => {
      queue.forEach((url) => URL.revokeObjectURL(url));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const src = queue[index] ?? null;
  const total = queue.length;
  const preset = ASPECT_PRESETS.find((p) => p.id === aspectId);

  const onFiles = (files: FileList | null) => {
    if (!files?.length) return;
    const urls = Array.from(files)
      .filter((f) => f.type.startsWith("image/"))
      .map((f) => URL.createObjectURL(f));
    if (!urls.length) return;
    savedCountRef.current = 0;
    setQueue(urls);
    setIndex(0);
    setCrop({ x: 0, y: 0 });
    setZoom(1);
    setArea(null);
    setAspectId(defaultAspectId);
  };

  const onCropComplete = useCallback((_: Area, pixels: Area) => {
    setArea(pixels);
  }, []);

  function resetCropper() {
    setCrop({ x: 0, y: 0 });
    setZoom(1);
    setArea(null);
  }

  function closeAll() {
    queue.forEach((url) => URL.revokeObjectURL(url));
    onCancel();
  }

  function finishIfSaved() {
    if (savedCountRef.current > 0) onComplete?.();
    closeAll();
  }

  async function confirm() {
    if (!src || !area) return;
    setBusy(true);
    try {
      const blob = await cropToBlob(src, area);
      await onCropped(blob);
      savedCountRef.current += 1;
      URL.revokeObjectURL(src);
      if (index + 1 >= queue.length) {
        finishIfSaved();
      } else {
        setIndex((i) => i + 1);
        resetCropper();
      }
    } finally {
      setBusy(false);
    }
  }

  function skip() {
    if (!src) return;
    URL.revokeObjectURL(src);
    if (index + 1 >= queue.length) {
      finishIfSaved();
    } else {
      setIndex((i) => i + 1);
      resetCropper();
    }
  }

  if (!mounted) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[300] flex items-end justify-center bg-ink/80 p-0 sm:items-center sm:p-4 sm:backdrop-blur-[3px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="crop-modal-title"
    >
      <div className="relative flex max-h-[96dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-xl border border-line bg-surface shadow-2xl sm:rounded-xl">
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-line px-4 py-3 sm:px-5">
          <div>
            <h3 id="crop-modal-title" className="text-base font-semibold text-ink">
              Crop photo
              {total > 0 ? (
                <span className="ml-2 font-sans text-[11px] font-normal uppercase tracking-wider text-muted">
                  {index + 1} / {total}
                </span>
              ) : null}
            </h3>
            <p className="mt-0.5 text-[11px] text-muted">
              {lockAspect
                ? "Square crop. Drag to reposition, pinch or slider to zoom."
                : "Portrait crop for PDP and social placements. Drag to reposition, pinch or slider to zoom."}
            </p>
          </div>
          <button
            type="button"
            onClick={closeAll}
            disabled={busy}
            className="shrink-0 px-1 py-0.5 text-lg leading-none text-muted transition hover:text-ink"
            aria-label="Cancel"
          >
            ×
          </button>
        </div>

        {!src ? (
          <label className="mx-4 my-6 flex cursor-pointer flex-col items-center border border-dashed border-line px-4 py-14 text-xs text-muted transition hover:border-[var(--accent)] hover:text-ink sm:mx-5">
            <span className="font-medium uppercase tracking-wider">
              Select photos
            </span>
            <span className="mt-1 text-[11px]">
              Multi-select — crop each in turn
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
            <div className="relative mx-4 mt-4 h-[min(52vh,420px)] overflow-hidden rounded-lg bg-ink sm:mx-5">
              <Cropper
                image={src}
                crop={crop}
                zoom={zoom}
                aspect={aspect}
                objectFit="contain"
                showGrid
                onCropChange={setCrop}
                onZoomChange={setZoom}
                onCropComplete={onCropComplete}
              />
              {preset ? (
                <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-ink/70 to-transparent px-3 pb-2 pt-8 text-center">
                  <p className="text-[10px] uppercase tracking-[0.16em] text-white/90">
                    {preset.label}
                    <span className="mx-1.5 text-white/40">·</span>
                    {preset.hint}
                  </p>
                </div>
              ) : null}
            </div>

            <div className="shrink-0 space-y-3 px-4 py-4 sm:px-5">
              {!lockAspect ? (
                <div>
                  <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted">
                    Aspect ratio
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {ASPECT_PRESETS.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        className={`rounded-full border px-2.5 py-1 text-[11px] transition ${
                          aspectId === p.id
                            ? "border-ink bg-ink text-white"
                            : "border-line text-muted hover:border-ink/30 hover:text-ink"
                        }`}
                        onClick={() => {
                          setAspectId(p.id);
                          resetCropper();
                        }}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}

              <div>
                <div className="mb-1 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-muted">
                  <span>Zoom</span>
                  <span className="tabular-nums normal-case">{zoom.toFixed(2)}×</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={3}
                  step={0.02}
                  value={zoom}
                  onChange={(e) => setZoom(Number(e.target.value))}
                  className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-line accent-ink [&::-moz-range-thumb]:h-3.5 [&::-moz-range-thumb]:w-3.5 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-ink [&::-webkit-slider-thumb]:h-3.5 [&::-webkit-slider-thumb]:w-3.5 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-ink"
                />
              </div>
            </div>
          </>
        )}

        <div className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-line px-4 py-3 sm:px-5">
          <Button variant="ghost" size="sm" onClick={closeAll} disabled={busy}>
            Cancel
          </Button>
          {src ? (
            <Button variant="ghost" size="sm" onClick={skip} disabled={busy}>
              Skip
            </Button>
          ) : null}
          <Button
            size="sm"
            loading={busy}
            disabled={!src || !area}
            onClick={() => void confirm()}
          >
            {total > 1 && index + 1 < total ? "Save & next" : "Done"}
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
