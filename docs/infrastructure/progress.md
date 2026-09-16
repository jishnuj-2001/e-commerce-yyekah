# Infrastructure progress tracker

> Historical pilot tracker retained for context; its release-branch and `db push` rows are superseded by [release-runbook.md](./release-runbook.md) and the immutable promotion workflows.

Living checklist for **AWS/CDK, deploy, ops, and vendor wiring**. Update when infra or deploy behavior changes.

**Current phase:** **0 — egg dev** (local + AWS `env=dev` dogfood)  
**Target AWS budget:** ~$30–40/mo pilot (often ~$35–50 with ALB)  
**Last updated:** 2026-08-28

Related: [operations.md](./operations.md) · [platform-phases.md](../roadmap/platform-phases.md) · [github-actions.md](./github-actions.md)

---

## Phase summary

| Phase | Goal | Infra status | Doc status |
|-------|------|--------------|------------|
| **0 — Now** | Dev dogfood on AWS | **Live** on `dev` | **Done** |
| **1 — Stable release** | Predictable releases, expand-only DB | Stack same; **process gaps** | Runbook **done**; script gaps remain |
| **2 — Paying customers** | Deploy uptime, custom domain | Not started | Planned |
| **3 — Growth** | Scale, WAF, Neon paid | Not started | Planned |
| **4 — Mature** | NAT, RETAIN, compliance | Not started | Planned |

Profit-gated: no Phase 3+ until metrics or revenue justify.

---

## Current — implemented (code / AWS `dev`)

### CDK stacks (`infrastructure/lib/`)

| Item | Status | Notes |
|------|--------|-------|
| WebStack — storefront + console S3 + CloudFront | done | SPA rewrite function |
| AuthStack — Cognito pool, groups, 2 app clients | done | Self-sign-up; no MFA yet |
| StorageStack — media S3 + CloudFront OAC | done | Prod RETAIN on media; not on web buckets |
| ApiStack — ECS Fargate, ALB, ECR, API CloudFront | done | 256 CPU, 512 MiB, 1 task |
| Secrets Manager — Neon, JWT, Razorpay, Resend, Delhivery, MSG91 | done | MSG91 secret needs CDK deploy once |
| Non-prod dogfood env (`TEST_OTP`, Delhivery sim, staging URLs) | done | `api-stack.ts` when `env != prod` |
| Route53 + ACM custom domains | in progress | Hostinger DNS + ACM us-east-1 (no Route53 zone); see custom-domain-dev.md |
| WAF on CloudFront | not started | Defer to Phase 3 / abuse |
| WebStack RETAIN / no auto-delete (prod) | not started | **Required before prod** |
| Private subnets + NAT | not started | Defer Phase 4 |
| ECS auto-scaling | not started | |
| Neon mgmt secret `yyekah/{env}/neon-mgmt` | done | Usage polling (not DATABASE_URL) |
| ECS explicit serviceName + CloudWatch IAM | done | Provider Fargate metrics |
| CloudWatch alarms (5xx, unhealthy) | not started | |

### Deploy pipeline

| Item | Status | Notes |
|------|--------|-------|
| GHA **YYEKAH · Deploy · Dev** (manual, `Release_Dev`) | done | |
| `scripts/deploy-dev.sh` — API → storefront → console → smoke | done | Sequential `set -e` |
| Optional CDK in GHA (`run_cdk`, default false) | done | |
| Vendor secrets sync on deploy (Razorpay, Resend, Delhivery, MSG91) | done | |
| **`prisma db push` on deploy** | done (current) | **Target:** `migrate deploy` |
| ECR tag `:latest` only | done (current) | **Target:** git SHA tags |
| Auto rollback on failure | not started | Manual redeploy only |
| ECS deployment circuit breaker | not started | |
| `minHealthyPercent` / zero-downtime (2 tasks) | not started | Brief API blip today |
| Deploy SHA in GHA job summary | not started | |
| CI gate before deploy | not started | |
| `deploy-dev.ps1` parity with bash flags | not started | PS1 always runs CDK |
| **Release_Staging** / **Release_Prod** workflows | not started | |
| Smoke skips when `deploy_api`/`deploy_web` false | not started | Can mislead |

### Runtime / app guards (cost + abuse)

| Item | Status | Notes |
|------|--------|-------|
| Nest throttler (global + OTP/checkout/payments) | done | $0 AWS |
| `TEST_OTP` + `OTP_DEV_CODE` on dev ECS | done | No Resend/MSG91 on login OTP |
| Console Messages — pause outbound, per-event toggles | done | Moved to Settings → Messaging |
| Console **Providers** (`/providers`) — polled usage + analytics | done | Resend/MSG91/Neon/ECS APIs |
| Razorpay webhook signature verify | done | |
| Delhivery sim on non-prod | done | |
| `BUILD_ID` / SHA in `/api/health` | not started | |
| `NEXT_PUBLIC_BUILD_ID` in console footer | not started | |
| WAF / Redis distributed rate limits | not started | Defer |

