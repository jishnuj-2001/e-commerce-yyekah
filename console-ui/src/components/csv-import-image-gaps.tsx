"use client";

import { useRef, useState } from "react";
import { ImageCropModal } from "@/components/image-crop-modal";
import { Thumb } from "@/components/thumb";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui-kit";
import { consoleApi } from "@/lib/api";

export type CsvImageGap = { id: string; name: string; slug: string };
export type CsvRowError = { row: number; message: string };

async function uploadCroppedBlob(slug: string, blob: Blob): Promise<string> {
  const presign = await consoleApi.presignMedia({
    contentType: "image/jpeg",
    folder: `products/${slug}`,
    filename: `crop-${Date.now()}.jpg`,
  });
  if (presign.mock || !presign.uploadUrl) {
    throw new Error(
      presign.message ||
        "S3 not configured — set MEDIA_BUCKET to upload product images.",
    );
  }
  const put = await fetch(presign.uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": "image/jpeg" },
    body: blob,
  });
  if (!put.ok) throw new Error(`Upload failed (${put.status})`);
  return presign.publicUrl;
}

export function CsvImportImageGaps({
  products,
  errors,
  onDismiss,
  onProductFilled,
}: {
  products: CsvImageGap[];
  errors: CsvRowError[];
  onDismiss: () => void;
  onProductFilled: (id: string, imageUrl: string) => void;
}) {
  const toast = useToast();
  const [cropping, setCropping] = useState<CsvImageGap | null>(null);
  const [filled, setFilled] = useState<
    Record<string, { url: string; count: number }>
  >({});
  const [skipped, setSkipped] = useState<Set<string>>(() => new Set());
  const uploadedUrls = useRef<string[]>([]);

  function markFilled(id: string, urls: string[]) {
    if (!urls.length) return;
    setFilled((prev) => ({
      ...prev,
      [id]: { url: urls[0], count: urls.length },
    }));
    onProductFilled(id, urls[0]);
  }

  async function persistUrls(product: CsvImageGap, urls: string[]) {
    await consoleApi.setImages(
      product.id,
      urls.map((url, i) => ({
        url,
        alt: product.name,
        sortOrder: i,
      })),
    );
  }

  const stillOpen = products.filter(
    (p) => !filled[p.id] && !skipped.has(p.id),
  );

  return (
    <div className="space-y-3 border border-line bg-[rgba(148,163,184,0.06)] p-3">
      <div>
        <p className="text-[11px] font-medium uppercase tracking-wide text-muted">
          After import
        </p>
        <p className="mt-1 text-[12px] leading-relaxed text-ink">
          {products.length
            ? `${products.length} product(s) have no images. Add photos now, or skip — you can save the collection either way.`
            : "Import finished."}
        </p>
      </div>

      {errors.length ? (
        <div className="space-y-1">
          <p className="text-[11px] font-medium text-ink">Row errors</p>
          <ul className="max-h-28 space-y-0.5 overflow-y-auto text-[11px] leading-relaxed text-muted">
            {errors.map((e) => (
              <li key={`${e.row}-${e.message}`}>
                Row {e.row}: {e.message}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {products.length ? (
        <ul className="space-y-2">
          {products.map((p) => {
            const done = filled[p.id];
            const isSkipped = skipped.has(p.id);
            return (
              <li
                key={p.id}
                className="flex items-center gap-2 border border-line bg-white px-2 py-1.5"
              >
                <Thumb src={done?.url} alt={p.name} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] text-ink">{p.name}</p>
                  <p className="text-[11px] text-muted">
                    {done
                      ? `${done.count} photo${done.count === 1 ? "" : "s"}`
                      : isSkipped
                        ? "Skipped"
                        : "No images"}
                  </p>
                </div>
                {!done && !isSkipped ? (
                  <div className="flex shrink-0 gap-1">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        uploadedUrls.current = [];
                        setCropping(p);
                      }}
                    >
                      Add photos
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        setSkipped((prev) => new Set(prev).add(p.id))
                      }
                    >
                      Skip
                    </Button>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}

      <div className="flex flex-wrap gap-1.5">
        <Button size="sm" variant="secondary" onClick={onDismiss}>
          {stillOpen.length ? "Done" : "Close"}
        </Button>
        {stillOpen.length ? (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setSkipped((prev) => {
                const next = new Set(prev);
                for (const p of stillOpen) next.add(p.id);
                return next;
              });
              onDismiss();
            }}
          >
            Skip all
          </Button>
        ) : null}
      </div>

      {cropping ? (
        <ImageCropModal
          defaultAspectId="3-4"
          onCancel={() => {
            if (uploadedUrls.current.length) {
              markFilled(cropping.id, uploadedUrls.current);
            }
            setCropping(null);
          }}
          onComplete={() => {
            if (uploadedUrls.current.length) {
              markFilled(cropping.id, uploadedUrls.current);
            }
          }}
          onCropped={async (blob) => {
            try {
              const url = await uploadCroppedBlob(cropping.slug, blob);
              const next = [...uploadedUrls.current, url];
              await persistUrls(cropping, next);
              uploadedUrls.current = next;
            } catch (e) {
              toast.error((e as Error).message);
              throw e;
            }
          }}
        />
      ) : null}
    </div>
  );
}
