import type { AwsUsageBundle } from './aws-usage.service';
import type { BrevoUsageMetrics } from './brevo-usage.service';
import type { NeonUsageMetrics } from './neon-usage.service';
import type { InfraThresholds } from './infra-thresholds';
import { ratioSeverity } from './infra-thresholds';
import type { ProviderSeverity } from './provider-severity.util';
import { maxSeverity } from './provider-severity.util';

export type OverviewStatus = 'healthy' | 'watch' | 'strained' | 'action';

export type OverviewFinding = {
  provider:
    | 'ecs'
    | 'alb'
    | 'neon'
    | 'brevo'
    | 's3'
    | 'cloudfront'
    | 'auth'
    | 'otp';
  kind: 'quota' | 'capacity' | 'errors' | 'config' | 'throttle';
  status: Exclude<OverviewStatus, 'healthy'>;
  text: string;
  recommendation: string;
};

export type ProvidersOverview = {
  status: OverviewStatus;
  headline: string;
  summary: string;
  findings: OverviewFinding[];
};

const NEON_NEXT: Record<string, string> = {
  free: 'Launch',
  launch: 'Scale',
  scale: 'Business',
};

function fromSeverity(s: ProviderSeverity): OverviewStatus {
  if (s === 'critical') return 'action';
  if (s === 'high') return 'strained';
  if (s === 'warning') return 'watch';
  return 'healthy';
}

function findingStatus(
  s: ProviderSeverity,
): Exclude<OverviewStatus, 'healthy'> {
  const next = fromSeverity(s);
  return next === 'healthy' ? 'watch' : next;
}

function worse(a: OverviewStatus, b: OverviewStatus): OverviewStatus {
  const order: OverviewStatus[] = ['healthy', 'watch', 'strained', 'action'];
  return order[Math.max(order.indexOf(a), order.indexOf(b))];
}

function pct(used: number, limit: number): number | null {
  if (!limit || limit <= 0) return null;
  return Math.round((used / limit) * 100);
}

function neonUpgrade(planId?: string | null): string {
  const key = (planId || '').trim().toLowerCase().replace(/_v\d+$/, '');
  const next = NEON_NEXT[key];
  return next
    ? `Upgrade Neon ${planId || key} → ${next} in the Neon console.`
    : 'Raise the Neon plan or CU/storage/transfer cap.';
}

