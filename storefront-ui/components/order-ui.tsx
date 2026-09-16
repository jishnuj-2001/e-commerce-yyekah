"use client";

import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { formatINR } from "@/lib/format";

/** Shared surfaces — spaced white cards, square corners. */
export const orderSurface =
  "sf-card bg-white";

export function OrderEyebrow({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <p
      className={`text-[10px] font-medium uppercase tracking-[0.16em] text-ink/40 ${className}`}
    >
      {children}
    </p>
  );
}

export function OrderSection({
  title,
  eyebrow,
  description,
  children,
  className = "",
  bodyClassName = "",
}: {
  title: string;
  eyebrow?: string;
  description?: string;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section className={`${orderSurface} ${className}`}>
      <div className="border-b border-ink/10 px-4 py-4 sm:px-5 sm:py-4">
        {eyebrow ? <OrderEyebrow>{eyebrow}</OrderEyebrow> : null}
        <h2
          className={`font-serif text-xl tracking-tight text-ink ${eyebrow ? "mt-1" : ""}`}
        >
          {title}
        </h2>
        {description ? (
          <p className="mt-1.5 text-[13px] leading-relaxed text-ink/50">
            {description}
          </p>
        ) : null}
      </div>
      <div className={bodyClassName || "px-4 py-4 sm:px-5 sm:py-5"}>
        {children}
      </div>
    </section>
  );
}

export function OrderStatusPill({
  label,
  tone = "active",
  className = "",
}: {
  label: string;
  tone?: "active" | "muted" | "done" | "alert";
  className?: string;
}) {
  const styles = {
    active: "bg-[color:var(--madder)] text-white",
    muted: "bg-ink/[0.06] text-ink/55",
    done: "bg-[color:var(--sage)] text-white",
    alert: "border border-[color:var(--madder)]/40 bg-[color:var(--madder)]/10 text-[color:var(--madder)]",
  }[tone];

  return (
    <span
      className={`inline-flex shrink-0 px-2.5 py-1 text-[10px] font-medium uppercase tracking-[0.14em] ${styles} ${className}`}
    >
      {label}
    </span>
  );
}

export type OrderItemDisplay = {
  productId?: string | null;
  productName: string;
  imageUrl?: string | null;
  size: string;
  quantity: number;
  unitPaise: number;
};

export function OrderItemRow({
  item,
  compact = false,
}: {
  item: OrderItemDisplay;
  compact?: boolean;
}) {
  const thumb = compact ? "h-20 w-[3.75rem]" : "h-24 w-[4.5rem] sm:h-28 sm:w-20";
  const name = (
    <p className="font-serif text-[15px] leading-snug text-ink sm:text-base">
      {item.productName}
    </p>
  );

  return (
    <li className="flex gap-4 py-4 first:pt-0 last:pb-0 sm:gap-5 sm:py-5">
      <div
        className={`relative ${thumb} shrink-0 overflow-hidden bg-[#f0f0f0]`}
      >
        {item.imageUrl ? (
          <Image
            src={item.imageUrl}
            alt=""
            fill
            className="object-cover"
            sizes="80px"
          />
        ) : null}
      </div>
      <div className="min-w-0 flex-1">
        {item.productId ? (
          <Link
            href={`/product/${item.productId}`}
            className="transition hover:opacity-70"
          >
            {name}
          </Link>
        ) : (
          name
        )}
        <p className="mt-1 text-[12px] text-ink/45">
          Size {item.size} · Qty {item.quantity}
        </p>
        <p className="mt-3 font-serif text-base tabular-nums text-ink sm:mt-4">
          {formatINR((item.unitPaise * item.quantity) / 100)}
        </p>
      </div>
    </li>
  );
}

export type OrderTimelineStep = {
  id: string;
  title: string;
  detail: string;
  done: boolean;
  current?: boolean;
};

export function OrderTimeline({ steps }: { steps: OrderTimelineStep[] }) {
  return (
    <ol className="relative space-y-0">
      {steps.map((step, i) => {
        const active = step.current || step.done;
        return (
          <li key={step.id} className="relative flex gap-4 pb-6 last:pb-0">
            {i < steps.length - 1 ? (
              <span
                className={`absolute left-[0.4375rem] top-5 h-[calc(100%-0.75rem)] w-px ${
                  step.done ? "bg-ink/35" : "bg-ink/10"
                }`}
                aria-hidden
              />
            ) : null}
            <span
              className={`relative z-[1] mt-1 flex h-[0.875rem] w-[0.875rem] shrink-0 items-center justify-center ${
                step.current
                  ? "bg-[color:var(--madder)] sf-pipeline-current"
                  : step.done
                    ? "bg-[color:var(--sage)]"
                    : "border border-ink/15 bg-paper"
              }`}
              aria-hidden
            />
            <div className="min-w-0 flex-1 pt-px">
              <p
                className={`text-[13px] leading-snug ${
                  active ? "font-medium text-ink" : "text-ink/45"
                }`}
              >
                {step.title}
              </p>
              <p className="mt-1 text-[12px] leading-relaxed text-ink/50">
                {step.detail}
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
