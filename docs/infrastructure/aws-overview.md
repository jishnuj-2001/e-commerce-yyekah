# Infrastructure overview (AWS + Neon)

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

## Cognito model

**Option A (simpler for Phase 1):** one User Pool, **two App Clients** (`storefront`, `console`) — one client per separate frontend app — groups: `customer` (default), `OWNER`, `ADMIN`, `OPS`, `VIEWER`.

**Option B:** separate pools for customers vs staff (cleaner isolation; slightly more CDK).

Recommendation: **Option A** until staff/customer policies diverge.

API validates JWT on every request; `/admin/*` requires staff groups. Console app client callback URLs point only at `console.*`; storefront client only at `www.*` / shop origin.

### Frontend hosting

- `storefront-ui` → e.g. `www.yyekah.com` (or Amplify/Vercel project A)
- `console-ui` → e.g. `console.yyekah.com` (project B)
- Separate env vars, Cognito client ids, and CORS origins for each
- Shared backend URL only (e.g. `api.yyekah.com`)

---

## S3 layout

```
s3://yyekah-{env}-media/
  products/{productId}/{uuid}.webp
  cms/{page}/{uuid}.webp
  exports/{date}/orders.csv
```

- Private bucket; uploads via **presigned PUT** from API  
- Public reads via CloudFront OAC  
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

## Cost posture (early)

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
