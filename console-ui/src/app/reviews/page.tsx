"use client";

import { useCallback, useEffect, useState } from "react";
import { RequireRole } from "@/components/require-role";
import { ListSearch } from "@/components/list-controls";
import {
  Button,
  EmptyState,
  PageHeader,
  Panel,
  SoftBadge,
  TableSkeleton,
} from "@/components/ui-kit";
import { useToast } from "@/components/toast";
import { useConfirm } from "@/components/confirm-dialog";
import { consoleApi } from "@/lib/api";
import { formatDate } from "@/lib/mock-data";
import { Thumb } from "@/components/thumb";

type ReviewRow = {
  id: string;
  authorName: string;
  rating: number;
  title: string | null;
  body: string;
  hidden: boolean;
  createdAt: string;
  product: {
    id: string;
    name: string;
    slug: string;
    images?: { url: string; alt?: string | null }[];
  };
  images?: { id?: string; url: string; alt?: string | null }[];
};

export default function ReviewsPage() {
  const toast = useToast();
  const confirm = useConfirm();
  const [q, setQ] = useState("");
  const [qDebounced, setQDebounced] = useState("");
  const [items, setItems] = useState<ReviewRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    const t = window.setTimeout(() => setQDebounced(q.trim()), 250);
    return () => window.clearTimeout(t);
  }, [q]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await consoleApi.listReviews({
        q: qDebounced || undefined,
      });
      setItems(res.items);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [qDebounced, toast]);

  useEffect(() => {
    void load();
  }, [load]);

  async function toggleHidden(row: ReviewRow) {
    if (!row.hidden) {
      const ok = await confirm({
        title: "Hide this review?",
        description: `It will disappear from the storefront and stop counting toward ${row.product.name}’s rating.`,
        confirmLabel: "Hide",
        tone: "danger",
      });
      if (!ok) return;
    }
    setBusyId(row.id);
    try {
      await consoleApi.setReviewHidden(row.id, !row.hidden);
      await load();
      toast.success(row.hidden ? "Review visible again" : "Review hidden");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <RequireRole permission="reviews">
      <PageHeader
        eyebrow="Catalog"
        title="Reviews"
        description="Moderate product reviews. Hidden reviews disappear from the storefront and stop counting toward rating."
      />
      <Panel flush className="overflow-hidden">
        <div className="sticky top-0 z-[1] border-b border-line bg-[var(--paper-deep)]/95 backdrop-blur-sm">
          <div className="px-3 py-2">
            <ListSearch value={q} onChange={setQ} placeholder="Search reviews…" />
          </div>
        </div>
        {loading ? (
          <div className="p-4">
            <TableSkeleton rows={6} />
          </div>
        ) : items.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="No reviews yet"
              description="Customer reviews will appear here for moderation."
            />
          </div>
        ) : (
          <ul className="divide-y divide-line px-4">
            {items.map((row) => (
              <li
                key={row.id}
                className="flex flex-col gap-2 py-4 sm:flex-row sm:items-start sm:justify-between"
              >
                <Thumb
                  src={row.product.images?.[0]?.url}
                  alt=""
                  className="h-14 w-11"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-medium text-ink">{row.product.name}</p>
                    {row.hidden ? (
                      <SoftBadge tone="terracotta">Hidden</SoftBadge>
                    ) : (
                      <SoftBadge tone="olive">Live</SoftBadge>
                    )}
                    <span className="text-xs text-muted">
                      {row.rating}/5 · {formatDate(row.createdAt)}
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-ink-soft">
                    {row.authorName}
                    {row.title ? ` · ${row.title}` : ""}
                  </p>
                  <p className="mt-1 text-sm text-ink/80">{row.body}</p>
                  {row.images && row.images.length > 0 ? (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {row.images.map((img, i) => (
                        <a
                          key={img.id || `${row.id}-${i}`}
                          href={img.url}
                          target="_blank"
                          rel="noreferrer"
                          className="relative block h-12 w-12 overflow-hidden rounded border border-line bg-[rgba(148,163,184,0.12)]"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={img.url}
                            alt={img.alt || ""}
                            className="h-full w-full object-cover"
                          />
                        </a>
                      ))}
                    </div>
                  ) : null}
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  loading={busyId === row.id}
                  onClick={() => void toggleHidden(row)}
                >
                  {row.hidden ? "Show" : "Hide"}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </RequireRole>
  );
}
