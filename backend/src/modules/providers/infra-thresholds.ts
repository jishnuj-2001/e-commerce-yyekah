import { ProviderSeverity } from './provider-severity.util';

export type InfraThresholds = {
  ratioWarnPct: number;
  ratioHighPct: number;
  ratioCriticalPct: number;
  brevo: {
    bounceWarnPct: number;
    bounceMinSent: number;
  };
  neon: {
    latencyWarnMs: number;
    latencyHighMs: number;
  };
  ecs: {
    cpuWarn: number;
    cpuHigh: number;
    cpuCritical: number;
  };
  alb: {
    p95WarnMs: number;
    fiveXxHigh: number;
    fiveXxCritical: number;
  };
  cloudfront: {
    errorWarnPct: number;
    errorCriticalPct: number;
  };
};

export const DEFAULT_INFRA_THRESHOLDS: InfraThresholds = {
  ratioWarnPct: 80,
  ratioHighPct: 95,
  ratioCriticalPct: 100,
  brevo: { bounceWarnPct: 5, bounceMinSent: 10 },
  neon: { latencyWarnMs: 500, latencyHighMs: 2000 },
  ecs: { cpuWarn: 70, cpuHigh: 85, cpuCritical: 95 },
  alb: { p95WarnMs: 3000, fiveXxHigh: 10, fiveXxCritical: 50 },
  cloudfront: { errorWarnPct: 1, errorCriticalPct: 5 },
};

/** Neon plan caps when the Management API does not return quota. */
export const NEON_PLAN_CAPS: Record<
  string,
  { compute: number; storage: number; transfer: number }
> = {
  free: { compute: 100, storage: 0.5, transfer: 5 },
  launch: { compute: 300, storage: 10, transfer: 100 },
  scale: { compute: 750, storage: 50, transfer: 500 },
  business: { compute: 1000, storage: 100, transfer: 1000 },
};

function num(v: unknown, fallback: number, min?: number, max?: number): number {
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n)) return fallback;
  let x = n;
  if (min != null) x = Math.max(min, x);
  if (max != null) x = Math.min(max, x);
  return x;
}

export function mergeThresholds(raw: unknown): InfraThresholds {
  const src =
    raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const brevo =
    src.brevo && typeof src.brevo === 'object'
      ? (src.brevo as Record<string, unknown>)
      : {};
  const neon =
    src.neon && typeof src.neon === 'object'
      ? (src.neon as Record<string, unknown>)
      : {};
  const ecs =
    src.ecs && typeof src.ecs === 'object'
      ? (src.ecs as Record<string, unknown>)
      : {};
  const alb =
    src.alb && typeof src.alb === 'object'
      ? (src.alb as Record<string, unknown>)
      : {};
  const cf =
    src.cloudfront && typeof src.cloudfront === 'object'
      ? (src.cloudfront as Record<string, unknown>)
      : {};
  const d = DEFAULT_INFRA_THRESHOLDS;
  return {
    ratioWarnPct: num(src.ratioWarnPct, d.ratioWarnPct, 1, 100),
    ratioHighPct: num(src.ratioHighPct, d.ratioHighPct, 1, 100),
    ratioCriticalPct: num(src.ratioCriticalPct, d.ratioCriticalPct, 1, 200),
    brevo: {
      bounceWarnPct: num(brevo.bounceWarnPct, d.brevo.bounceWarnPct, 0, 100),
      bounceMinSent: num(brevo.bounceMinSent, d.brevo.bounceMinSent, 1, 10_000),
    },
    neon: {
      latencyWarnMs: num(neon.latencyWarnMs, d.neon.latencyWarnMs, 1, 60_000),
      latencyHighMs: num(neon.latencyHighMs, d.neon.latencyHighMs, 1, 120_000),
    },
    ecs: {
      cpuWarn: num(ecs.cpuWarn, d.ecs.cpuWarn, 1, 100),
      cpuHigh: num(ecs.cpuHigh, d.ecs.cpuHigh, 1, 100),
      cpuCritical: num(ecs.cpuCritical, d.ecs.cpuCritical, 1, 100),
    },
    alb: {
      p95WarnMs: num(alb.p95WarnMs, d.alb.p95WarnMs, 1, 120_000),
      fiveXxHigh: num(alb.fiveXxHigh, d.alb.fiveXxHigh, 1, 10_000),
      fiveXxCritical: num(alb.fiveXxCritical, d.alb.fiveXxCritical, 1, 10_000),
    },
    cloudfront: {
      errorWarnPct: num(cf.errorWarnPct, d.cloudfront.errorWarnPct, 0, 100),
      errorCriticalPct: num(
        cf.errorCriticalPct,
        d.cloudfront.errorCriticalPct,
        0,
        100,
      ),
    },
  };
}

export function neonCapsForPlan(
  planId?: string | null,
): { compute: number; storage: number; transfer: number } | null {
  if (!planId) return null;
  const key = planId.trim().toLowerCase().replace(/_v\d+$/, '');
  return NEON_PLAN_CAPS[key] ?? null;
}

export function ratioSeverity(
  used: number,
  limit: number,
  t: Pick<
    InfraThresholds,
    'ratioWarnPct' | 'ratioHighPct' | 'ratioCriticalPct'
  >,
): ProviderSeverity {
  if (limit <= 0) return 'info';
  const pct = (used / limit) * 100;
  if (pct >= t.ratioCriticalPct) return 'critical';
  if (pct >= t.ratioHighPct) return 'high';
  if (pct >= t.ratioWarnPct) return 'warning';
  return 'info';
}
