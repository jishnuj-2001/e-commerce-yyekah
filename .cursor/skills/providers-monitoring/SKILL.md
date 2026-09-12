---
name: providers-monitoring
description: Polls Brevo, AWS ECS, S3, Cognito, CloudFront, ALB, and Neon for YYEKAH usage hub. Use when implementing or debugging /providers, provider pollers, outbound pause, or infra alerts.
---

# Providers monitoring (YYEKAH)

## When to use

- Console **Settings → Infrastructure** (and Dashboard health grid) — AWS usage, Neon, Brevo, email analytics, outbound pause
- Backend `backend/src/modules/providers/` — pollers, cron, alerts
- CDK IAM for CloudWatch + Neon mgmt secret + Brevo secret `yyekah/{env}/brevo`

## Source of truth

| Metric | API | Notes |
|--------|-----|--------|
| Brevo credits / relay / domain | `GET /v3/account`, `GET /v3/senders`, `GET /v3/senders/domains` | REST **API key** (`xkeysib-`). SMTP keys (`xsmtpsib-`) fail. Leave Authorized IPs unlocked. |
| Brevo 24h / 30d delivery | `GET /v3/smtp/statistics/aggregatedReport` | Do not list blocked contacts (PII) |
| ECS CPU/memory | CloudWatch `AWS/ECS` | `ECS_CLUSTER`, `ECS_SERVICE` |
| ALB | `AWS/ApplicationELB` | `ECS_ALB_NAME` |
| S3 media | `AWS/S3` + `ListObjectsV2` on `MEDIA_BUCKET` | Bucket totals plus first-path prefix (`products`, `collections`, `models`, …) |
| Cognito staff | `AWS/Cognito` on `COGNITO_STAFF_USER_POOL_ID` | Sign-in / refresh 24h |
| Cognito customer | `AWS/Cognito` on `COGNITO_CUSTOMER_USER_POOL_ID` | Same metrics, second Auth line |
| CloudFront | `AWS/CloudFront` | Both `API_CLOUDFRONT_DIST_ID` and `MEDIA_CLOUDFRONT_DIST_ID` in history |
| API request volume | In-process interceptor | Staff / customer / public counts (not live sessions) |
| Overview verdict | `providers-overview.ts` | Healthy / Watch / Strained / Action needed + infra recommendations |
| Neon | Neon Management API | `NEON_API_KEY`, `NEON_PROJECT_ID` |
| Analytics graphs | `EmailSendLog` | Charts only — not vendor quota |

## Key files

| Path | Role |
|------|------|
| `backend/src/modules/providers/aws-usage.service.ts` | AWS bundle poller (dual Cognito, S3 prefixes, both CF dists) |
| `backend/src/modules/providers/providers-overview.ts` | Overview status + upgrade/throttle copy |
| `backend/src/modules/providers/brevo-usage.service.ts` | Brevo credits + stats |
| `console-ui/src/components/dashboard/dashboard-providers.tsx` | Home → Providers usage hub |
| `console-ui/src/app/settings/infrastructure/page.tsx` | Email settings + pause outbound |
| `docs/infrastructure/brevo.md` | Brevo setup, API vs SMTP keys, Authorized IPs, DNS, OTP |

## From addresses (Brevo)

| Category | Default |
|----------|---------|
| ORDERS / AUTH / SUPPORT / ANNOUNCEMENTS / CATALOG | `hello@yyekah.com` |
| Support Reply-To | `EMAIL_REPLY_TO=hello@yyekah.com` |

## Authorized IPs (Brevo dashboard)

Leave **block unknown IPs** off in Brevo → SMTP & API → Authorized IPs. ECS and the OTP lambda use changing public IPs; locking the list will 401 OTP and order mail. Auth is the REST API key in Secrets Manager; Nest also rejects mutating browser calls whose `Origin` is not in `CORS_ORIGINS`. This is not a YYEKAH console setting.

## Order emails

Only `ORDER_CONFIRMED` and `ORDER_CANCELLED`. No shipped/delivered YYEKAH email — Delhivery SMS to address phone.

## Outbound pause

`POST /admin/providers/outbound-pause` with `{ paused: boolean }`. OTP still sends (rate-limited).
