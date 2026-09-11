# Infrastructure overview (AWS + Neon)

**Operations runbook:** [operations.md](./operations.md) — deploy, migrations, rollback, cost control, vendor abuse prevention.

**Infra progress tracker:** [progress.md](./progress.md) — current vs future changes by phase.

## Chosen building blocks

| Concern | Choice | Notes |
|---------|--------|--------|
| Identity | **Amazon Cognito** | Customer + staff (groups or separate app clients) |
| Object storage | **S3** | Product images, CMS assets, exports |
| CDN | **CloudFront** (recommended) | Public read for media |
| Database | **Neon Postgres** | Managed, branching; not RDS in Phase 1 |
| API compute | **ECS Fargate** *or* **Lambda + API Gateway** | Prefer Fargate for long-running Nest/Express; Lambda OK if designed for it |
| Frontends | Amplify Hosting, S3+CloudFront, or Vercel | **Two separate apps/deploys** (`storefront-ui`, `console-ui`) |
| IaC | **AWS CDK** in `infrastructure/` | Cognito, S3, CF, compute, secrets, DNS |
| Secrets | Secrets Manager / SSM | Neon URL, payment keys, Cognito ids |

---

## Cognito model (implemented: Option B)

**Two user pools** — staff vs shoppers — so staff MFA and customer passwordless email OTP do not conflict on one pool.

| Pool | App client | Sign-in |
|------|------------|---------|
| `yyekah-staff-{env}` | Console | Email + password (SRP). MFA later. |
| `yyekah-customers-{env}` | Storefront | Passwordless **EMAIL_OTP** (`USER_AUTH`). No SMS until India DLT. |

Backend env: `COGNITO_STAFF_USER_POOL_ID`, `COGNITO_CUSTOMER_USER_POOL_ID`, `COGNITO_CLIENT_ID_CONSOLE`, `COGNITO_CLIENT_ID_STOREFRONT`. Legacy `COGNITO_USER_POOL_ID` = staff pool.

**Storefront auth modes** (`STOREFRONT_TEST_AUTH`):

- `false` (default) — Cognito customer pool **CUSTOM_AUTH** + Brevo branded **6-digit** OTP → `POST /auth/cognito/complete` → HttpOnly cookies.
- `true` — API OTP path; Nest still emails a **random** 6-digit via Brevo (never `123456`). CI storefront builds may keep the public flag true with `EMAIL_TRANSPORT=mock`.

**Transactional email** (orders, support, OTP) uses **Brevo** from **`hello@yyekah.com`**. See [brevo.md](./brevo.md).

Shopper OTP is sent by CreateAuthChallenge Lambda (not managed Cognito `EMAIL_OTP`).

**SMS / DLT (deferred):** enable `smsOtp` on customer pool only after India DLT entity + template IDs via Cognito **EUMS** path (`InEntityId`, `InTemplateId`). Staff MFA SMS uses the same DLT registration when enabled.

API validates staff JWT on `/admin/*`; customer session on `/me/*` via `CustomerAuthGuard`.

Console callback URLs: `console.*` only. Storefront callbacks: `www.*` / shop origin only.

### Frontend hosting

- `storefront-ui` → e.g. `www.yyekah.com` (or Amplify/Vercel project A)
- `console-ui` → e.g. `console.yyekah.com` (project B)
- Separate env vars, Cognito client ids, and CORS origins for each
- Shared backend URL only (e.g. `api.yyekah.com`)

---

## S3 layout

Private bucket (`MEDIA_BUCKET`); public reads via CloudFront OAC. Public URLs are `https://{MEDIA_CDN_DOMAIN}/{key}` (`assets.dev.yyekah.com` when custom domains are on).

