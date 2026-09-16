"use client";

import type { ReactNode } from "react";
import { OrderStatus } from "@/lib/mock-data";

const MAP: Record<OrderStatus, string> = {
  PENDING_PAYMENT: "badge-tone-amber",
  FAILED_PAYMENT: "badge-tone-danger",
  PAID: "badge-tone-olive",
  CONFIRMED: "badge-tone-sky",
  CANCEL_REQUESTED: "badge-tone-amber",
  PACKED: "badge-tone-slate",
  PARTIALLY_SHIPPED: "badge-tone-blue",
  SHIPPED: "badge-tone-blue",
  DELIVERED: "badge-tone-olive",
  CANCELLED: "badge-tone-muted",
};

export function StatusBadge({
  status,
  label,
}: {
  status: OrderStatus | string;
  label?: string;
}) {
  const cls = MAP[status as OrderStatus] ?? "badge-tone-slate";
  return (
    <span className={`status-badge ${cls}`}>
      {label ?? String(status).split("_").join(" ")}
    </span>
  );
}

export function SoftBadge({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: "neutral" | "gold" | "olive" | "terracotta" | "danger";
}) {
  const tones = {
    neutral: "badge-tone-slate",
    gold: "badge-tone-amber",
    olive: "badge-tone-olive",
    terracotta: "badge-tone-blue",
    danger: "badge-tone-danger",
  };
  return (
    <span className={`status-badge ${tones[tone]}`}>{children}</span>
  );
}
