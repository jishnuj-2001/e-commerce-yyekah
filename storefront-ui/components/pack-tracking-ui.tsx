"use client";

import { useState } from "react";
import { formatTrackWhen } from "@/lib/mock-tracking";

export type PackTimelineEvent = {
  kind: "payment" | "fulfillment" | "courier" | "refund";
  label: string;
  detail: string;
  at: string;
};

export const FULFILLMENT_PIPELINE = [
  "Preparing",
  "Ready",
  "Shipped",
  "Delivered",
] as const;

/** Maps pack / fulfillment status → 0..3 on the customer progress bar. */
export function packPipelineIndex(status?: string): number {
  switch (status) {
    case "PLANNED":
    case "PICKING":
    case "PACKING":
      return 0;
    case "PACKED":
    case "LABELLED":
      return 1;
    case "SHIPPED":
      return 2;
    case "DELIVERED":
      return 3;
    default:
      return -1;
  }
}

/** Fallback when only order-level status is available (no pack rows). */
export function orderPipelineIndex(orderStatus: string): number {
  switch (orderStatus) {
    case "PAID":
    case "CONFIRMED":
      return 0;
    case "PACKED":
      return 1;
    case "PARTIALLY_SHIPPED":
    case "SHIPPED":
      return 2;
    case "DELIVERED":
      return 3;
    default:
      return -1;
  }
}

/** Numbered stepper used on order details + confirmation heroes. */
export function FulfillmentPipeline({
  status,
  failed,
}: {
  status?: string;
  failed?: boolean;
}) {
  if (failed || status === "EXCEPTION" || status === "CANCELLED") return null;
  const packIdx = packPipelineIndex(status);
  const idx = packIdx >= 0 ? packIdx : orderPipelineIndex(status || "");
  if (idx < 0) return null;
  return (
    <ol className="mt-5 grid grid-cols-4 gap-2">
      {FULFILLMENT_PIPELINE.map((step, i) => {
        const done = i <= idx;
        const active = i === idx;
        return (
          <li key={step} className="min-w-0 text-center">
            <div className="flex items-center gap-1">
              <span
                className={`mx-auto flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-medium ${
                  done
                    ? active
                      ? "bg-[color:var(--madder)] text-white sf-pipeline-current"
                      : "bg-[color:var(--sage)] text-white"
                    : "border border-ink/20 bg-white text-ink/30"
                }`}
              >
                {done ? "✓" : i + 1}
              </span>
            </div>
            <p
              className={`mt-1.5 truncate text-[9px] uppercase tracking-[0.12em] sm:text-[10px] ${
                active
                  ? "text-[color:var(--madder)]"
                  : done
                    ? "text-ink"
                    : "text-ink/35"
              }`}
            >
              {step}
            </p>
          </li>
        );
      })}
    </ol>
  );
}

export function PackProgressBar({ status }: { status?: string }) {
  if (status === "EXCEPTION" || status === "CANCELLED") return null;
  const idx = packPipelineIndex(status);
  return (
    <ol className="mt-3 grid grid-cols-4 gap-1">
      {FULFILLMENT_PIPELINE.map((step, i) => {
        const done = idx >= 0 && i <= idx;
        const active = idx >= 0 && i === idx;
        return (
          <li key={step} className="min-w-0 text-center">
            <div
              className={`mx-auto h-1 w-full ${
                done
                  ? active
                    ? "bg-[color:var(--madder)]"
                    : "bg-[color:var(--sage)]"
                  : "bg-paper-deep"
              } ${active ? "sf-pipeline-current" : ""}`}
            />
            <p
              className={`mt-1.5 truncate text-[8px] uppercase tracking-wider sm:text-[9px] ${
                active
                  ? "text-[color:var(--madder)]"
                  : done
                    ? "text-ink"
                    : "text-muted"
              }`}
            >
              {step}
            </p>
          </li>
        );
      })}
    </ol>
  );
}

function TimelineRail({
  isLast,
  current,
  refund,
}: {
  isLast: boolean;
  current: boolean;
  refund: boolean;
}) {
  return (
    <div className="relative flex w-4 shrink-0 flex-col items-center self-stretch">
      {!isLast ? (
        <span
          className="absolute left-1/2 top-[0.625rem] bottom-0 w-px -translate-x-1/2 bg-ink/45"
          aria-hidden
        />
      ) : null}
      <span
        className={`relative z-[1] mt-0.5 h-2.5 w-2.5 shrink-0 rounded-full ${
          current
            ? "bg-[color:var(--madder)] sf-pipeline-current"
            : refund
              ? "bg-[color:var(--brass)]"
              : "bg-[color:var(--sage)]"
        }`}
      />
    </div>
  );
}

function TimelineBody({
  events,
  newestFirst = false,
}: {
  events: PackTimelineEvent[];
  newestFirst?: boolean;
}) {
  const terminal = events.some(
    (e) => e.label === "Delivered" || e.kind === "refund",
  );
  return (
    <ol className="space-y-0">
      {events.map((event, i) => {
        const isLast = i === events.length - 1;
        const current =
          (newestFirst ? i === 0 : isLast) &&
          !terminal &&
          event.kind !== "refund";
        return (
          <li key={`${event.at}-${event.label}-${i}`} className="flex gap-3 pb-5 last:pb-0">
            <TimelineRail
              isLast={isLast}
              current={current}
              refund={event.kind === "refund"}
            />
            <div className="min-w-0 flex-1 pt-px">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-[12px] font-medium text-ink">{event.label}</p>
                <time
                  className="text-[10px] tabular-nums text-muted"
                  dateTime={event.at}
                >
                  {formatTrackWhen(new Date(event.at))}
                </time>
              </div>
              <p className="mt-0.5 text-[11px] leading-snug text-ink/70">
                {event.detail}
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/** Collapsible per-pack timeline — closed by default. */
export function PackTimelineList({
  events,
  compact = false,
  defaultOpen = false,
  alwaysOpen = false,
  newestFirst = false,
}: {
  events: PackTimelineEvent[];
  compact?: boolean;
  defaultOpen?: boolean;
  alwaysOpen?: boolean;
  newestFirst?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen || alwaysOpen);
  if (!events.length) return null;

  const ordered = newestFirst ? [...events].reverse() : events;
  const latest = newestFirst ? ordered[0] : ordered[ordered.length - 1];

  if (alwaysOpen) {
    return (
      <div className={compact ? "mt-3" : "mt-4"}>
        <p className="mb-3 text-[10px] font-medium uppercase tracking-[0.12em] text-muted">
          Tracking
        </p>
        <TimelineBody events={ordered} newestFirst={newestFirst} />
      </div>
    );
  }

  return (
    <div
      className={`${compact ? "mt-3" : "mt-4"} border-t border-line pt-3`}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-2 text-left"
      >
        <span className="min-w-0">
          <span className="text-[10px] font-medium uppercase tracking-[0.12em] text-muted">
            Tracking
          </span>
          {!open ? (
            <span className="mt-0.5 block truncate text-[11px] text-ink/80">
              Latest · {latest.label}
              <span className="text-muted">
                {" "}
                · {formatTrackWhen(new Date(latest.at))}
              </span>
            </span>
          ) : null}
        </span>
        <span
          className={`shrink-0 text-[10px] uppercase tracking-wider text-ink transition-transform ${
            open ? "rotate-180" : ""
          }`}
          aria-hidden
        >
          ▾
        </span>
      </button>
      {open ? (
        <div className="mt-3">
          <TimelineBody events={ordered} newestFirst={newestFirst} />
        </div>
      ) : null}
    </div>
  );
}