export function buildProvidersOverview(input: {
  aws: AwsUsageBundle;
  brevo: BrevoUsageMetrics & { severity: ProviderSeverity };
  neon: NeonUsageMetrics & { severity: ProviderSeverity };
  outboundPaused: boolean;
  otpLimits: { perHour: number; perDay: number };
  otpSendsLast24h: number;
  thresholds: InfraThresholds;
}): ProvidersOverview {
  const findings: OverviewFinding[] = [];
  const t = input.thresholds;

  if (input.outboundPaused) {
    findings.push({
      provider: 'brevo',
      kind: 'config',
      status: 'watch',
      text: 'Outbound transactional mail is paused in the console.',
      recommendation:
        'Resume outbound on Settings → Infrastructure if this is not intentional. OTP still sends.',
    });
  }

  if (input.brevo.relayEnabled === false) {
    findings.push({
      provider: 'brevo',
      kind: 'config',
      status: 'action',
      text: 'Brevo transactional relay is off.',
      recommendation:
        'Turn on the SMTP/API relay in Brevo so order and OTP mail can send.',
    });
  }
  if (input.brevo.domainAuthenticated === false) {
    findings.push({
      provider: 'brevo',
      kind: 'config',
      status: 'action',
      text: 'yyekah.com is not authenticated on Brevo.',
      recommendation:
        'Complete Brevo domain DNS (DKIM/SPF) for yyekah.com before sending live mail.',
    });
  }
  if (
    input.brevo.creditsLimit &&
    input.brevo.creditsLimit > 0 &&
    input.brevo.creditsRemaining != null
  ) {
    const used = Math.max(
      0,
      input.brevo.creditsLimit - input.brevo.creditsRemaining,
    );
    const sev = ratioSeverity(used, input.brevo.creditsLimit, t);
    const p = pct(used, input.brevo.creditsLimit);
    if (sev !== 'info' && p != null) {
      findings.push({
        provider: 'brevo',
        kind: 'quota',
        status: findingStatus(sev),
        text: `Brevo credits ${input.brevo.creditsRemaining} left (${p}% of cap used).`,
        recommendation:
          'Top up Brevo credits or pause non-OTP campaigns until the cycle resets.',
      });
    }
  } else if (input.brevo.creditsRemaining != null && input.brevo.creditsRemaining <= 0) {
    findings.push({
      provider: 'brevo',
      kind: 'quota',
      status: 'action',
      text: 'Brevo credits remaining are 0.',
      recommendation: 'Top up Brevo credits. New transactional mail will fail.',
    });
  }
  const sent = input.brevo.sentLast24h ?? 0;
  const bounces =
    (input.brevo.bounces24h ?? 0) + (input.brevo.complaints24h ?? 0);
  if (
    sent >= t.brevo.bounceMinSent &&
    bounces / sent >= t.brevo.bounceWarnPct / 100
  ) {
    findings.push({
      provider: 'brevo',
      kind: 'errors',
      status: 'strained',
      text: `Bounce rate ${(
        (bounces / sent) *
        100
      ).toFixed(1)}% on ${sent} sends · 24h.`,
      recommendation:
        'Inspect the Email chart categories (Auth vs Orders). Clean bounced addresses before the next campaign.',
    });
  }

  for (const [label, used, limit] of [
    ['compute', input.neon.computeCuHours, input.neon.computeLimit],
    ['storage', input.neon.storageGb, input.neon.storageLimit],
    ['transfer', input.neon.transferGb, input.neon.transferLimit],
  ] as const) {
    const sev = ratioSeverity(used, limit, t);
    const p = pct(used, limit);
    if (sev !== 'info' && p != null) {
      findings.push({
        provider: 'neon',
        kind: 'quota',
        status: findingStatus(sev),
        text: `Neon ${label} is ${p}% of the ${input.neon.planId || 'current'} cap.`,
        recommendation: neonUpgrade(input.neon.planId),
      });
    }
  }
  if (
    input.neon.dbLatencyMs != null &&
    input.neon.dbLatencyMs > t.neon.latencyHighMs
  ) {
    findings.push({
      provider: 'neon',
      kind: 'capacity',
      status: 'strained',
      text: `Neon query latency ${input.neon.dbLatencyMs}ms.`,
      recommendation:
        'Check Neon compute size and idle connections. Scale the compute endpoint if this holds.',
    });
  } else if (
    input.neon.dbLatencyMs != null &&
    input.neon.dbLatencyMs > t.neon.latencyWarnMs
  ) {
    findings.push({
      provider: 'neon',
      kind: 'capacity',
      status: 'watch',
      text: `Neon query latency ${input.neon.dbLatencyMs}ms.`,
      recommendation: 'Watch query latency over the next polls; scale compute if it stays high.',
    });
  }

  const ecs = input.aws.ecs;
  if (ecs.severity !== 'info') {
    findings.push({
      provider: 'ecs',
      kind: 'capacity',
      status: findingStatus(ecs.severity),
      text: `ECS CPU ${ecs.cpuPct ?? '—'}% · mem ${ecs.memoryPct ?? '—'}% · ${ecs.desiredCount} task(s).`,
      recommendation:
        ecs.recommendation ??
        'Scale desiredCount or raise task CPU/memory (512 CPU / 1024 MiB).',
    });
  }

  const alb = input.aws.alb;
  if ((alb.target5xx ?? 0) > t.alb.fiveXxCritical) {
    findings.push({
      provider: 'alb',
      kind: 'errors',
      status: 'action',
      text: `ALB ${alb.target5xx} target 5xx in the last hour.`,
      recommendation:
        'Check ECS task health and the latest API deploy. 5xx at this volume is user-facing.',
    });
  } else if ((alb.target5xx ?? 0) > t.alb.fiveXxHigh) {
    findings.push({
      provider: 'alb',
      kind: 'errors',
      status: 'strained',
      text: `ALB ${alb.target5xx} target 5xx in the last hour.`,
      recommendation: 'Inspect ECS tasks and recent deploys for origin errors.',
    });
  } else if ((alb.p95LatencyMs ?? 0) > t.alb.p95WarnMs) {
    findings.push({
      provider: 'alb',
      kind: 'capacity',
      status: 'watch',
      text: `ALB p95 ${alb.p95LatencyMs}ms.`,
      recommendation:
        'Check ECS CPU/mem and Neon latency. Scale the API task if p95 stays over threshold.',
    });
  }

  for (const cf of input.aws.cloudfront ?? []) {
    if (!cf.configured) continue;
    if ((cf.errorRatePct ?? 0) > t.cloudfront.errorCriticalPct) {
      findings.push({
        provider: 'cloudfront',
        kind: 'errors',
        status: 'action',
        text: `${cf.label} error rate ${cf.errorRatePct}%.`,
        recommendation:
          cf.label.toLowerCase().includes('media')
            ? 'Media CDN origin errors — check S3 OAC and object keys.'
            : 'API edge errors — check ALB/ECS origin health.',
      });
    } else if ((cf.errorRatePct ?? 0) > t.cloudfront.errorWarnPct) {
      findings.push({
        provider: 'cloudfront',
        kind: 'errors',
        status: 'watch',
        text: `${cf.label} error rate ${cf.errorRatePct}%.`,
        recommendation: 'Watch origin 4xx/5xx on this distribution over the next polls.',
      });
    }
  }

  const dayCap = input.otpLimits.perDay;
  if (dayCap > 0) {
    const otpPct = (input.otpSendsLast24h / dayCap) * 100;
    if (otpPct >= t.ratioCriticalPct) {
      findings.push({
        provider: 'otp',
        kind: 'throttle',
        status: 'action',
        text: `OTP sends ${input.otpSendsLast24h} / ${dayCap} in 24h.`,
        recommendation:
          'OTP is at the daily cap. Pause non-OTP mail and raise the cap only if this is real shopper traffic.',
      });
    } else if (otpPct >= t.ratioWarnPct) {
      findings.push({
        provider: 'otp',
        kind: 'throttle',
        status: 'watch',
        text: `OTP sends ${input.otpSendsLast24h} / ${dayCap} in 24h (${Math.round(otpPct)}%).`,
        recommendation:
          'Approaching the OTP daily cap — treat extra AUTH mail as throttle.',
      });
    }
  }

  const worst = findings.reduce<OverviewStatus>(
    (acc, f) => worse(acc, f.status),
    fromSeverity(
      maxSeverity([input.aws.severity, input.brevo.severity, input.neon.severity]),
    ),
  );

  if (findings.length === 0 && worst === 'healthy') {
    return {
      status: 'healthy',
      headline: 'Healthy — usage is within limits.',
      summary:
        'ECS, Neon, Brevo, CDN, and OTP are inside configured thresholds. No upgrade or throttle action needed.',
      findings: [],
    };
  }

  const first = findings[0];
  const headline =
    worst === 'action'
      ? `Action needed — ${first?.text ?? 'a provider needs attention.'}`
      : worst === 'strained'
        ? `Strained — ${first?.text ?? 'usage is high.'}`
        : `Watch — ${first?.text ?? 'a limit is approaching.'}`;

  const names = [...new Set(findings.map((f) => f.provider))].join(', ');
  return {
    status: worst,
    headline,
    summary:
      findings.length === 1
        ? findings[0].recommendation
        : `${findings.length} signals on ${names}. Start with the first recommendation below.`,
    findings,
  };
}
