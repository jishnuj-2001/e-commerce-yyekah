"use client";

import type { ButtonHTMLAttributes, ReactNode } from "react";
import { forwardRef, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  BrandLoader,
  DashboardSkeleton,
  FormSkeleton,
  ListRefreshOverlay,
  MediaGridSkeleton,
  OrderDetailSkeleton,
  PageLoader,
  SkeletonRows,
  Spinner,
  TableSkeleton,
} from "@/components/loader";
import { InfoTip } from "@/components/tooltip";
import { SoftBadge, StatusBadge } from "@/components/ui";

export {
  SoftBadge,
  StatusBadge,
  Spinner,
  PageLoader,
  SkeletonRows,
  BrandLoader,
  TableSkeleton,
  FormSkeleton,
  MediaGridSkeleton,
  DashboardSkeleton,
  OrderDetailSkeleton,
  ListRefreshOverlay,
};

export const Button = forwardRef<
  HTMLButtonElement,
  ButtonHTMLAttributes<HTMLButtonElement> & {
    variant?: "primary" | "secondary" | "ghost" | "danger" | "tint";
    size?: "sm" | "md" | "lg";
    loading?: boolean;
  }
>(function Button(
  {
    children,
    variant = "primary",
    size = "md",
    loading,
    className = "",
    type = "button",
    ...props
  },
  ref,
) {
  const variants = {
    primary:
      "btn-glass btn-glass-primary",
    secondary:
      "btn-glass btn-glass-secondary",
    ghost:
      "btn-glass btn-glass-ghost",
    danger:
      "btn-glass btn-glass-danger",
    tint:
      "btn-glass btn-glass-tint",
  };
  const sizes = {
    sm: "h-8 min-h-8 px-3.5 text-xs rounded-[10px]",
    md: "h-9 min-h-9 px-4 text-sm rounded-[10px]",
    lg: "h-10 min-h-10 px-5 text-sm rounded-[10px]",
  };

  return (
    <button
      ref={ref}
      type={type}
      disabled={loading || props.disabled}
      aria-busy={loading || undefined}
      className={`relative inline-flex items-center justify-center gap-1.5 font-medium disabled:cursor-not-allowed ${
        loading ? "" : "disabled:opacity-55"
      } ${variants[variant]} ${sizes[size]} ${className}`}
      {...props}
    >
      <span
        className={`inline-flex items-center justify-center gap-2 ${
          loading ? "invisible" : ""
        }`}
      >
        {children}
      </span>
      {loading ? (
        <span className="absolute inset-0 inline-flex items-center justify-center">
          <span className="btn-spinner" role="status" aria-label="Loading" />
        </span>
      ) : null}
    </button>
  );
});

/** Keep sibling buttons the same height in toolbars / row actions */
export function ButtonGroup({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`btn-group inline-flex flex-wrap items-center gap-1.5 ${className}`}>
      {children}
    </div>
  );
}

export function PageHeader({
  eyebrow,
  title,
  description,
  info,
  actions,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  info?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3 border-b border-line pb-4">
      <div className="min-w-0">
        {eyebrow ? (
          <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
            {eyebrow}
          </p>
        ) : null}
        <h1 className="mt-0.5 flex items-center gap-2 text-lg font-semibold tracking-tight text-ink md:text-xl">
          {title}
          {info ? <InfoTip content={info} /> : null}
        </h1>
        {description ? (
          <p className="mt-1 max-w-2xl text-[13px] leading-relaxed text-muted">
            {description}
          </p>
        ) : null}
      </div>
      {actions ? (
        <div className="flex flex-wrap items-center gap-2">{actions}</div>
      ) : null}
    </div>
  );
}

export function Panel({
  children,
  className = "",
  flush,
  quiet,
}: {
  children: ReactNode;
  className?: string;
  flush?: boolean;
  quiet?: boolean;
}) {
  return (
    <div
      data-flush={flush ? "" : undefined}
      className={`${
        quiet
          ? "bg-transparent"
          : "glass-panel"
      } ${flush ? "overflow-hidden" : ""} ${flush || quiet ? "" : "p-4"} min-w-0 ${className}`}
    >
      {children}
    </div>
  );
}

function PanelHeading({
  title,
  description,
  info,
  actions,
}: {
  title: string;
  description?: string;
  info?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div className="min-w-0">
        <h2 className="flex items-center gap-1.5 text-sm font-semibold text-ink">
          {title}
          {info ? <InfoTip content={info} /> : null}
        </h2>
        {description ? (
          <p className="mt-0.5 text-xs text-muted">{description}</p>
        ) : null}
      </div>
      {actions ? (
        <div className="flex flex-wrap items-center gap-2">{actions}</div>
      ) : null}
    </div>
  );
}

/** Flush table / list surface — use for dense data panels */
export function DataPanel({
  children,
  className = "",
  toolbar,
  title,
  description,
  info,
  actions,
}: {
  children: ReactNode;
  className?: string;
  toolbar?: ReactNode;
  title?: string;
  description?: string;
  info?: string;
  actions?: ReactNode;
}) {
  const bar =
    toolbar ??
    (title ? (
      <PanelHeading
        title={title}
        description={description}
        info={info}
        actions={actions}
      />
    ) : null);

  return (
    <div className={`glass-panel min-w-0 overflow-hidden ${className}`}>
      {bar ? (
        <div className="panel-toolbar border-b border-line/70 px-4 py-3">
          {bar}
        </div>
      ) : null}
      <div className="min-w-0 overflow-x-auto">{children}</div>
    </div>
  );
}

