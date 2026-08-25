# Roadmap & phases

Aligned with a 3-person team and mock storefront → real commerce.

**Current tracker (Phase A–F):** [platform-phases.md](./platform-phases.md)

---

## Phase 0 — Now (done / in progress)

- [x] `storefront-ui` mock shop (brand UX, catalog mock, cart/checkout UI)
- [x] Docs for architecture, console scope, infra (this folder)
- [x] Empty scaffolds: `backend/`, `console-ui/`, `infrastructure/` (scaffolded in Phase 1)

---

## Phase 1 — Foundation (weeks 1–3)

**Goal:** real auth + DB + empty console shell + catalog read API.

1. [x] Decide backend: **NestJS modular monolith** — see [backend-decision](../architecture/backend-decision.md)
2. [x] CDK: Cognito + S3 (+ CloudFront) + API skeleton *(synth locally; deploy when AWS account ready)*
3. [x] Schema v1 + seed *(Prisma + migration; use Docker Postgres or Neon* `DATABASE_URL`*)*
4. [x] `backend`: Cognito JWT validation (mock via `AUTH_DISABLED`), `GET` catalog, health
5. [x] Scaffold `console-ui` as its **own** Next.js app (port 3001)
6. [x] `console-ui`: login + shell + role gates
7. [x] Point storefront catalog reads at API (feature flag `NEXT_PUBLIC_USE_API_CATALOG`; mock fallback)

**Exit (local):** staff can open console on `:3001`; API serves products once DB is migrated/seeded.

**Still needed from you:** start Docker Desktop (or Neon URL), run `npm run db:setup` in `backend/`, then `cdk deploy` when AWS is ready.

---



## Phase 1.5 — Mock console UX (before Phase 2 APIs)

- [x] Brand-aligned console shell (cream / ink / terracotta, Cormorant + Outfit)
- [x] Mock modules: dashboard, orders desk + detail, catalog, inventory, customers, promotions, content, settings


**Goal:** first real order path; console runs packing.

1. [x] Checkout + payment webhook → `PAID` orders *(Razorpay + `PAYMENTS_DISABLED` mock)*
2. [x] Inventory reserve / decrement
3. [x] Console: Orders desk (list, detail, status, tracking)
4. [x] Console: Catalog CRUD + media upload *(presign; paste URL when AWS creds absent)*
5. [x] Console: Inventory adjustments
6. [x] Email: order confirmation (Resend or console log in dev)

**Exit:** place order on storefront → pack/ship from console.

Hardening checklist: [phase-2-hardening.md](./phase-2-hardening.md)

---



## Phase 3 — Operate the brand (weeks 8–10)

**Goal:** stop using Notion/sheets for day-to-day.

1. [x] Promotions / coupons
2. [x] CMS (announcement via settings; home/about content keys)
3. [x] Customers view + notes
4. [x] Shipping settings
5. [x] Thin dashboard (live)

**Exit:** founder criteria in [console scope](../console-ui/product-scope.md) all true.

---

## Auth model (read this once)

Two separate login systems — don’t conflate them:

| Surface | Mechanism | Flag / config | Current |
|---------|-----------|---------------|---------|
| **Console** (staff) | Cognito ID token → `JwtAuthGuard` on `/api/admin/*` | `AUTH_DISABLED` + console `NEXT_PUBLIC_AUTH_MODE=cognito` | **Cognito on** (`AUTH_DISABLED=false`) — pool + console client already wired |
| **Storefront** (shopper) | Mock OTP → customer JWT → `CustomerAuthGuard` | `OTP_DEV_CODE` / `CUSTOMER_JWT_SECRET` | **Mock OTP** (`000000`) — no SMS/email yet |
| Catalog / health / public order lookup | `@Public()` | — | Open |

`AUTH_DISABLED=true` only skips Cognito and invents a user from `X-Mock-Role`. That fights a console already set to Cognito. Keep **`AUTH_DISABLED=false`**.

Still deferred (not Cognito): live Razorpay, Resend, SMS OTP, courier APIs, S3 upload if no AWS creds.

---

## Local operating mode (current)

| Concern | Setting | Notes |
|---------|---------|--------|
| Staff Cognito | `AUTH_DISABLED=false` | Console `.env.local` already `AUTH_MODE=cognito` |
| Shopper login | Mock OTP | No SMS / email OTP |
| Payments | `PAYMENTS_DISABLED=true` | Instant `PAID`; Razorpay **test** keys OK when you choose |
| Order email | API console log | No Resend until keys |
| Delivery | Mock PIN + mock tracking | No courier API |
| Media | Paste URL / mock presign OK | S3 when creds present |

Dogfood (shop → order → console pack/ship) is treated as **done**.

---

## Phase 4 — Commerce integrity (next)

**Goal:** no oversell under concurrent buyers; unpaid holds don’t lock stock forever; console stock truth is obvious. Staff Cognito stays on. Shopper OTP stays mock. No live money / SMS / Resend required.

1. [x] **Hard stock reserve at checkout** — `available = onHand − reserved` + row lock `FOR UPDATE`
2. [x] **Storefront stock UX** — size picker / PDP from API `stock`; “only N left” / OOS; checkout error when reserve fails
3. [x] **Reservation TTL** — expire `PENDING_PAYMENT` and `release` reserved after ~30 min (sweep on checkout)
4. [x] **Cancel / fail path** — release reserve if Razorpay Checkout dismissed or confirm fails (`POST /api/payments/cancel`)
5. [x] **Razorpay Test Mode docs** — `rzp_test_*` + test cards in [phase-2-hardening](./phase-2-hardening.md); flip `PAYMENTS_DISABLED=false` when keys pasted
6. [x] **Console inventory truth** — on-hand / reserved / available on inventory table
7. [x] **Smoke** — script + checklist for last-unit race and dismiss release

**Out of Phase 4:** live Razorpay, Resend, real shopper OTP/SMS, courier APIs, returns/RTO.

**Exit:** cannot oversell; holds expire; console shows reserved stock; Razorpay test is optional and documented.

---

## Phase 5 — Channels & go-live prep (later)

- Shopper OTP via SMS and/or email (keep customer JWT shape)
- Resend order email + S3 media as default
- Razorpay **live** keys + webhook hardening
- Returns / RTO, logistics, exports, audit, catalog cache

---



## Team split (suggested)


| Person | Focus                                       |
| ------ | ------------------------------------------- |
| A      | Backend + Neon schema + payments            |
| B      | Console UI + admin APIs consumption         |
| C      | Storefront integration + CDK / Cognito / S3 |


Rotate on-call lightly; prefer shared ownership of order lifecycle.

---



## Decision log (fill as you go)


| Date       | Decision                                          | Why                                                 |
| ---------- | ------------------------------------------------- | --------------------------------------------------- |
| 2026-03-21 | NestJS modular monolith                           | TS stack with UIs + CDK; team of 3; ≤100 orders/day |
| 2026-03-21 | Cognito one pool + two app clients                | Simpler Phase 1; groups for staff roles             |
| 2026-03-21 | ECS Fargate (CDK skeleton); Lambda later optional | Long-running NestJS; simple ops                     |
| 2026-03-21 | Payment provider                                  | Razorpay                                            |
| 2026-08-22 | `AUTH_DISABLED=false` with console Cognito | Staff Cognito is ready; flag only gates admin JWT, not shopper OTP |
| 2026-08-22 | Phase 4 = stock integrity, not “turn on Cognito” | Cognito already on; defer SMS/Resend/live pay |
| 2026-08-22 | Reserve with `FOR UPDATE` at checkout | Prevent two buyers taking the last unit |