### Documentation (ops plan)

| Doc | Status |
|-----|--------|
| [operations.md](./operations.md) — runbook | done |
| [github-actions.md](./github-actions.md) — deploy, rollback, order | done |
| [aws-overview.md](./aws-overview.md) — cost posture | done |
| [secrets.md](./secrets.md) — env map + SM | done |
| [resend.md](./resend.md) — plans + cost control | done |
| **This tracker** ([progress.md](./progress.md)) | done |

---

## Phase 1 — stable release (next process + small impl)

**Goal:** Same AWS stack; predictable releases without replatform.

| Item | Status | Owner / trigger |
|------|--------|-----------------|
| `migrate deploy` in `deploy-dev.sh` (not `db push`) | not started | Before staging/prod |
| Expand-only migration PR checklist | not started | Process |
| CI grep migrations for `DROP` / unsafe SQL | not started | Optional |
| Git SHA → ECR tag + `BUILD_ID` env | not started | |
| SHA in GHA job summary + health endpoint | not started | |
| Console footer build id | not started | |
| Manual rollback playbook exercised once | not started | Ops |
| AWS Cost Explorer review after 1st month | not started | Ops |
| AWS Budgets alert ~$50 | not started | Ops |

---

## Phase 2 — first paying customers

| Item | Status | Est. cost impact |
|------|--------|------------------|
| Custom domain + ACM on CloudFront | in progress | Dev: `dev` / `console.dev` / `api.dev` · Hostinger CNAMEs |
| Cognito MFA for console staff | not started | |
| Tune `minHealthyPercent` for rolling deploy | not started | |
| Optional 2nd Fargate task on deploy days | not started | +~$12–18/mo |
| Resend Pro ($20/mo) if &gt;100 emails/day | not started | Vendor |
| `TEST_OTP=false` + live MSG91 on prod | not started | Per SMS |
| Delhivery live (`DELHIVERY_SIM_*=false`) | not started | API + wallet |

---

## Phase 3 — growth (profit-gated)

| Item | Status | Est. cost impact |
|------|--------|------------------|
| WAF on API + console CloudFront | not started | ~$5+/mo |
| ECS auto-scale 1→2 tasks | not started | +Fargate |
| Neon paid / scale tier | not started | Vendor |
| CloudWatch log retention 30d | not started | Small |
| Gate deploy on CI green | not started | |

---

## Phase 4 — mature

| Item | Status | Est. cost impact |
|------|--------|------------------|
| WebStack S3 RETAIN (prod) | not started | |
| Private subnets + NAT | not started | +~$32+/mo NAT |
| VPC endpoints | not started | |
| TLS CloudFront → ALB origin | not started | |
| Secret rotation automation | not started | |
| GuardDuty / CloudTrail | not started | |
| API Gateway vs ALB cost experiment | not started | Only if ALB dominates bill |

---

## Environment matrix

| Env | Branch | GHA Environment | CDK `env` | Deploy workflow | DB migrate today |
|-----|--------|-----------------|-----------|-----------------|----------------|
| **dev** | `Release_Dev` | `dev` | `dev` | Deploy · Dev | `db push` |
| **staging** | `Release_Staging` | not wired | `staging` | not wired | — |
| **prod** | `Release_Prod` | not wired | `prod` | not wired | — |

Each env must use its own Neon `DATABASE_URL` — never cross-migrate.

---

## Vendor integration status (`dev`)

| Vendor | SM secret | ECS inject | Dogfood mode |
|--------|-----------|------------|--------------|
| Neon | `yyekah/dev/neon-database-url` | yes | Deploy sync from GHA |
| Customer JWT | `yyekah/dev/customer-jwt` | yes | Auto-generated |
| Razorpay | `yyekah/dev/razorpay` | yes | `rzp_test_*` expected |
| Resend | `yyekah/dev/resend` | yes | Free tier; mock if unset |
| Delhivery | `yyekah/dev/delhivery` | yes | Staging + sim |
| MSG91 | `yyekah/dev/msg91` | yes | `TEST_OTP=true` on ECS |

---

## How to update this file

1. When CDK/deploy changes land → update **Current — implemented** and phase tables.
2. When a Phase 1 item ships → move row to **Current** with `done`.
3. Bump **Last updated** date at top.
4. Link PR or commit in Notes column when helpful.

**Do not** duplicate product feature tracking here — use [platform-phases.md](../roadmap/platform-phases.md) for app/console/storefront work.
