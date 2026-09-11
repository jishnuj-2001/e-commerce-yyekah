"use client";

import Link from "next/link";
import { useState, type MouseEvent } from "react";
import { Spinner } from "@/components/loader";
import { SoftBadge } from "@/components/ui-kit";
import { useNavLoading } from "@/components/navigation-loading";
import type { OpsAlertItem } from "@/lib/api";
import {
  OPS_ALERT_CATEGORY_LABEL,
  isOpsAlertCategory,
  severityLabel,
} from "@/lib/ops-alert-catalog";
import { formatRelativeTime } from "@/components/inbox/relative-time";

function severityTone(
  severity: string,
): "olive" | "gold" | "danger" {
  if (severity === "warning") return "gold";
  if (severity === "danger") return "danger";
  return "olive";
}

function categoryLabel(category: string) {
  return isOpsAlertCategory(category)
    ? OPS_ALERT_CATEGORY_LABEL[category]
    : OPS_ALERT_CATEGORY_LABEL.infra;
}

export function InboxAlertRow({
  alert,
  compact,
  onOpen,
}: {
  alert: OpsAlertItem;
  compact?: boolean;
  onOpen: (
    alert: OpsAlertItem,
    opts: { navigate: boolean },
  ) => void | Promise<void>;
}) {
  const href = alert.href || "/";
  const unread = !alert.readAt;
  const { start } = useNavLoading();
  const [busy, setBusy] = useState(false);

  function maybeOpen(e: MouseEvent<HTMLAnchorElement>) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button === 1) {
      void onOpen(alert, { navigate: false });
      return;
    }
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    start({ href });
    void onOpen(alert, { navigate: true });
  }

  return (
    <Link
      href={href}
      onClick={maybeOpen}
      aria-busy={busy || undefined}
      className={`flex !items-start gap-2.5 rounded-[10px] px-2.5 py-2 text-left transition hover:bg-paper-deep ${
        compact ? "py-1.5" : ""
      } ${unread ? "" : "opacity-70"} ${busy ? "pointer-events-none" : ""}`}
    >
      <span className="flex min-w-0 flex-1 items-start gap-2">
        {busy ? (
          <Spinner
            size="sm"
            className="mt-0.5 shrink-0 !text-[var(--accent)]"
          />
        ) : (
          <span
            className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${
              alert.severity === "danger"
                ? "bg-[var(--danger)]"
                : alert.severity === "warning"
                  ? "bg-[var(--gold)]"
                  : "bg-[var(--olive)]"
            }`}
            aria-hidden
          />
        )}
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-1.5">
            <span className="font-medium text-ink">{alert.title}</span>
            {unread && !busy ? (
              <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
            ) : null}
          </span>
          <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] font-normal text-muted">
            <SoftBadge tone={severityTone(alert.severity)}>
              {severityLabel(alert.severity)}
            </SoftBadge>
            <span>{categoryLabel(alert.category)}</span>
            <span>·</span>
            <span>{formatRelativeTime(alert.createdAt)}</span>
          </span>
        </span>
      </span>
    </Link>
  );
}
