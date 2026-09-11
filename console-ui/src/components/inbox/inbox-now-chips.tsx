"use client";

import Link from "next/link";
import { useState, type MouseEvent } from "react";
import { Spinner } from "@/components/loader";
import { useNavLoading } from "@/components/navigation-loading";
import type { InboxNowChip } from "@/components/inbox/inbox-now";

export function InboxNowChips({
  items,
  onNavigate,
}: {
  items: InboxNowChip[];
  onNavigate?: () => void;
}) {
  const { start, isPendingHref } = useNavLoading();
  const [busyId, setBusyId] = useState<string | null>(null);

  if (items.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map((chip) => {
        const busy = busyId === chip.id || isPendingHref(chip.href);
        return (
          <Link
            key={chip.id}
            href={chip.href}
            title={chip.detail}
            aria-busy={busy || undefined}
            onClick={(e: MouseEvent<HTMLAnchorElement>) => {
              if (
                e.metaKey ||
                e.ctrlKey ||
                e.shiftKey ||
                e.altKey ||
                e.button === 1
              ) {
                onNavigate?.();
                return;
              }
              setBusyId(chip.id);
              start({ href: chip.href });
              onNavigate?.();
            }}
            className={`!inline-flex !w-auto !transform-none items-center gap-1.5 rounded-full border border-line bg-surface-solid px-2.5 py-1 text-[11px] font-medium text-ink-soft transition hover:!translate-x-0 hover:border-[var(--accent)]/40 hover:text-ink ${
              busy ? "pointer-events-none" : ""
            }`}
          >
            {busy ? (
              <Spinner size="sm" className="!text-[var(--accent)]" />
            ) : null}
            {chip.label}
          </Link>
        );
      })}
    </div>
  );
}
