export type DatePreset =
  | "today"
  | "7"
  | "30"
  | "90"
  | "this_month"
  | "last_month"
  | "custom";

export const DATE_PRESETS: { value: DatePreset; label: string }[] = [
  { value: "today", label: "Today" },
  { value: "7", label: "7d" },
  { value: "30", label: "30d" },
  { value: "90", label: "90d" },
  { value: "this_month", label: "This month" },
  { value: "last_month", label: "Last month" },
  { value: "custom", label: "Custom" },
];

function pad(n: number) {
  return String(n).padStart(2, "0");
}

export function toISODate(d: Date) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function rangeForPreset(preset: DatePreset): { from: string; to: string } {
  const now = new Date();
  const to = toISODate(now);
  if (preset === "today") {
    return { from: to, to };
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
