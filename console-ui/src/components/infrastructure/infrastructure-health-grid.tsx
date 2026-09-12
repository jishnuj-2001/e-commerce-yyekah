import { consoleApi } from "@/lib/api";
import { ROUTES } from "@/lib/routes";

export type HealthRow = {
  id: string;
  label: string;
  status: string;
  detail: string;
  tone?: "olive" | "gold" | "danger" | "terracotta";
  href?: string;
};

function toneFromSeverity(severity?: string): HealthRow["tone"] {
  if (severity === "ok" || severity === "healthy" || severity === "info") return "olive";
  if (severity === "warn" || severity === "warning" || severity === "high") return "gold";
  if (severity === "critical" || severity === "error") return "danger";
  return undefined;
}

function joinBits(...parts: Array<string | null | undefined | false>): string {
  return parts.filter((p): p is string => Boolean(p)).join(" · ");
}

function fmtBytes(n?: number): string | null {
  if (n == null) return null;
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(1)} GB`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)} MB`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)} KB`;
  return `${n} B`;
}

export function buildHealthRows(
  providers: Awaited<ReturnType<typeof consoleApi.getProvidersStatus>>,
  payments: Awaited<ReturnType<typeof consoleApi.getPaymentsStatus>> | null,
  shipping: Awaited<ReturnType<typeof consoleApi.getShippingStatus>> | null,
): HealthRow[] {
  const next: HealthRow[] = [];

  const brevo = providers.brevo;
  next.push({
    id: "brevo",
    label: "Email (Brevo)",
    status: brevo?.configured
      ? brevo.relayEnabled === false
        ? "Relay off"
        : "Connected"
      : "Not configured",
    detail:
      joinBits(
        brevo?.creditsRemaining != null
          ? `${brevo.creditsRemaining} credits`
          : null,
        brevo?.planType ? brevo.planType : null,
        brevo?.sentLast24h != null ? `${brevo.sentLast24h} sent · 24h` : null,
        brevo?.sentLast30d != null ? `${brevo.sentLast30d} sent · 30d` : null,
        brevo?.delivered24h != null
          ? `${brevo.delivered24h} delivered · 24h`
          : null,
        brevo?.domainAuthenticated === true
          ? "domain ok"
          : brevo?.domainAuthenticated === false
            ? "domain unverified"
            : null,
        brevo?.configured
          ? brevo.helloSenderActive === false
            ? "hello@ inactive"
            : "hello@yyekah.com"
          : null,
        brevo?.transport === "mock" ? "Mock transport" : null,
      ) || "—",
    tone: brevo?.configured
      ? brevo.error
        ? "gold"
        : toneFromSeverity(brevo.severity)
      : "terracotta",
  href: ROUTES.settingsInfrastructure,
  });

  const neon = providers.neon;
  next.push({
    id: "neon",
    label: "Database (Neon)",
    status: neon?.configured ? "Connected" : "Not configured",
    detail:
      joinBits(
        neon
          ? `${neon.computeCuHours ?? 0} / ${neon.computeLimit ?? "—"} CU-h`
          : null,
        neon
          ? `${neon.storageGb?.toFixed(1) ?? "—"} / ${neon.storageLimit ?? "—"} GB`
          : null,
        neon
          ? `${neon.transferGb?.toFixed(2) ?? "—"} / ${neon.transferLimit ?? "—"} GB xfer`
          : null,
        neon?.dbLatencyMs != null ? `${neon.dbLatencyMs}ms` : null,
      ) || "—",
    tone: neon?.configured
      ? toneFromSeverity(neon.severity)
      : "terracotta",
  });

  const ecs = providers.aws?.ecs;
  next.push({
    id: "ecs",
    label: "API (ECS)",
    status: ecs?.configured ? "Running" : "Local",
    detail: ecs?.configured
      ? joinBits(
          `CPU ${ecs.cpuPct ?? "—"}%`,
          `mem ${ecs.memoryPct ?? "—"}%`,
          `${ecs.desiredCount} task${ecs.desiredCount === 1 ? "" : "s"}`,
          `${ecs.taskCpu} CPU · ${ecs.taskMemoryMiB} MiB`,
          ecs.p95LatencyMs != null ? `p95 ${ecs.p95LatencyMs}ms` : null,
          ecs.recommendation,
        )
      : "No ECS cluster in this environment",
    tone: ecs?.configured ? toneFromSeverity(ecs.severity) : undefined,
  });

  const alb = providers.aws?.alb;
  next.push({
    id: "alb",
    label: "Load balancer",
    status: alb?.configured ? "Healthy" : "Local",
    detail: alb?.configured
      ? joinBits(
          alb.p95LatencyMs != null ? `p95 ${alb.p95LatencyMs}ms` : null,
          alb.requestCount != null ? `${alb.requestCount} req · 1h` : null,
          `${alb.target5xx ?? 0} 5xx`,
        )
      : "No ALB in this environment",
    tone: alb?.configured ? toneFromSeverity(alb.severity) : undefined,
  });

  const s3 = providers.aws?.s3;
  next.push({
    id: "s3",
    label: "Media (S3)",
    status: s3?.configured ? "Connected" : "Local",
    detail: s3?.configured
      ? joinBits(
          fmtBytes(s3.sizeBytes),
          s3.objectCount != null ? `${s3.objectCount} objects` : null,
          s3.requests24h != null ? `${s3.requests24h} req · 24h` : null,
        ) || s3.bucket || "—"
      : "No media bucket in this environment",
    tone: s3?.configured ? toneFromSeverity(s3.severity) : undefined,
  });

  const staffAuth = providers.aws?.cognitoStaff ?? providers.aws?.cognito;
  const customerAuth = providers.aws?.cognitoCustomer;
  next.push({
    id: "auth",
    label: "Auth",
    status:
      staffAuth?.configured || customerAuth?.configured ? "Connected" : "Local",
    detail:
      joinBits(
        staffAuth?.configured
          ? `staff ${staffAuth.signInSuccesses ?? 0} sign-in · ${staffAuth.tokenRefreshSuccesses ?? 0} refresh`
          : null,
        customerAuth?.configured
          ? `customer ${customerAuth.signInSuccesses ?? 0} sign-in · ${customerAuth.tokenRefreshSuccesses ?? 0} refresh`
          : null,
      ) || "No user pool in this environment",
    tone:
      staffAuth?.configured || customerAuth?.configured
        ? toneFromSeverity(staffAuth?.severity)
        : undefined,
  });

  for (const cf of providers.aws?.cloudfront ?? []) {
    if (!cf.configured) continue;
    const slug = (cf.label || cf.distributionId || "cdn")
      .toLowerCase()
      .replace(/\s+/g, "-");
    next.push({
      id: `cf-${slug}`,
      label: `CDN (${cf.label || "CloudFront"})`,
      status: cf.configured ? "Connected" : "Local",
      detail: cf.configured
        ? joinBits(
            cf.requests24h != null ? `${cf.requests24h} req · 24h` : null,
            fmtBytes(cf.bytesDownloaded),
            cf.errorRatePct != null ? `${cf.errorRatePct}% errors` : null,
          ) || cf.distributionId || "Wired"
        : "No distribution in this environment",
      tone: cf.configured ? toneFromSeverity(cf.severity) : undefined,
    });
  }

  if (payments) {
    next.push({
      id: "razorpay",
      label: "Razorpay",
      status: payments.configured
        ? payments.paymentsDisabled
          ? "Disabled"
          : payments.mode === "test"
            ? "Test mode"
            : "Live"
        : "Not configured",
      detail: payments.keyIdPrefix
        ? `Key ${payments.keyIdPrefix}…`
        : "Checkout payments",
      tone: !payments.configured
        ? "danger"
        : payments.paymentsDisabled
          ? "gold"
          : "olive",
      href: ROUTES.settingsPayments,
    });
  }

  if (shipping) {
    next.push({
      id: "delhivery",
      label: "Delhivery",
      status: shipping.delhiveryTokenConfigured
        ? "Connected"
        : "Not configured",
      detail: (shipping.baseUrl || "").includes("staging")
        ? "Staging API"
        : "Production API",
      tone: shipping.delhiveryTokenConfigured ? "olive" : "danger",
      href: ROUTES.settingsShipping,
    });
  }

  if (providers.outboundPaused) {
    next.push({
      id: "outbound",
      label: "Outbound mail",
      status: "Paused",
      detail: "Transactional sends paused",
      tone: "gold",
    });
  }

  return next;
}

export function countAttentionItems(rows: HealthRow[]): number {
  return rows.filter(
    (r) =>
      r.tone === "gold" ||
      r.tone === "danger" ||
      r.tone === "terracotta" ||
      r.id === "outbound",
  ).length;
}
