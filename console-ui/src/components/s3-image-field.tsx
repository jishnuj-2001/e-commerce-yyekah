"use client";

import { useRef, useState } from "react";
import { Button, FieldLabel } from "@/components/ui-kit";
import { consoleApi } from "@/lib/api";
import { useToast } from "@/components/toast";

import { cropImageFileToRatio } from "@/lib/crop-image";

/**
 * Upload-only image field — no URL paste. Stores returned S3 public URL.
 */
export function S3ImageField({
  label,
  value,
  folder = "collections",
  onChange,
  hint = "Upload to S3 — URLs are filled automatically.",
  cropRatio,
}: {
  label: string;
  value: string;
  folder?: string;
  onChange: (url: string) => void;
  hint?: string;
  /** If set, center-crop to this width:height before upload (e.g. [3, 4]). */
  cropRatio?: [number, number];
}) {
  const toast = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  async function upload(file: File) {
    setBusy(true);
    try {
      let toSend = file;
      if (cropRatio) {
        toSend = await cropImageFileToRatio(file, cropRatio[0], cropRatio[1]);
      }
      const contentType = toSend.type || "image/jpeg";
      const presign = await consoleApi.presignMedia({
        contentType,
        folder,
        filename: toSend.name || `upload-${Date.now()}.jpg`,
      });
      if (presign.mock || !presign.uploadUrl) {
        throw new Error(
          presign.message ||
            "S3 not configured — set MEDIA_BUCKET to upload images.",
        );
      }
      const put = await fetch(presign.uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": contentType },
        body: toSend,
      });
      if (!put.ok) throw new Error(`Upload failed (${put.status})`);
      onChange(presign.publicUrl);
      toast.success("Image uploaded");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <div className="block">
      <FieldLabel>{label}</FieldLabel>
      {value ? (
        <div className="mt-2 flex items-start gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={value}
            alt=""
            className="h-24 w-18 object-cover border border-line bg-[var(--paper-deep)]"
          />
          <div className="flex flex-col gap-2">
            <Button
              size="sm"
              variant="secondary"
              loading={busy}
              onClick={() => inputRef.current?.click()}
            >
              Replace
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() => onChange("")}
            >
              Remove
            </Button>
          </div>
        </div>
      ) : (
        <div className="mt-2">
          <Button
            size="sm"
            variant="secondary"
            loading={busy}
            onClick={() => inputRef.current?.click()}
          >
            Upload image
          </Button>
        </div>
      )}
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void upload(file);
        }}
      />
      <p className="mt-1.5 text-[11px] text-muted">{hint}</p>
    </div>
  );
}
