"use client";

import { SoftBadge } from "@/components/ui-kit";

export function ConnectionCard({
  name,
  description,
  status,
  statusLabel,
  details,
  actions,
}: {
  name: string;
  description?: string;
  status: "connected" | "test" | "error" | "disabled";
  statusLabel?: string;
  details?: { label: string; value: string }[];
  actions?: React.ReactNode;
}) {
  const tone =
    status === "connected"
      ? "olive"
      : status === "test"
        ? "gold"
        : status === "error"
          ? "danger"
          : undefined;

  const label =
    statusLabel ??
    (status === "connected"
      ? "Connected"
      : status === "test"
        ? "Test mode"
        : status === "error"
          ? "Not configured"
          : "Disabled");

  return (
    <div className="rounded-[10px] border border-line bg-surface-solid p-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-ink">{name}</h3>
          {description ? (
            <p className="mt-0.5 text-xs text-muted">{description}</p>
          ) : null}
        </div>
        <SoftBadge tone={tone}>{label}</SoftBadge>
      </div>
      {details?.length ? (
        <dl className="mt-4 grid gap-2 sm:grid-cols-2">
          {details.map((d) => (
            <div key={d.label}>
              <dt className="text-[10px] font-medium uppercase tracking-wide text-muted">
                {d.label}
              </dt>
              <dd className="mt-0.5 font-mono text-xs text-ink">{d.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {actions ? <div className="mt-4 flex flex-wrap gap-2">{actions}</div> : null}
    </div>
  );
}
