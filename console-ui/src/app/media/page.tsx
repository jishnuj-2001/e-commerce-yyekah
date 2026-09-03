"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { RequireRole } from "@/components/require-role";
import {
  Button,
  EmptyState,
  PageHeader,
  Panel,
  SoftBadge,
  MediaGridSkeleton,
} from "@/components/ui-kit";
import { useToast } from "@/components/toast";
import { consoleApi, type MediaItem } from "@/lib/api";
import { formatDate } from "@/lib/mock-data";

const PREFIX = "products/";

export default function MediaPage() {
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<MediaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [mock, setMock] = useState(false);
  const [mockMessage, setMockMessage] = useState<string | null>(null);

  async function load(silent = false) {
    if (!silent) setLoading(true);
    try {
      const res = await consoleApi.listMedia({ prefix: PREFIX, limit: 120 });
      setItems(res.items);
      setMock(!!res.mock);
      setMockMessage(res.message ?? null);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function uploadFile(file: File) {
    setUploading(true);
    try {
      const presign = await consoleApi.presignMedia({
        contentType: file.type || "application/octet-stream",
        folder: "products",
        filename: file.name,
      });
      if (presign.mock || !presign.uploadUrl) {
        throw new Error(
          presign.message ||
            "S3 not configured — paste an image URL in catalog instead.",
        );
      }
      const put = await fetch(presign.uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": file.type || "application/octet-stream" },
        body: file,
      });
      if (!put.ok) throw new Error(`Upload failed (${put.status})`);
      await load(true);
      toast.success("Image uploaded");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function copyUrl(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      toast.success("URL copied");
    } catch {
      toast.error("Could not copy URL");
    }
  }

  return (
    <RequireRole roles={["OWNER", "ADMIN"]}>
      <PageHeader
        title="Media library"
        description="Product images for catalog and storefront. Copy URLs into product editors."
        actions={
          <div className="flex items-center gap-2">
            {mock && (
              <SoftBadge tone="neutral">Mock / local</SoftBadge>
            )}
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void uploadFile(file);
              }}
            />
            <Button
              size="sm"
              loading={uploading}
              onClick={() => fileRef.current?.click()}
            >
              Upload image
            </Button>
          </div>
        }
      />

      {mockMessage && (
        <p className="mb-3 text-xs text-muted">{mockMessage}</p>
      )}

      <Panel flush className="overflow-hidden">
        <div className="sticky top-0 z-[1] border-b border-line bg-[var(--paper-deep)]/95 backdrop-blur-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
            <p className="text-xs text-muted">
              Library prefix <code className="font-mono">{PREFIX}</code>
            </p>
            <Button
              size="sm"
              variant="secondary"
              loading={uploading}
              onClick={() => fileRef.current?.click()}
            >
              Upload image
            </Button>
          </div>
        </div>
        {loading ? (
          <div className="p-4">
            <MediaGridSkeleton />
          </div>
        ) : items.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="No images yet"
              description={`Nothing under ${PREFIX} — upload one to get started.`}
              action={
                <Button
                  size="sm"
                  loading={uploading}
                  onClick={() => fileRef.current?.click()}
                >
                  Upload image
                </Button>
              }
            />
          </div>
        ) : (
            <div className="grid grid-cols-2 gap-3 p-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
              {items.map((item) => (
                <div
                  key={item.key}
                  className="group overflow-hidden rounded-[10px] border border-line bg-surface"
                >
                  <div className="relative aspect-[3/4] bg-[var(--paper-deep)]">
                    <Image
                      src={item.url}
                      alt=""
                      fill
                      className="object-cover"
                      sizes="(max-width: 768px) 50vw, 160px"
                      unoptimized
                    />
                  </div>
                  <div className="space-y-1 border-t border-line p-2">
                    <p
                      className="truncate font-mono text-[10px] text-muted"
                      title={item.key}
                    >
                      {item.key.replace(PREFIX, "")}
                    </p>
                    {item.lastModified && (
                      <p className="text-[10px] text-muted">
                        {formatDate(item.lastModified)}
                      </p>
                    )}
                    <Button
                      size="sm"
                      variant="secondary"
                      className="w-full"
                      onClick={() => void copyUrl(item.url)}
                    >
                      Copy URL
                    </Button>
                  </div>
                </div>
              ))}
            </div>
        )}
      </Panel>
    </RequireRole>
  );
}
