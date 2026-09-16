# Parallel work (product UI paused)

Last updated: 2026-08-27

**Paused until collection-based sale model is designed**

- Storefront: product grid / PDP / collection browsing presentation
- Console: product create/edit, product-detail management, PDP-oriented media

Do not start schema or UX that assumes the current product page model is final (sale windows, collection periods, etc.). Design that first, then un-pause.

Statuses: `not_started` · `in_progress` · `blocked` · `done`

---

## Ops / deploy

| Area | Status | Notes |
|------|--------|-------|
| Deploy · Dev green (ECS healthy) | `in_progress` | Docker entrypoint fix `dist/main.js` merged to feature branch — merge to `Release_Dev` + redeploy API |
| Delhivery SM + ECS env wiring | `done` | CDK + GHA `DELHIVERY_API_TOKEN`; needs CDK once on `Release_Dev` |
| Resend SM + GHA wiring | `done` | Environment secret set; verify `checks.email=resend` after healthy deploy |
| Cross-origin session cookies (`COOKIE_SAMESITE=none`) | `done` | Code + CDK; verify login on CloudFront after deploy |

---

## Auth & sessions

| Area | Status | Notes |
|------|--------|-------|
| HttpOnly customer cookies | `done` | Local + ECS env |
| HttpOnly staff cookies | `done` | Console Cognito session path |
| Cognito console login on `dev` | `done` | Keep `AUTH_DISABLED=false` |

---

## Payments

| Area | Status | Notes |
|------|--------|-------|
| Razorpay test checkout + refunds | `in_progress` | Money-path fixes: refund sum/cap/idempotency, CN, admin cancel refunds |
| Finance three-book mesh + CA CSV | `in_progress` | Settlements/banks/expenses GST fields; see [commerce-ops-money-mesh](./commerce-ops-money-mesh.md) |
|------|--------|-------|
| Razorpay test checkout + keys on `dev` | `in_progress` | GHA secrets set; dogfood after API healthy |
| Webhook idempotency / cancel + stock release | `done` | Phase A |
| Production Razorpay live + webhook URL | `not_started` | Phase D |

---

## Email / OTP

| Area | Status | Notes |
|------|--------|-------|
| Resend transactional email on `dev` | `in_progress` | Free tier + `onboarding@resend.dev` until domain verified |
| Email OTP (shopper) | `in_progress` | Depends on Resend healthy on ECS |
| MSG91 SMS OTP + DLT | `not_started` | Phase D; phone login stays mock until then |

---

## Shipping / fulfillment

| Area | Status | Notes |
|------|--------|-------|
| Delhivery staging + sim pickup/scans | `done` | Local; confirm on ECS after deploy |
| Multi-pack / multi-WH allocation | `done` | Ops path; independent of PDP redesign |
| Console pick & pack / waybill | `done` | Dogfood on `dev` after API healthy |
| Cancel pickup + pack-scoped pickup | `done` | Sim-gated; real cancel_shipment wired |
| Seller RVP on return approve | `done` | Sim when `DELHIVERY_SIM_*` true |
| Delhivery live pickup + push webhooks | `not_started` | Flip sim flags; register webhook URL |
| Shiprocket India live (if still planned) | `not_started` | Phase D — may stay Delhivery-only |

---

## Orders / inventory / support (non-catalog)

| Area | Status | Notes |
|------|--------|-------|
| Orders desk (list, detail, status, tracking) | `done` | Pause only product *catalog* UIs, not order ops |
| Inventory onHand / reserved / available | `done` | SKU stock truth; not product marketing pages |
| Support tickets / customers | `done` | Multi-select, deep links already shipped |
| Customer notes / ops polish | `not_started` | Optional |

---

## Finance (OWNER)

| Area | Status | Notes |
|------|--------|-------|
| Finance tabs + report CSV (GST/HSN/refunds/expenses/ledger) | `done` | OWNER-only; not product admin |
| Money mesh + settlements/banks/payments | `done` | See commerce-ops-money-mesh.md |
| Credit notes after invoice | `done` | Issued on refund / cancel refund |
| Expense GST/ITC purchase register | `done` | CA CSV via Finance → GST |
| Legal settings (GSTIN, PAN, address) | `in_progress` | Use TEST GSTIN until go-live |

---

## Marketing / CMS (keep light)

| Area | Status | Notes |
|------|--------|-------|
| Promotions / coupons | `done` | Avoid new sale *presentation* tied to collections for now |
| Announcements / store content CMS | `done` | Prefer copy/banners that don’t hard-bind to new PDP grid |
| Collection-based timed sales (model + UI) | `not_started` | **Paused design track** — unblocks storefront/console product work |

---

## Phase B — speed & console UX (non-catalog)

| Area | Status | Notes |
|------|--------|-------|
| CloudWatch 5xx / unhealthy → email | `not_started` | Free tier OK |
| TanStack Query on orders / finance / support | `not_started` | Skip catalog pages while paused |
| Command palette / CSV / dirty-form guards | `not_started` | Prefer orders, inventory, finance first |
| In-process catalog facet cache | `not_started` | Defer until collection model settled |
| Image size variants at upload | `not_started` | Defer — PDP-oriented |

---

## Phase D prep (non-catalog)

| Area | Status | Notes |
|------|--------|-------|
| Custom domain + ACM plan | `not_started` | |
| Prod AWS / Neon (`env=prod`) | `not_started` | |
| Policies (refund, shipping, privacy, terms) | `not_started` | Content, not product UI |
| Sitemap / robots (Phase C) | `not_started` | Optional; fine without new PDP |

---

## Explicitly out of scope (this pause)

| Area | Status |
|------|--------|
| Storefront product representation redesign | `blocked` (paused) |
| Console product details management | `blocked` (paused) |
| Collection sale periods schema/UI | `blocked` (paused) |

---

## Related

- Current A–F tracker: [platform-phases.md](./platform-phases.md)
- Fulfillment: [../ops/fulfillment-playbook.md](../ops/fulfillment-playbook.md)
- Deploy: [../infrastructure/github-actions.md](../infrastructure/github-actions.md)