export function PanelHeader({
  title,
  description,
  info,
  actions,
}: {
  title: string;
  description?: string;
  info?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="panel-header mb-4 border-b border-line/70 pb-3 [[data-flush]_>_&]:mb-0 [[data-flush]_>_&]:px-4 [[data-flush]_>_&]:pt-4">
      <PanelHeading
        title={title}
        description={description}
        info={info}
        actions={actions}
      />
    </div>
  );
}

export function FieldLabel({
  children,
  required,
  hint,
  info,
}: {
  children: ReactNode;
  required?: boolean;
  hint?: string;
  info?: string;
}) {
  return (
    <span className="field-label inline-flex items-center gap-1">
      {children}
      {required ? <span className="text-[var(--danger)]"> *</span> : null}
      {info ? <InfoTip content={info} /> : null}
      {hint && !info ? (
        <span className="ml-1 font-normal text-muted/80">({hint})</span>
      ) : null}
    </span>
  );
}

export function Tabs({
  options,
  value,
  onChange,
  className = "",
}: {
  options: { value: string; label: string; count?: number }[];
  value: string;
  onChange: (value: string) => void;
  className?: string;
}) {
  return (
    <div
      className={`relative flex flex-nowrap gap-0.5 overflow-x-auto overflow-y-hidden border-b border-line pb-px ${className}`}
      role="tablist"
    >
      {options.map((opt) => {
        const active = value === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => {
              if (!active) onChange(opt.value);
            }}
            className={`relative inline-flex shrink-0 items-center gap-1.5 px-3 py-2.5 text-[13px] font-medium transition ${
              active
                ? "text-ink"
                : "text-muted hover:text-ink"
            }`}
          >
            {opt.label}
            {typeof opt.count === "number" ? (
              <span
                className={`rounded-md px-1.5 py-0.5 text-[11px] tabular-nums ${
                  active
                    ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                    : "bg-[var(--paper-deep)] text-muted"
                }`}
              >
                {opt.count}
              </span>
            ) : null}
            {active ? (
              <span className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-[var(--accent)]" />
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

export function SegmentedControl({
  options,
  value,
  onChange,
  className = "",
}: {
  options: { value: string; label: string }[];
  value: string;
  onChange: (value: string) => void;
  className?: string;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [pill, setPill] = useState({ left: 0, width: 0, ready: false });

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    function measure() {
      const el = rootRef.current;
      if (!el) return;
      const active = el.querySelector(
        '[aria-selected="true"]',
      ) as HTMLElement | null;
      if (!active) return;
      setPill({
        left: active.offsetLeft,
        width: active.offsetWidth,
        ready: true,
      });
    }
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(root);
    return () => ro.disconnect();
  }, [value, options]);

  return (
    <div
      ref={rootRef}
      className={`ios-segmented ${className}`}
      role="tablist"
    >
      <span
        className={`ios-segmented-pill ${pill.ready ? "is-ready" : ""}`}
        aria-hidden
        style={{
          width: pill.width,
          transform: `translateX(${pill.left}px)`,
        }}
      />
      {options.map((opt) => {
        const active = value === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={active}
            className={active ? "is-active" : ""}
            onClick={() => {
              if (!active) onChange(opt.value);
            }}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

/** @deprecated Prefer useToast() */
export function FeedbackSlot(_props: {
  toast?: string | null;
  error?: string | null;
}) {
  return null;
}

export function StatTile({
  label,
  value,
  hint,
  loading,
  href,
  tone = "default",
  info,
}: {
  label: string;
  value: string;
  hint?: string;
  loading?: boolean;
  href?: string;
  tone?: "default" | "warning" | "danger" | "info" | "success";
  info?: string;
}) {
  const tones = {
    default: "border-line",
    warning: "border-amber-200 bg-amber-50/60",
    danger: "border-red-200 bg-red-50/60",
    info: "border-sky-200 bg-sky-50/60",
    success: "border-emerald-200 bg-emerald-50/60",
  };
  const cls = `min-w-0 overflow-hidden rounded-lg border bg-surface px-4 py-3.5 transition duration-150 ${tones[tone]}`;
  const inner = (
    <>
      <p className="flex items-center gap-1 text-[11px] font-medium uppercase tracking-[0.08em] text-muted">
        {label}
        {info ? <InfoTip content={info} /> : null}
      </p>
      {loading ? (
        <Spinner size="sm" className="mt-2" />
      ) : (
        <p
          className="mt-1 truncate font-mono text-xl font-semibold tracking-tight text-ink sm:text-2xl"
          title={value}
        >
          {value}
        </p>
      )}
      {hint ? (
        <p className="mt-1 truncate text-[11px] text-muted" title={hint}>
          {hint}
        </p>
      ) : null}
    </>
  );

  if (href) {
    return (
      <Link href={href} className={`${cls} block transition hover:border-ink/25`}>
        {inner}
      </Link>
    );
  }
  return <div className={cls}>{inner}</div>;
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty-state [[data-flush]_>_&]:mx-4 [[data-flush]_>_&]:my-4">
      <p className="text-sm font-semibold text-ink">{title}</p>
      {description ? (
        <p className="mt-1 max-w-sm text-xs leading-relaxed text-muted">
          {description}
        </p>
      ) : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function ListToolbar({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`console-toolbar ${className}`}>
      <div className="console-toolbar-actions">{children}</div>
    </div>
  );
}

