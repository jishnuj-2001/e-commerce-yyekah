# System design

## Context

YYEKAH is a D2C slow-fashion brand (hand printing, natural dyeing, embroidery, handloom). Early load is **~0–100 orders/day**. The team is **3 people**. Storefront is a brand experience; **console-ui is the system of record for running the business** (catalog, stock, orders, fulfillment, promos, content).

Scale target for Phase 1: stay simple enough that three people can ship and operate it, while keeping clear module boundaries so we can split services later if needed.

---

## Frontends: two separate apps

| | `storefront-ui` | `console-ui` |
|--|-----------------|--------------|
| Audience | Customers | Staff / ops |
| Repo folder | `storefront-ui/` | `console-ui/` |
| Deploy | Own host + pipeline | Own host + pipeline |
| Domain (example) | `www.yyekah.com` | `console.yyekah.com` |
| Cognito | Storefront app client | Console app client |
| Brand UX | Full marketing look | Calm ops UI |

**Hard rules:**

- Console is **not** `/admin` routes inside the storefront
- No shared Next.js app, layout, or deploy unit
- Optional shared packages later (e.g. OpenAPI types) — never merge the UIs
- CORS and Cognito callback URLs list each app’s origin separately

They share only the **backend API** and **Neon** data.

---

## High-level architecture

```
┌─────────────────┐     ┌─────────────────┐
│  storefront-ui  │     │   console-ui    │
│  SEPARATE APP   │     │  SEPARATE APP   │
│  (Next.js)      │     │  (Next.js)      │
│  customers      │     │  staff / ops    │
│  www.…          │     │  console.…      │
└────────┬────────┘     └────────┬────────┘
         │ Cognito JWT           │ Cognito JWT
         │ (storefront client)   │ (console client +
         │                       │  staff groups)
         ▼                       ▼
         ┌───────────────────────┐
         │   API (modular        │
         │   monolith)           │
         │   ALB / API Gateway   │
         └───────────┬───────────┘
                     │
     ┌───────────────┼───────────────┐
     ▼               ▼               ▼
┌─────────┐   ┌────────────┐   ┌──────────┐
│ Neon    │   │ S3         │   │ Cognito  │
│ Postgres│   │ media +    │   │ IdP      │
│         │   │ exports    │   │          │
└─────────┘   └────────────┘   └──────────┘
                     │
                     ▼
              CloudFront (optional)
              for product images
```

**Principle:** two frontend apps + one deployable API with **domain modules** (catalog, orders, inventory, …). Not microservices at day one.

---

## Actors & surfaces

| Actor | App (separate) | Auth |
|-------|----------------|------|
| Shopper | `storefront-ui` | Cognito (email/phone OTP or password) |
| Ops / founder / packer | `console-ui` | Cognito + role groups (`OWNER`, `ADMIN`, `OPS`, `VIEWER`) |
| System | webhooks (payments, logistics) | signed secrets / Cognito machine creds later |

---

## Domain modules (API)

Keep these as **folders / packages inside one backend**, sharing one Neon database (schemas or table prefixes ok).

| Module | Responsibility |
|--------|----------------|
| **Identity** | Map Cognito `sub` → app `user` / `staff`; roles; addresses |
| **Catalog** | Products, variants (size/color), collections, Originals, craft tags |
| **Media** | Upload URLs, S3 keys, image variants metadata |
| **Inventory** | Stock per SKU, reservations on checkout, low-stock alerts |
| **Cart & Checkout** | Cart, pricing, coupons, tax/shipping estimate, place order |
| **Orders** | Order lifecycle, payments status, fulfillment, returns (later) |
| **Promotions** | Coupons, sale windows, collection offers |
| **CMS** | Home hero, announcement bar, About, Stories, Handpicked curation |
| **Customers** | Profiles, order history admin view, notes |
| **Shipping** | Zones, rates, courier assignment, tracking numbers |
| **Notifications** | Order emails/SMS/WhatsApp (async jobs) |
| **Analytics** | Read models / daily snapshots (keep thin early) |

Slow-fashion specifics to model early:

- **Originals** — limited / one-of-one pieces (stock often `1`)
- **Craft attributes** — technique, artisan/region (even if public copy is light)
- **Preorder / made-to-order** — optional later; design inventory so `available = on_hand - reserved` works for both

---

## Order lifecycle (ops truth)

```
PENDING_PAYMENT → PAID → CONFIRMED → PACKED → SHIPPED → DELIVERED
                      ↘ CANCELLED / FAILED_PAYMENT
SHIPPED → RTO / RETURN_REQUESTED → REFUNDED (phase 2)
```

Console is the place that moves `CONFIRMED → PACKED → SHIPPED` and attaches AWB / tracking.

---

## Data ownership

| Data | Store |
|------|--------|
| Auth credentials | Cognito only |
| Products, orders, stock, CMS | Neon Postgres |
| Images / PDFs / exports | S3 (+ CloudFront CDN) |
| Secrets | AWS Secrets Manager / SSM |
| Ephemeral jobs | SQS (+ worker process) when email/SMS volume needs it |

Neon stays **outside** CDK-managed RDS on purpose (managed Postgres, branching for previews). CDK still stores connection config (secret ARN / env).

---

## Request patterns

**Storefront (public + customer):**

- `GET /catalog/*` — cacheable, often CDN/edge later
- `POST /cart`, `POST /checkout` — authenticated or guest + email
- `GET /orders/me` — customer JWT

**Console (staff only):**

- All `/admin/*` (or `/console/*`) require Cognito group claim
- Mutations for catalog, stock, order status, CMS
- Presigned S3 upload for media

Enforce authorization in the API, not only by hiding UI routes.

---

## Why not microservices yet

At ≤100 orders/day:

- One small container (or serverless) is enough
- Cross-service auth, tracing, and deploys cost more than they buy
- Three people cannot own N repos and N pipelines well

**When to split (later):** clear hot path (e.g. search), or a dedicated fulfillment/worker fleet. Until then: modular monolith + optional **async worker** for emails/webhooks.

---

## Environments

| Env | Storefront (own app) | Console (own app) | API | DB |
|-----|----------------------|-------------------|-----|-----|
| `local` | e.g. `:3000` | e.g. `:3001` | e.g. `:4000` | Neon branch or Docker Postgres |
| `dev` | Own host/project | Own host/project | ECS/Fargate or Lambda | Neon `dev` |
| `prod` | e.g. `www.…` | e.g. `console.…` | e.g. `api.…` | Neon `prod` |

CDK owns AWS resources; Neon projects/branches managed via Neon console + secrets in AWS.

---

## Non-goals (Phase 1)

- Multi-warehouse WMS
- Marketplace / multi-vendor
- Full ERP / accounting sync
- Real-time inventory across offline stores
- Spring-style microservice mesh

Those can arrive after the console is the daily ops tool and order volume justifies them.
