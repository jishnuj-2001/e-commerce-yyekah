export type ProviderSeverity = 'info' | 'warning' | 'high' | 'critical';

export function maxSeverity(
  levels: (ProviderSeverity | undefined | null)[],
): ProviderSeverity {
  const order: ProviderSeverity[] = ['info', 'warning', 'high', 'critical'];
  let max = 0;
  for (const l of levels) {
    if (!l) continue;
    const idx = order.indexOf(l);
    if (idx > max) max = idx;
  }
  return order[max];
}

export function severityFromRatio(used: number, limit: number): ProviderSeverity {
  if (limit <= 0) return 'info';
  const pct = (used / limit) * 100;
  if (pct >= 100) return 'critical';
  if (pct >= 95) return 'high';
  if (pct >= 80) return 'warning';
  if (pct >= 60) return 'info';
  return 'info';
}

export function severityToAlertSeverity(
  s: ProviderSeverity,
): 'info' | 'warning' | 'danger' {
  if (s === 'critical' || s === 'high') return 'danger';
  if (s === 'warning') return 'warning';
  return 'info';
}
