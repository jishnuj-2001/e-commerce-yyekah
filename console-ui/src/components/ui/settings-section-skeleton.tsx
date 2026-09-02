"use client";

import { TableSkeleton } from "@/components/ui-kit";

export function SettingsSectionSkeleton({
  variant = "form",
  rows = 4,
}: {
  variant?: "form" | "provider" | "table" | "infra";
  rows?: number;
}) {
  if (variant === "infra") {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="h-14 rounded-[10px] bg-[var(--paper-deep)]" />
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="h-48 rounded-[10px] bg-[var(--paper-deep)]" />
          <div className="h-48 rounded-[10px] bg-[var(--paper-deep)]" />
        </div>
        <div className="h-64 rounded-[10px] bg-[var(--paper-deep)]" />
      </div>
    );
  }

  if (variant === "provider") {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="h-32 rounded-[10px] bg-[var(--paper-deep)]" />
        <div className="h-24 rounded-[10px] bg-[var(--paper-deep)]" />
      </div>
    );
  }

  if (variant === "table") {
    return <TableSkeleton rows={rows} />;
  }

  return (
    <div className="space-y-4 animate-pulse">
      <div className="h-10 w-2/3 max-w-sm rounded bg-[var(--paper-deep)]" />
      <div className="h-40 rounded-[10px] bg-[var(--paper-deep)]" />
      {rows > 2 ? (
        <div className="h-28 rounded-[10px] bg-[var(--paper-deep)]" />
      ) : null}
    </div>
  );
}
