"use client";

import Link from "next/link";

type OpsItem = {
  label: string;
  value: number | string;
  href: string;
  hint: string;
  urgent?: boolean;
};

export function DashboardOpsQueue({ items }: { items: OpsItem[] }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {items.map((item) => {
        const n = Number(item.value);
        const hot = item.urgent ?? n > 0;
        return (
          <Link
            key={item.label}
            href={item.href}
            className={`interactive group rounded-[10px] border bg-surface-solid p-4 transition hover:shadow-[var(--glass-shadow-hover)] ${
              hot ? "border-[var(--accent)]/25" : "border-line"
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <p className="text-[11px] font-medium uppercase tracking-wider text-muted">
                {item.label}
              </p>
              {hot ? (
                <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--accent)]" />
              ) : null}
            </div>
            <p className="mt-2 font-mono text-3xl font-semibold tracking-tight text-ink group-hover:text-[var(--accent)]">
              {item.value}
            </p>
            <p className="mt-1 text-[11px] leading-relaxed text-muted">
              {item.hint}
            </p>
          </Link>
        );
      })}
    </div>
  );
}

export function DashboardKpiCard({
  label,
  value,
  deltaPct,
  spark,
}: {
  label: string;
  value: string;
  deltaPct?: number;
  spark?: number[];
}) {
  const up = deltaPct !== undefined && !Number.isNaN(deltaPct) && deltaPct >= 0;
  return (
    <div className="rounded-[10px] border border-line bg-surface-solid p-4">
      <p className="text-[11px] font-medium uppercase tracking-wider text-muted">
        {label}
      </p>
      <div className="mt-2 flex items-end justify-between gap-3">
        <p className="font-mono text-2xl font-semibold tracking-tight text-ink">
          {value}
        </p>
        {spark && spark.length > 1 ? (
          <SparkLine values={spark} />
        ) : null}
      </div>
      {deltaPct !== undefined && !Number.isNaN(deltaPct) ? (
        <p
          className={`mt-1.5 text-[11px] font-medium ${
            up ? "text-olive" : "text-[var(--danger)]"
          }`}
        >
          {up ? "↑" : "↓"} {Math.abs(deltaPct).toFixed(1)}% vs prior period
        </p>
      ) : null}
    </div>
  );
}

export function SparkLine({ values }: { values: number[] }) {
  if (values.length < 2) return null;
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const span = Math.max(1, max - min);
  const points = values
    .map((v, i) => {
      const x = (i / (values.length - 1)) * 64;
      const y = 20 - ((v - min) / span) * 16;
      return `${x},${y}`;
    })
    .join(" ");
  return (
    <svg viewBox="0 0 64 22" className="h-5 w-16 shrink-0 text-[var(--accent)]" aria-hidden>
      <polyline
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={points}
      />
    </svg>
  );
}
