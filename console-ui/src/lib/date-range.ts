export type DatePreset =
  | "today"
  | "yesterday"
  | "24h"
  | "7"
  | "this_week"
  | "30"
  | "90"
  | "this_month"
  | "last_month"
  | "custom";

export const DATE_PRESETS: { value: DatePreset; label: string }[] = [
  { value: "24h", label: "Last 24h" },
  { value: "today", label: "Today" },
  { value: "yesterday", label: "Yesterday" },
  { value: "7", label: "Last 7d" },
  { value: "this_week", label: "This week" },
  { value: "30", label: "30d" },
  { value: "90", label: "90d" },
  { value: "this_month", label: "This month" },
  { value: "last_month", label: "Last month" },
  { value: "custom", label: "Custom" },
];

/** Quick chips shown inside DateField calendar popover */
export const DATE_FIELD_QUICK: { value: DatePreset | "clear"; label: string }[] =
  [
    { value: "today", label: "Today" },
    { value: "yesterday", label: "Yesterday" },
    { value: "7", label: "Last 7d" },
    { value: "this_week", label: "This week" },
    { value: "this_month", label: "This month" },
    { value: "last_month", label: "Last month" },
    { value: "clear", label: "Clear" },
  ];

function pad(n: number) {
  return String(n).padStart(2, "0");
}

export function formatDateRangeLabel(from: string, to: string) {
  if (!from && !to) return "All dates";
  if (from && to && from === to) return formatDisplayDate(from);
  if (from && to) return `${formatDisplayDate(from)} – ${formatDisplayDate(to)}`;
  if (from) return `From ${formatDisplayDate(from)}`;
  return `Until ${formatDisplayDate(to)}`;
}

export function formatDisplayDate(iso: string) {
  if (!iso) return "Select";
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  return dt.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export function isDateInRange(iso: string, from: string, to: string) {
  if (!from || !to) return false;
  return iso >= from && iso <= to;
}

export function toISODate(d: Date) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function rangeForPreset(preset: DatePreset): { from: string; to: string } {
  const now = new Date();
  const to = toISODate(now);
  if (preset === "24h") {
    return { from: to, to };
  }
  if (preset === "today") {
    return { from: to, to };
  }
  if (preset === "yesterday") {
    const y = new Date(now);
    y.setDate(y.getDate() - 1);
    const iso = toISODate(y);
    return { from: iso, to: iso };
  }
  if (preset === "this_week") {
    const start = new Date(now);
    start.setDate(now.getDate() - now.getDay());
    return { from: toISODate(start), to };
  }
  if (preset === "7" || preset === "30" || preset === "90") {
    const from = new Date(now);
    from.setDate(from.getDate() - Number(preset) + 1);
    return { from: toISODate(from), to };
  }
  if (preset === "this_month") {
    return { from: toISODate(new Date(now.getFullYear(), now.getMonth(), 1)), to };
  }
  if (preset === "last_month") {
    const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const end = new Date(now.getFullYear(), now.getMonth(), 0);
    return { from: toISODate(start), to: toISODate(end) };
  }
  const from = new Date(now);
  from.setDate(from.getDate() - 29);
  return { from: toISODate(from), to };
}