```
products/{slug}/{uuid}.webp
collections/{slug}/cover.webp
collections/{slug}/hero.webp
collections/{slug}/hero-mobile.webp
collections/{slug}/story-01.webp
collections/{slug}/reel-01.webp
collections/{slug}/lookbook-01.webp
collections/{slug}/craft-01.webp
collections/{slug}/hero.mp4          # optional loops; same basename as poster
models/{handle}/{uuid}.webp
brand/
site/
reviews/
cms/
invoices/{orderNumber}.pdf           # server-uploaded; not in Media library
```

- Uploads via **presigned PUT** from API (nested folders allowed)
- Virus scanning / image transform can wait  

---

## Neon

- Projects: `yyekah-dev`, `yyekah-prod` (or one project, two branches)
- Migrations owned by `backend` (Prisma/Drizzle migrate in CI)
- Connection string in Secrets Manager; never in CDK plaintext
- Enable connection pooling (Neon pooler) for serverless if used

CDK does **not** provision Neon; document the secret name CDK expects.

---

## Suggested CDK stacks

```
infrastructure/
  bin/app.ts
  lib/
    network-stack.ts      # optional VPC if Fargate needs it
    auth-stack.ts         # Cognito pool, clients, groups
    storage-stack.ts      # S3 + CloudFront
    api-stack.ts          # Fargate/Lambda, ALB/APIGW, env secrets
    dns-stack.ts          # Route53 + certs (when domains ready)
```

Outputs: Cognito ids, media bucket name, CDN domain, API URL — consumed by frontends via env.

---

## Payments & logistics (integrate, don’t build)

Wire as adapters in the API (not CDK core):

- Payments: Razorpay / PayU / Stripe (India-first pick later)
- Shipping: Delhivery / Shiprocket / manual AWB entry in console first

Webhooks → API → update order status; verify signatures.

---

## Observability (minimum)

- CloudWatch logs for API  
- Alarms: 5xx rate, unhealthy target  
- Optional: Sentry on Next + API  

Skip full APM until traffic justifies it.

---

## Cost posture (early / small scale)

Target **~$30–40/month AWS** at pilot (Neon and vendors separate). **Honest range:** often **$35–50** because ALB is ~$16–22/mo alone.

| Component | Pilot choice | Saves money | Trade-off |
|-----------|--------------|-------------|-----------|
| API compute | 1 Fargate 256 CPU / 512 MiB | vs multi-task | Brief API blip on deploy |
| Networking | Public subnets, **no NAT** | ~$32+/mo | Tasks have public IPs (SG restricted) |
| API edge | ALB + CloudFront | — | ALB hourly cost; stable CF origin |
| Database | Neon (not RDS) | Free/launch tier | External DB; use pooler in prod |
| Frontends | S3 + CloudFront static export | Pennies at low traffic | No SSR on AWS |
| Identity | Cognito MAU free tier | $0 early | MFA/WAF later |

**Defer until profit/metrics justify:** NAT, private subnets, WAF, GuardDuty, multi-AZ, 2+ permanent Fargate tasks, ElastiCache for rate limits.

**Upgrade triggers:**

- Sustained API CPU >70% or latency SLO breach → second task or larger task size
- Abuse/bot traffic → WAF (~$5+/mo)
- Prod go-live → custom domain, WebStack RETAIN, Cognito MFA

**Keep for first prod (do not replatform prematurely):** CloudFront → ALB → ECS. Scaling is incremental CDK changes, not a platform swap.

Phase-wise roadmap and ALB rationale: [operations.md](./operations.md).

For 0–100 orders/day expect low spend if you:

- Use Neon free/launch tier appropriately  
- One small Fargate task or modest Lambda  
- S3 + CF for media  
- Cognito MAU in free tier initially  

Avoid always-on multi-AZ everything until revenue supports it; keep **prod** single-region, backups on Neon, multi-AZ later.

---

## Security checklist

- [ ] Staff console behind Cognito + HTTPS only  
- [ ] No public DB; Neon allowlist / pooled + strong password  
- [ ] Presigned uploads with content-type/size limits  
- [ ] Secrets rotated; no keys in git  
- [ ] CORS locked to storefront + console origins  
- [ ] Admin routes group-checked server-side  
