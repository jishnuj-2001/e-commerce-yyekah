# Operations runbook (small scale)

> Historical pilot reference. For current releases, migrations, rollback, environment setup, and recovery use [release-runbook.md](./release-runbook.md), [rollback-runbook.md](./rollback-runbook.md), [environment-bootstrap.md](./environment-bootstrap.md), and [disaster-recovery.md](./disaster-recovery.md). Do not use the legacy `db push` or mutable-image instructions below.

YYEKAH pilot ops: architecture, deploy, migrations, rollback, cost control, and failure playbooks. **Documentation only** — implementation improvements (SHA in health, `migrate deploy` in deploy script, WAF, zero-downtime) are listed under [Future improvements](#future-improvements).

**Progress tracker:** [progress.md](./progress.md) — current vs planned infra changes by phase.

Related: [secrets.md](./secrets.md) · [github-actions.md](./github-actions.md) · [aws-overview.md](./aws-overview.md) · [resend.md](./resend.md)

---

## Architecture

```mermaid
flowchart TB
  subgraph browsers [Browsers]
    SF[Storefront CF]
    CO[Console CF]
  end
  subgraph aws [AWS ap-south-1]
    ACF[API CloudFront]
    ALB[ALB HTTP]
    ECS[ECS Fargate 1 task]
    SM[Secrets Manager]
    S3W[S3 storefront console]
    S3M[S3 media CF]
    Cognito[Cognito]
  end
  Neon[(Neon Postgres)]
  Vendors[Razorpay Resend MSG91 Delhivery]

  SF --> S3W
  CO --> S3W
  browsers --> ACF --> ALB --> ECS
  ECS --> SM
  ECS --> S3M
  ECS --> Neon
  ECS --> Vendors
  CO --> Cognito
```

**CDK stacks** (`infrastructure/lib/`): Web (static UIs), Auth (Cognito), Storage (media), Api (ECS + ALB + ECR + secrets + API CloudFront).

**API path:** Browser → CloudFront (HTTPS) → ALB (stable DNS) → Fargate task (public IP changes on redeploy).

### Why ALB with one task?

ALB is not mainly for multi-task load balancing at pilot scale. It is the **stable origin** for API CloudFront. Without it, task IPs change on every deploy and CloudFront origins break. It also provides health checks and connection draining.

**Recommendation:** Keep ALB + CloudFront + ECS for first prod. Revisit API Gateway or App Runner only if Cost Explorer shows ALB dominates at very low traffic after ~1 month.

---

## Phase-wise roadmap

**AWS budget target:** ~$30–40/mo at pilot (Neon and vendors separate). **Honest note:** ALB alone is often ~$16–22/mo; total AWS is often **$35–50**.

| Phase | Goal | Infra | Est. AWS | Security / UX |
|-------|------|-------|----------|----------------|
| **0 — Now** | Local + AWS dev dogfood | 1 Fargate 256/512, ALB, CF×4, SM, Nest throttler | ~$35–50 | HTTPS on CF, Cognito, secrets in SM, webhook verify, app rate limits |
| **1 — Stable release** | Predictable releases | Same stack; process: `migrate deploy`, release checklist | Same | Expand-only migrations; API-before-UI; manual rollback |
| **2 — Paying customers** | Better deploy uptime | `minHealthyPercent`; optional 2nd task on deploy days | ~$45–70 if 2 tasks | Custom domain + ACM; Cognito MFA for staff |
| **3 — Growth** | Spikes / more orders | Auto-scale; Neon paid; WAF on API CF | +$15–40 | WAF rate limits; longer logs |
| **4 — Mature** | Compliance | NAT, private subnets, WebStack RETAIN | +$50+/mo | Full prod hardening |

**Profit-gated rule:** No Phase 3+ spend until revenue or metrics justify (CPU >70%, checkout errors, abuse).

| Scale trigger | Change | Replatform? |
|---------------|--------|-------------|
| More concurrent users | `desiredCount: 2`, auto-scaling | No |
| Deploy blips hurt | `minHealthyPercent`, 2 tasks | No |
| CPU/memory pressure | Task 512→1024 MiB in CDK | No |
| Abuse / sale spike | WAF on CloudFront | No |
| ALB cost vs tiny traffic | Evaluate API Gateway + ECS | Yes — only then |

---

## Where configuration lives

| Surface | Source |
|---------|--------|
| Local API | `backend/.env` |
| ECS API | `infrastructure/lib/api-stack.ts` + Secrets Manager `yyekah/{env}/*` |
| Deploy | GitHub Environment secrets → `scripts/deploy-dev.sh` → SM → ECS |
| Deployed UIs | `NEXT_PUBLIC_*` baked at build from CloudFormation outputs |

See [secrets.md](./secrets.md) for the full variable table.

---

## Deploy pipeline (current behavior)

**Trigger:** Manual — Actions → **YYEKAH · Deploy · Dev** from **`Release_Dev`** only.

**Script:** `scripts/deploy-dev.sh` (GHA and Linux). Windows: `scripts/deploy-dev.ps1` (always runs CDK; differs slightly).

### Order (sequential, `set -e`)

| Step | What |
|------|------|
| 1 | Optional CDK (`RUN_CDK=true`, default **false** in GHA) |
| 2 | Sync vendor secrets to Secrets Manager (if env vars set) |
| 3 | **`npx prisma db push`** on env `DATABASE_URL` |
| 4 | **API:** docker build → ECR `:latest` → ECS `force-new-deployment` → `wait services-stable` |
| 5 | **Storefront:** build → `s3 sync --delete` → CloudFront invalidation |
| 6 | **Console:** build → `s3 sync --delete` → CloudFront invalidation |
| 7 | **Smoke:** API `/health`, storefront HTTP 200, console HTTP 200 |

**Target order for promoted envs:** `migrate deploy` → API → storefront → console → smoke (see [Migrations](#migrations)).

### If one step fails

| Fails at | Later steps | Live state |
|----------|-------------|------------|
| DB push | Stops | DB unchanged or partial |
| API | Web skipped | DB may be ahead; old API |
| Storefront | Console skipped | New API; old shop |
| Console | Smoke skipped | API + shop new; console old |
| Smoke | Job red | **All may already be deployed** — no auto-revert |

**No automatic rollback.** Deploying API + UIs together does not auto-revert on failure.

### ECS sizing changes

Normal deploy does **not** change CPU/RAM/`desiredCount` (currently 256 CPU, 512 MiB, 1 task). Change via **CDK + `run_cdk=true`** or ECS console. Code-only deploy only restarts tasks with the same task definition.

---

## Release checklist

One release = **one git SHA** on the release branch.

| Step | Order | Can run alone? |
|------|-------|----------------|
| `prisma migrate deploy` (target) / `db push` (today) | 1 | Yes — careful |
| API deploy + ECS stable | 2 | Yes (API-only release) |
| Storefront S3 sync | 3 | Only if API compatible |
| Console S3 sync | 4 | Only if API compatible |
| Smoke + record SHA in job summary | 5 | — |

**Rule:** API before UI when UI depends on new API. Never UI-before-API for coordinated releases.

---

## Migrations

### `db push` vs `migrate deploy`

| | `db push` (deploy today) | `migrate deploy` (target) |
|--|---------------------------|---------------------------|
| Input | `schema.prisma` | `backend/prisma/migrations/*.sql` |
| Tracking | Ad hoc sync | `_prisma_migrations` per Neon DB |
| Use | **Local dev** | **Dev AWS, staging, prod** |

### Developer workflow

1. `npx prisma migrate dev --name descriptive_name` locally
2. Commit `prisma/migrations/*` + `schema.prisma`
3. PR → merge to release branch
4. Deploy job runs **`migrate deploy`** against **that env’s** `DATABASE_URL` only
5. Then API → UIs

**Never** run staging/prod migrate with another env’s URL.

### Expand-only rules (online deploys)

| Change | Safe online? |
|--------|--------------|
| Add nullable column / new table | Yes |
| Add column with default | Usually yes |
| Rename / change type | No — expand → deploy code → contract |
| Drop column / table | No — stop code usage first |
| Heavy backfill | No — off-peak script |

**PR checklist:** expand-only? Any `DROP` / `ALTER TYPE` needs multi-step plan and extra review.

### Staging DB behind dev

Each env has its own Neon database. If dev deployed more often, staging schema lags. Fix: deploy `Release_Staging` with `migrate deploy` on **staging** URL, then API + UIs from same SHA. Do not copy dev DB dumps to staging/prod without ops review.

### Migration succeeded, deploy failed

1. Do not expect migrations to undo — `migrate deploy` is idempotent (re-run is safe but won’t roll back)
2. Fix deploy and **re-run API deploy** (usual fix)
3. Emergency: Neon PITR restore + redeploy last good code SHA

---

## Rollback (manual)

| Asset | Procedure |
|-------|-----------|
| **Code (API + UIs)** | Re-run deploy workflow checkout at previous **known-good SHA** on release branch |
| **ECR** | Today only `:latest` — git SHA is source of truth for rollback |
| **S3 UIs** | Rebuild + sync from previous SHA (`s3 sync --delete` has no built-in rollback) |
| **Database** | Forward-fix or Neon PITR — do not rely on Prisma down migrations in prod |

### Split-release playbooks

| Scenario | Risk | Fix |
|----------|------|-----|
| API deployed, UI not | Low if API backward compatible | Deploy web + CF invalidation |
| **UI deployed, API not** | **High** | Deploy API immediately (same SHA) or rollback UI to previous SHA |
| Different SHAs live | Variable | Redeploy both from one `git_ref` |

---

## Deployment versioning (today vs target)

**Today:** ECR `:latest`; `/api/health` has no `buildId`; UIs show no version. **Nothing to type manually.**

**Target (future):** GHA `github.sha` → ECR tag, API `BUILD_ID` env, `NEXT_PUBLIC_BUILD_ID` in console footer, SHA in job summary. Optional git tag `v0.2.0` for humans only.

---

## Customer impact during deploy

| Component | Customer impact (current) | Duration |
|-----------|---------------------------|----------|
| API (1 task, `minHealthyPercent: 0`) | Checkout/login/OTP may fail | ~30–120s |
| Storefront / console | Stale cached assets possible | ~1–2 min |
| Breaking DB migration | 5xx until fixed | Until rollback/fix |

**Mitigation:** Deploy off-peak; backward-compatible migrations only; API before UI. Major releases: short maintenance window (e.g. Tue 2–3 AM IST) is acceptable at pilot scale.

**Future zero-downtime:** 2 tasks + `minHealthyPercent: 100` (~2× Fargate cost).

---

## Rate limiting and overload

### Application limits ($0 AWS)

| Layer | Limit |
|-------|-------|
| Global default | 300 req / 60s per IP |
| OTP | 5–10 / 60s |
| Checkout | 10–30 / 60s |
| Payments | 20–30 / 60s |
| Webhooks / health | Not throttled |
| Console `/admin/*` | Not throttled (staff) |

In-memory on one task; resets on task restart. Fine for 1 task; revisit with 2+ tasks.

### Paid edge options (defer)

WAF, ElastiCache for distributed limits, API Gateway throttling — add when abuse or sales justify cost.

### Operational guardrails

- Deploy off-peak; avoid CDK + full deploy during peak sales
- Neon **pooler** URL in prod
- No huge admin exports during checkout peak
- Webhook handlers idempotent (Razorpay retries)

---

## Vendor cost control

Deploy does **not** bulk-send email/SMS. Risk is runtime abuse, scripts, and misconfigured env.

### What can cost money

| Service | Risk |
|---------|------|
| **AWS SES** | Per-email; sandbox 200/day until prod access |
| **Neon** | Compute hours, connection storms |
| **Delhivery** | Live API + wallet when sim false |
| **Razorpay** | Live keys = real money |
| **AWS** | ALB hourly + egress, Fargate, S3 |

### App guards (no extra infra)

| Guard | Effect |
|-------|--------|
| `TEST_OTP=true` (dev ECS) | Fixed OTP; no SES on login |
| OTP rate limits (`EMAIL_OTP_MAX_*`) + HTTP throttle | Abuse limiting on login only |
| `outboundPaused` (Console → Providers) | Stops transactional/support email; **OTP still rate-limited** |
| Delhivery sim (non-prod) | No live shipping charges |
| `rzp_test_*` / `PAYMENTS_DISABLED` | No live capture in test |

### Operational rules

- Never run `backend/scripts/*` against prod with live keys
- `TEST_OTP=false` on prod only when SES identities verified
- Pause outbound on Providers before staging demos
- Watch **Console → Providers** for SES/AWS/Neon usage
- Optional: AWS Budgets alert ~$50

Details: [ses.md](./ses.md).

### Console Providers page

**Route:** `/providers` (replaces `/messages` and `/emails`).

Polls vendor APIs every 15 minutes (and on manual refresh):

| Card | Source |
|------|--------|
| Resend | Response headers + `GET /emails/metrics`; limits from `RESEND_DAILY_LIMIT` / `RESEND_MONTHLY_LIMIT` |
| MSG91 | `balance.php` wallet credits |
| Neon | `GET /projects/{id}` via `NEON_API_KEY` + `NEON_PROJECT_ID` |
| Fargate | CloudWatch ECS/ALB when `ECS_CLUSTER` + `ECS_SERVICE` set |

Message **analytics graphs** use internal `EmailSendLog` (not for quota %). Transport controls live in **Settings → Messaging**.

Skill: `.cursor/skills/providers-monitoring/`

### Env cost posture

| Env | Resend | MSG91 | Delhivery | Razorpay |
|-----|--------|-------|-----------|----------|
| Local | Mock / dev key | `TEST_OTP=true` | Sim | Test / mock |
| AWS dev | Secret; `TEST_OTP=true` | Same | Sim | `rzp_test_*` |
| Staging | Cautious; pause for demos | `TEST_OTP` until UAT | Staging + sim | Test |
| Prod | Verified domain; monitor cap | Live + DLT | Live when ready | Live |

---

## Before first prod traffic

- [ ] `TEST_OTP=false` only when Resend + MSG91 ready
- [ ] Resend domain verified; Free vs Pro decision
- [ ] Know how to pause outbound and disable OTP toggles (Settings → Messaging)
- [ ] Delhivery sim off only at shipping go-live
- [ ] Neon tier + pooler URL
- [ ] No smoke scripts scheduled against prod
- [ ] Cost alerts configured

---

## Deploy failure playbook

1. **Red after DB step** — Fix migration; redeploy. DB may be unchanged or partial.
2. **Red after API** — Schema may be ahead. Check ECS events + CloudWatch `/yyekah/{env}/api`. Re-run API deploy or rollback SHA.
3. **Red after web only** — API live, UI stale. Re-run with Deploy web only (or full web steps).
4. **Smoke green, users report issues** — Check Razorpay webhook dashboard, ECS task count, CF cache.
5. **No auto-rollback** — Operator acts.

How to run deploy: [github-actions.md](./github-actions.md).

---

## Other scenarios

| Scenario | Notes |
|----------|-------|
| CDK + app same night | Run CDK first; then app without CDK |
| JWT secret rotated | All customer sessions invalidated — plan re-login |
| Razorpay webhook during API blip | Razorpay retries — verify dashboard after deploy |
| Concurrent deploys | Queued (`yyekah-deploy-dev`); don’t double-deploy |
| CI red, manual deploy | Broken code can still ship — prefer CI green first |
| CF stale cache | Invalidation in script; users may need hard refresh |
| Cognito callback mismatch | Update app client URLs in CDK after new CF domains |
| Neon outage | Health `database: error`; wait for Neon |
| One-off `backend/scripts/*` | Manual ops only; never in deploy pipeline |

---

## Security maintenance calendar

| Cadence | Task |
|---------|------|
| Each deploy | Smoke health; confirm env secrets current |
| Monthly | Cognito users/groups; ECR scan; CloudWatch 5xx |
| Quarterly | Rotate Neon password; Razorpay webhook secret; IAM/OIDC review |
| Before prod | MFA for staff; custom domain; WebStack RETAIN in CDK |

| Item | Pilot/dev | Before prod go-live |
|------|-----------|-------------------|
| Secrets in SM | Yes | Yes |
| Cognito console | Yes | Yes + MFA |
| HTTPS | CF | CF + custom domain |
| WAF | Defer | Recommended |
| WebStack RETAIN | Defer | **Required** |

---

## Future improvements (not in this doc phase)

- ECR image tags by git SHA; `BUILD_ID` in health + console footer
- Replace `db push` with `migrate deploy` in `deploy-dev.sh`
- ECS circuit breaker; `minHealthyPercent` tuning; optional 2 tasks
- Gate deploy on CI green
- Align `deploy-dev.ps1` with bash flags
- WAF, WebStack prod RETAIN, staging/prod GHA workflows

---

## Quick links

| Doc | Topic |
|-----|-------|
| [github-actions.md](./github-actions.md) | How to deploy, rollback by SHA |
| [secrets.md](./secrets.md) | Env variables and SM names |
| [aws-overview.md](./aws-overview.md) | Building blocks and cost posture |
| [resend.md](./resend.md) | Email setup and plans |
| [delhivery.md](./delhivery.md) | Shipping sim and cutover |
