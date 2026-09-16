"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { InboxAlertRow } from "@/components/inbox/inbox-row";
import { inboxNowChips } from "@/components/inbox/inbox-now";
import { InboxNowChips } from "@/components/inbox/inbox-now-chips";
import { isSameLocalDay } from "@/components/inbox/relative-time";
import { RequireRole } from "@/components/require-role";
import {
  Button,
  EmptyState,
  PageHeader,
  Panel,
  PanelHeader,
  SoftBadge,
  Tabs,
} from "@/components/ui-kit";
import { consoleApi, type OpsAlertItem } from "@/lib/api";
import { usePollingResource } from "@/hooks/use-polling-resource";
import {
  OPS_ALERT_CATEGORY_LABEL,
  OPS_ALERT_FEED_CATEGORIES,
  type OpsAlertCategory,
} from "@/lib/ops-alert-catalog";

const PAGE_SIZE = 30;

export default function InboxPage() {
  return (
    <RequireRole roles="staff">
      <InboxView />
    </RequireRole>
  );
}

function InboxView() {
  const router = useRouter();
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [category, setCategory] = useState<OpsAlertCategory | "">("");
  const [items, setItems] = useState<OpsAlertItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);
  const [nowItems, setNowItems] = useState(inboxNowChips(null, null));
  const sentinelRef = useRef<HTMLDivElement>(null);
  const nextCursorRef = useRef<string | null>(null);
  const loadingMoreRef = useRef(false);
  const fetchGen = useRef(0);

  useEffect(() => {
    nextCursorRef.current = nextCursor;
  }, [nextCursor]);

  const loadPage = useCallback(
    async (cursor?: string | null, replace = false) => {
      const gen = fetchGen.current;
      const res = await consoleApi.listAlerts({
        cursor: cursor || undefined,
        take: PAGE_SIZE,
        unread: unreadOnly || undefined,
        category: category || undefined,
      });
      if (gen !== fetchGen.current) return;
      setItems((prev) => (replace ? res.items : [...prev, ...res.items]));
      setNextCursor(res.nextCursor);
      setUnreadCount(res.unreadCount);
    },
    [unreadOnly, category],
  );

  useEffect(() => {
    fetchGen.current += 1;
    loadingMoreRef.current = false;
    nextCursorRef.current = null;
    let cancelled = false;
    setLoading(true);
    setItems([]);
    setNextCursor(null);
    (async () => {
      try {
        const [dash, counts] = await Promise.all([
          consoleApi.dashboard().catch(() => null),
          consoleApi.orderCounts().catch(() => null),
        ]);
        await loadPage(undefined, true);
        if (cancelled) return;
        setNowItems(inboxNowChips(dash, counts));
      } catch {
        /* ignore */
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [loadPage]);

  usePollingResource(
    async () => {
      const [dash, counts] = await Promise.all([
        consoleApi.dashboard().catch(() => null),
        consoleApi.orderCounts().catch(() => null),
      ]);
      setNowItems(inboxNowChips(dash, counts));
      await loadPage(undefined, true);
    },
    { intervalMs: 15_000, immediate: false },
  );

  const loadMore = useCallback(async () => {
    const cursor = nextCursorRef.current;
    if (!cursor || loadingMoreRef.current) return;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    try {
      await loadPage(cursor, false);
    } catch {
      /* ignore */
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [loadPage]);

  useEffect(() => {
    if (loading) return;
    const el = sentinelRef.current;
    if (!el || !nextCursor) return;
    const root =
      el.closest(".console-scroll") instanceof HTMLElement
        ? el.closest(".console-scroll")
        : null;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) void loadMore();
      },
      { root, rootMargin: "160px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [nextCursor, loadMore, items.length, loading]);

  async function openAlert(alert: OpsAlertItem, opts: { navigate: boolean }) {
    if (!alert.readAt) {
      try {
        await consoleApi.markAlertRead(alert.id);
        setItems((prev) =>
          prev.map((row) =>
            row.id === alert.id ? { ...row, readAt: new Date().toISOString() } : row,
          ),
        );
        setUnreadCount((n) => Math.max(0, n - 1));
      } catch {
        /* still navigate */
      }
    }
    if (opts.navigate) router.push(alert.href || "/");
  }

  async function markAllRead() {
    setMarkingAll(true);
    try {
      await consoleApi.markAllAlertsRead();
      setUnreadCount(0);
      if (unreadOnly) {
        setItems([]);
        setNextCursor(null);
      } else {
        const now = new Date().toISOString();
        setItems((prev) => prev.map((row) => ({ ...row, readAt: row.readAt || now })));
      }
    } catch {
      /* ignore */
    } finally {
      setMarkingAll(false);
    }
  }

  const today = items.filter((a) => isSameLocalDay(a.createdAt));
  const earlier = items.filter((a) => !isSameLocalDay(a.createdAt));

  return (
    <div className="space-y-4">
      <PageHeader
        title="Inbox"
        description="Operational alerts. Live queues sit under Now; unread is stored alerts only."
        actions={
          <Button
            variant="secondary"
            size="sm"
            disabled={markingAll || unreadCount === 0}
            onClick={() => void markAllRead()}
          >
            Mark all read
          </Button>
        }
      />

      <div className="flex flex-wrap items-center gap-3">
        <Tabs
          options={[
            { value: "all", label: "All" },
            { value: "unread", label: `Unread${unreadCount ? ` (${unreadCount})` : ""}` },
          ]}
          value={unreadOnly ? "unread" : "all"}
          onChange={(v) => setUnreadOnly(v === "unread")}
        />
        <div className="flex flex-wrap gap-1.5">
          <CategoryChip
            active={!category}
            onClick={() => setCategory("")}
            label="All"
          />
          {OPS_ALERT_FEED_CATEGORIES.map((id) => (
            <CategoryChip
              key={id}
              active={category === id}
              onClick={() => setCategory(id)}
              label={OPS_ALERT_CATEGORY_LABEL[id]}
            />
          ))}
        </div>
        {unreadCount > 0 ? (
          <SoftBadge tone="gold">{unreadCount} unread</SoftBadge>
        ) : null}
      </div>

      {nowItems.length > 0 ? (
        <Panel>
          <PanelHeader title="Now" description="Live queues — not stored as inbox rows." />
          <InboxNowChips items={nowItems} />
        </Panel>
      ) : null}

      <Panel flush>
        {loading ? (
          <p className="px-4 py-8 text-sm text-muted">Loading inbox…</p>
        ) : items.length === 0 ? (
          <EmptyState
            title={unreadOnly ? "No unread alerts" : "Inbox is clear"}
            description="New warn and error alerts will toast in the header as they arrive."
          />
        ) : (
          <div>
            {today.length > 0 ? (
              <FeedGroup title="Today">
                {today.map((a) => (
                  <InboxAlertRow key={a.id} alert={a} onOpen={openAlert} />
                ))}
              </FeedGroup>
            ) : null}
            {earlier.length > 0 ? (
              <FeedGroup title="Earlier">
                {earlier.map((a) => (
                  <InboxAlertRow key={a.id} alert={a} onOpen={openAlert} />
                ))}
              </FeedGroup>
            ) : null}
            <div ref={sentinelRef} className="h-8" />
            {loadingMore ? (
              <p className="px-4 pb-4 text-xs text-muted">Loading more…</p>
            ) : null}
          </div>
        )}
      </Panel>
    </div>
  );
}

function FeedGroup({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="border-b border-line/70 last:border-0">
      <p className="px-4 pt-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted">
        {title}
      </p>
      <div className="px-1.5 pb-2">{children}</div>
    </section>
  );
}

function CategoryChip({
  active,
  label,
  onClick,
}: {
  active: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
        active
          ? "border-ink bg-ink text-white"
          : "border-line bg-surface-solid text-ink-soft hover:text-ink"
      }`}
    >
      {label}
    </button>
  );
}
