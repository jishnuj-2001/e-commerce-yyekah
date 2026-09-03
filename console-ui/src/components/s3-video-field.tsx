"use client";

import { useRef, useState } from "react";
import { Button, FieldLabel } from "@/components/ui-kit";
import { consoleApi } from "@/lib/api";
import { useToast } from "@/components/toast";
import { heroVideoHint, validateHeroVideoFile } from "@/lib/hero-video-constraints";

/**
 * Upload-only video field — mp4/webm via S3 presign, with hero specs enforced.
 */
export function S3VideoField({
  label,
  value,
  folder = "collections",
  onChange,
  hint,
  kind = "desktop",
}: {
  label: string;
  value: string;
  folder?: string;
  onChange: (url: string) => void;
  hint?: string;
  kind?: "desktop" | "mobile";
}) {
  const toast = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const resolvedHint = hint || heroVideoHint(kind);

  async function upload(file: File) {
    const err = await validateHeroVideoFile(file, kind);
    if (err) {
      toast.error(err);
      return;
    }
    setBusy(true);
    try {
      const contentType = file.type || "video/mp4";
      const presign = await consoleApi.presignMedia({
        contentType,
        folder,
        filename: file.name || `upload-${Date.now()}.mp4`,
      });
      if (presign.mock || !presign.uploadUrl) {
        throw new Error(
          presign.message ||
            "S3 not configured — set MEDIA_BUCKET to upload video.",
        );
      }
      const put = await fetch(presign.uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": contentType },
        body: file,
      });
      if (!put.ok) throw new Error(`Upload failed (${put.status})`);
      onChange(presign.publicUrl);
      toast.success("Video uploaded");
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
        <div className="mt-2 space-y-2">
          <video
            src={value}
            className="max-h-40 w-full max-w-xs rounded-[6px] border border-line bg-ink object-cover"
            muted
            playsInline
            controls
          />
          <div className="flex gap-2">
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
            Upload video
          </Button>
        </div>
      )}
      <input
        ref={inputRef}
        type="file"
        accept="video/mp4,video/webm"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void upload(file);
        }}
      />
      <p className="mt-1.5 text-[11px] text-muted">{resolvedHint}</p>
    </div>
  );
}
