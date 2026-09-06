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

const FOLDERS = [
  { id: "products", label: "Products", prefix: "products/" },
  { id: "collections", label: "Collections", prefix: "collections/" },
  { id: "models", label: "Models", prefix: "models/" },
  { id: "brand", label: "Brand", prefix: "brand/" },
  { id: "site", label: "Site", prefix: "site/" },
  { id: "reviews", label: "Reviews", prefix: "reviews/" },
] as const;

type FolderId = (typeof FOLDERS)[number]["id"];

function isVideoKey(key: string, url: string) {
  const src = `${key} ${url}`.toLowerCase();
  return /\.(mp4|webm|m4v)(\?|$)/.test(src) || src.includes("video/");
}

export default function MediaPage() {
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [folderId, setFolderId] = useState<FolderId>("products");
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<MediaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [mock, setMock] = useState(false);
  const [mockMessage, setMockMessage] = useState<string | null>(null);

  const folder = FOLDERS.find((f) => f.id === folderId) ?? FOLDERS[0];

  async function load(silent = false, prefix = folder.prefix) {
    if (!silent) setLoading(true);
    try {
      const res = await consoleApi.listMedia({ prefix, limit: 200 });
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
    void load(false, folder.prefix);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [folderId]);

  async function uploadFile(file: File) {
    setUploading(true);
    try {
      const presign = await consoleApi.presignMedia({
        contentType: file.type || "application/octet-stream",
        folder: folder.id,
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
      await load(true, folder.prefix);
      toast.success("Uploaded");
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

  const q = query.trim().toLowerCase();
  const visible = q
    ? items.filter(
        (item) =>
          item.key.toLowerCase().includes(q) ||
          item.url.toLowerCase().includes(q),
      )
    : items;

  return (
    <RequireRole roles={["OWNER", "ADMIN"]}>
      <PageHeader
        title="Media library"
        description="Catalog stills and loops on the public CDN. Invoices stay off this page."
        actions={
          <div className="flex items-center gap-2">
            {mock && <SoftBadge tone="neutral">Mock / local</SoftBadge>}
            <input
              ref={fileRef}
              type="file"
              accept="image/*,video/mp4,video/webm"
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
              Upload
            </Button>
          </div>
        }
      />

      {mockMessage && (
        <p className="mb-3 text-xs text-muted">{mockMessage}</p>
      )}

      <Panel flush className="overflow-hidden">
        <div className="sticky top-0 z-[1] border-b border-line bg-[var(--paper-deep)]/95 backdrop-blur-sm">
          <div className="flex flex-wrap items-center gap-1.5 px-3 py-2">
            {FOLDERS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFolderId(f.id)}
                className={`border px-2.5 py-1 text-[11px] font-medium ${
                  folderId === f.id
                    ? "border-ink bg-ink text-white"
                    : "border-line bg-white text-ink"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-3 py-2">
            <p className="text-xs text-muted">
              Prefix <code className="font-mono">{folder.prefix}</code>
            </p>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter by key"
              className="h-8 w-full max-w-xs border border-line bg-white px-2 text-xs text-ink outline-none focus:border-ink sm:w-56"
            />
          </div>
        </div>
        {loading ? (
          <div className="p-4">
            <MediaGridSkeleton />
          </div>
        ) : visible.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title={items.length === 0 ? "Nothing here yet" : "No matches"}
              description={
                items.length === 0
                  ? `Nothing under ${folder.prefix} — upload a still or mp4.`
                  : "Try a different key filter."
              }
              action={
                items.length === 0 ? (
                  <Button
                    size="sm"
                    loading={uploading}
                    onClick={() => fileRef.current?.click()}
                  >
                    Upload
                  </Button>
                ) : undefined
              }
            />
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 p-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
            {visible.map((item) => {
              const video = isVideoKey(item.key, item.url);
              return (
                <div
                  key={item.key}
                  className="group overflow-hidden rounded-[10px] border border-line bg-surface"
                >
                  <div className="relative aspect-[3/4] bg-[var(--paper-deep)]">
                    {video ? (
                      <div className="flex h-full w-full items-center justify-center text-[11px] uppercase tracking-[0.16em] text-muted">
                        Video
                      </div>
                    ) : (
                      <Image
                        src={item.url}
                        alt=""
                        fill
                        className="object-cover"
                        sizes="(max-width: 768px) 50vw, 160px"
                        unoptimized
                      />
                    )}
                  </div>
                  <div className="space-y-1 border-t border-line p-2">
                    <p
                      className="truncate font-mono text-[10px] text-muted"
                      title={item.key}
                    >
                      {item.key.replace(folder.prefix, "")}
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
              );
            })}
          </div>
        )}
      </Panel>
    </RequireRole>
  );
}
