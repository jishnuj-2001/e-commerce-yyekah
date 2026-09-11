"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/components/auth-provider";
import { IconBell } from "@/components/icons";
import { InboxAlertRow } from "@/components/inbox/inbox-row";
import { inboxNowChips } from "@/components/inbox/inbox-now";
import { InboxNowChips } from "@/components/inbox/inbox-now-chips";
import { Tooltip } from "@/components/tooltip";
import { useToast } from "@/components/toast";
import { consoleApi, type OpsAlertItem } from "@/lib/api";
import { isToastableSeverity, severityLabel } from "@/lib/ops-alert-catalog";
import { ROUTES } from "@/lib/routes";

const POLL_MS = 15_000;
const HEADER_UNREAD = 3;

export function InboxBell({
  suppress,
  onOpen,
}: {
  suppress?: boolean;
  onOpen?: () => void;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const toast = useToast();
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [unread, setUnread] = useState<OpsAlertItem[]>([]);
  const [nowItems, setNowItems] = useState(inboxNowChips(null, null));
  const [markingAll, setMarkingAll] = useState(false);
  const seenIds = useRef<Set<string>>(new Set());
  const firstPoll = useRef(true);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (suppress) setOpen(false);
  }, [suppress]);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    function onDoc(e: MouseEvent) {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open]);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;

    async function refresh() {
      try {
        const [dash, counts, feed] = await Promise.all([
          consoleApi.dashboard().catch(() => null),
          consoleApi.orderCounts().catch(() => null),
          consoleApi.listAlerts({ unread: true, take: 20 }).catch(() => null),
        ]);
        if (cancelled) return;
        setNowItems(inboxNowChips(dash, counts));
        const items = feed?.items ?? [];
        setUnreadCount(feed?.unreadCount ?? 0);
        setUnread(items.slice(0, HEADER_UNREAD));
        for (const a of items) {
          if (seenIds.current.has(a.id)) continue;
          seenIds.current.add(a.id);
          if (firstPoll.current) continue;
          if (!isToastableSeverity(a.severity)) continue;
          const payload = {
            title: a.title,
            message: severityLabel(a.severity),
          };
          if (a.severity === "danger") toast.error(payload);
          else toast.info(payload);
        }
        firstPoll.current = false;
      } catch {
        /* ignore poll errors */
      }
    }

    void refresh();
    const timer = window.setInterval(() => void refresh(), POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [toast, user]);

  async function openAlert(alert: OpsAlertItem, opts: { navigate: boolean }) {
    if (!alert.readAt) {
      try {
        await consoleApi.markAlertRead(alert.id);
        setUnread((prev) => prev.filter((a) => a.id !== alert.id));
        setUnreadCount((n) => Math.max(0, n - 1));
      } catch {
        /* still navigate */
      }
    }
    if (opts.navigate) router.push(alert.href || "/");
    else setOpen(false);
  }

  async function markAllRead() {
    setMarkingAll(true);
    try {
      await consoleApi.markAllAlertsRead();
      setUnread([]);
      setUnreadCount(0);
    } catch {
      /* ignore */
    } finally {
      setMarkingAll(false);
    }
  }

  return (
    <div className="relative" ref={rootRef}>
      <Tooltip content="Inbox">
        <button
          type="button"
          className="interactive pressable relative inline-flex h-9 w-9 items-center justify-center rounded-[8px] border border-line bg-surface-solid text-ink-soft hover:bg-paper-deep hover:text-ink"
          aria-label="Inbox"
          aria-expanded={open}
          onClick={() => {
            onOpen?.();
            setOpen((v) => !v);
          }}
        >
          <IconBell className="!h-4 !w-4" />
          {unreadCount > 0 ? (
            <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-[var(--danger)]" />
          ) : null}
        </button>
      </Tooltip>
      {open ? (
        <div className="user-menu !min-w-[20rem] !max-w-[22rem]" role="menu">
          <div className="flex items-center justify-between gap-2 px-2.5 py-2">
            <p className="text-[11px] font-medium uppercase tracking-wider text-muted">
              Inbox
              {unreadCount > 0 ? (
                <span className="ml-1.5 normal-case tracking-normal text-ink">
                  {" "}
                  {unreadCount}
                </span>
              ) : null}
            </p>
            <button
              type="button"
              className="!w-auto !px-2 !py-1 text-[11px]"
              disabled={markingAll || unreadCount === 0}
              onClick={() => void markAllRead()}
            >
              Mark all read
            </button>
          </div>
          {nowItems.length > 0 ? (
            <div className="px-2.5 pb-2">
              <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted">
                Now
              </p>
              <InboxNowChips items={nowItems} />
            </div>
          ) : null}
          {unread.length === 0 ? (
            <p className="px-2.5 pb-3 text-xs text-muted">
              No unread alerts.
            </p>
          ) : (
            <div className="px-0.5 pb-1">
              {unread.map((a) => (
                <InboxAlertRow
                  key={a.id}
                  alert={a}
                  compact
                  onOpen={openAlert}
                />
              ))}
            </div>
          )}
          <Link
            href={ROUTES.inbox}
            role="menuitem"
            onClick={() => setOpen(false)}
            className="mt-0.5 font-medium text-ink"
          >
            View all
          </Link>
        </div>
      ) : null}
    </div>
  );
}
