# Backend decision: Express vs Spring Boot

## Decision (recommended)

**Start with a TypeScript modular monolith on Node** — prefer **NestJS** (structured Express-like) or plain **Express + clean modules** if the team wants maximum control.

**Do not start with Spring Boot microservices.**

If the team’s strongest skill is Java and they strongly prefer JVM: use a **single Spring Boot modular monolith**, still not microservices.

---

## Constraints that drive the choice

| Constraint | Implication |
|------------|-------------|
| 3 people | One runtime, one deploy, shared types where possible |
| 0–100 orders/day | Throughput is not the bottleneck; delivery speed is |
| Storefront + console already Next.js / TS | Same language reduces context switching |
| AWS CDK in TypeScript | Infra + API in one language ecosystem |
| Console must run the business | Need fast iteration on admin APIs |

---

## Comparison

| | NestJS / Express (TS) | Spring Boot (monolith) | Spring microservices |
|--|----------------------|------------------------|----------------------|
| Fit for team of 3 | Strong | Good if Java-first | Poor |
| Fit for ≤100 orders/day | Excellent | Excellent | Overkill |
| Shared types with UIs | Easy (Zod/OpenAPI) | Possible via OpenAPI | Harder |
| Ops complexity | Low | Medium | High |
| Hiring later | Wide JS pool | Wide Java pool | Needs platform skill |
| Cold start / serverless | Easy (Lambda) | Heavier | Heavy |

---

## Recommended shape (Node)

```
backend/
  src/
    modules/
      catalog/
      inventory/
      orders/
      checkout/
      promotions/
      cms/
      media/
      identity/
      shipping/
      notifications/
    common/          # auth guards, db, errors
    workers/         # optional: email, webhooks
  prisma/ or drizzle/   # Neon Postgres
```

- **ORM:** Prisma or Drizzle against Neon
- **Auth:** Validate Cognito JWTs (issuer, audience, groups)
- **API style:** REST first; OpenAPI generated for console/storefront clients
- **Jobs:** In-process queue at first; SQS + worker when email volume or reliability needs it

---

## When Spring Boot is the right call

Choose Spring Boot **monolith** if:

- At least two of three people are productive in Java/Spring daily
- You already have Spring security / JPA muscle memory
- You accept separate OpenAPI codegen for the Next apps

Still: **one deployable jar**, package-by-domain (`catalog`, `orders`, …), same Neon + Cognito + S3 design.

---

## Explicit anti-pattern

Avoid day-one:

- `catalog-service`, `order-service`, `user-service` as separate deploys
- Separate DBs per service
- Event mesh “because microservices”

Split only when a module has a clear scaling or ownership reason.

---

## Default for YYEKAH

**NestJS (TypeScript) modular monolith + Neon + Cognito + S3.**

Revisit Spring only if the team commits to JVM as primary skill; revisit microservices only after sustained growth past a few hundred orders/day *and* operational pain in the monolith.
