# YYEKAH platform phases (tracker)

Last updated: 2026-08-25  
Status: **Phase A complete — deploy `dev` to pick up JWT secret + indexes; Phase B next**

This is the working copy of the improvement plan. Update checkboxes as work lands. GST/tax notes are planning guidance — confirm with a CA before live sales.

---

## Phase map (locked)

| Phase | When | Status | What ships |
|-------|------|--------|------------|
| **A** | Now, on `dev` | **Done (code)** | Integrity, concurrency, errors, security — ₹0 new AWS. Mock pay/ship/email. |
| **B** | Now, on `dev` | Not started | Speed + console UX (in-process cache, TanStack Query, image variants, command palette / CSV). |
| **C** | Optional | Not started | Sitemap / robots. **No guest cart.** |
| **D** | First India production | Not started | Live Razorpay + Shiprocket India + domain + email/SMS + GST invoices + finance CSV. |
| **F** | After domestic is stable | Not started | International export (Shiprocket X, IEC/LUT, Razorpay intl cards). |
| **E** | After profit | Not started | Ads, Redis, WAF, multi-currency UI. |

**Locked founder decisions**

- Only hard constraint now: **no new AWS cost** (no Redis, no WAF, no staging/prod stacks yet).
- **Guest cart: no** — login required before add-to-bag.
- **India domestic first.** International only after domestic is stable.
- Dev: Razorpay **test**, Shiprocket **simulator**, email via **Resend Free** when keyed (else mock), CloudFront URLs.
- Production notifications: **Resend** (email) + **MSG91** (SMS OTP). WhatsApp optional later.

---

## Phase A — integrity & security (now)

### Checkout / inventory

- [x] Coupon `usedCount` increments on **payment capture**, not checkout create; decrement on cancel/expiry *(no decrement needed — only count on pay)*
- [x] Nest cron every 5 min for `releaseExpiredPending` (not only on next checkout)
- [x] TTL cancel re-checks order status inside the transaction (cannot overwrite `PAID`)
- [x] `FOR UPDATE` on inventory commit/release (or equivalent status-machine-in-tx)
- [x] Webhook idempotency: unique constraint + insert-on-conflict
- [x] DB indexes: `Order.status`, `Order.createdAt`, `Order.userId`, `Order.email`, `Address.userId`

### Payments / auth

- [x] Authenticate or sign `POST /payments/cancel`
- [x] Structured error codes (`INSUFFICIENT_STOCK`) + storefront mapping
- [x] Nest rate limits on OTP, checkout, webhooks
- [x] Helmet on API
- [x] Move `CUSTOMER_JWT_SECRET` into existing Secrets Manager
- [x] Global exception filter (consistent `{ statusCode, message, code }` shape)
- [x] Deep `/api/health` (DB + config); deploy script fails if unhealthy
- [x] Do not silently fall back to mock catalog on deployed storefront

### Ops UX (quick wins that belong with A)

- [x] Console inventory: show `available = onHand − reserved` *(already present)*
- [x] Shared order status labels (console + storefront)

---

## Phase B — speed & console UX (now, $0 AWS)

- [x] Harden `deploy-dev.ps1` health gate (if not done in A)
- [x] Manual GitHub Actions deploy for Environment `dev` ([github-actions.md](../infrastructure/github-actions.md))
- [ ] Optional free CloudWatch 5xx / unhealthy alarms → email
- [x] Resend Free wiring (CDK secret `yyekah/{env}/resend`, health `checks.email`, mock vs live logs) — paste API key after domain verify
- [ ] In-process API cache for catalog facets / bootstrap
- [ ] Image size variants at upload into existing S3/CloudFront
- [ ] Console TanStack Query
- [ ] Command palette, CSV export, dirty-form guards

---

## Phase C — storefront SEO (optional, free)

- [ ] `sitemap.xml` + `robots.txt`
- [x] Guest cart — **out of scope** (keep login-to-add)

---

## Phase D — first production (India domestic)

**Code / infra**

- [ ] Prod AWS + Neon (`-c env=prod`); skip staging unless needed
- [ ] Custom domain + ACM
- [ ] Razorpay **live** keys + production webhook
- [ ] Shiprocket **India** live adapter
- [ ] Resend verified sender in prod + email OTP (transactional mail can use Free earlier on `dev`)
- [ ] MSG91 SMS OTP + DLT
- [ ] Tax invoices: sequential number, place of supply, **IGST vs CGST/SGST**, HSN lines
- [ ] Credit notes on refund after invoice
- [ ] Finance: invoice register CSV, HSN summary, expense categories, settlement vs orders

**Founder + CA (outside code)**

- [ ] Entity + PAN + current account
- [ ] GSTIN (inter-state)
- [ ] Settings: legal name, address, GSTIN, PAN, grievance officer
- [ ] Policies live: refunds, shipping/returns, privacy, terms
- [ ] HSN + GST % on every SKU
- [ ] CA reviews invoice PDF + finance CSV once
- [ ] Shiprocket India pickup address matches warehouse

**Not needed for India launch:** IEC, LUT, AD code, ICEGATE.

---

## Phase F — international export (after domestic)

- [ ] IEC, LUT (yearly), AD code, ICEGATE
- [ ] Country on address/checkout; postal validation
- [ ] Product **weightG** (+ optional L/W/H) on catalog → India Delhivery `cgm` + future intl chargeable weight (see [delhivery.md](../infrastructure/delhivery.md) Cross Border)
- [ ] Delhivery Cross Border / Shiprocket X adapter + rate quotes (domestic Express APIs are India-only)
- [ ] Export invoice (LUT, 0% IGST)
- [ ] Razorpay international cards
- [ ] Console: export settings, intl pick-pack queue, finance split
- [ ] Optional DDP: collect duties at checkout (only with HS + duty engine + DDP carrier)

---

## Phase E — after profit

- [ ] Meta Pixel + ads budget (only if running ads)
- [ ] Algolia / Redis / WAF only if scale requires
- [ ] Multi-currency UI, WhatsApp marketing, SSR/SEO rebuild

---

## Environments

CDK already namespaces `-c env=dev|staging|prod`. **Deploy only `dev` until Phase D.**

Separate per env: Neon DB, Cognito, S3/CDN, ECS, secrets, Razorpay keys, JWT secret, UI builds, CORS origins.

Default: `dev`+`staging` one AWS account; **prod** separate account. Three Neon projects.

---

## Notifications (production)

| Channel | Provider |
|---------|----------|
| Order / support email | Resend |
| Email OTP | Resend |
| Phone OTP | MSG91 (India) |
| WhatsApp (optional) | Gupshup / MSG91 later |

Until Phase D: mock/log + `OTP_DEV_CODE=000000`.

---

## GST reminder (Phase D)

Invoices today always split CGST+SGST with IGST=0 — **wrong for inter-state**. Same-state = CGST+SGST; other state = IGST. Console Finance exports CSVs for the CA; **do not** file GSTR inside the app.

---

## Related docs

- Historical build order: [phases.md](./phases.md)
- Parallel work while product UI paused: [parallel-work-product-ui-paused.md](./parallel-work-product-ui-paused.md)
- Phase 2 hardening notes: [phase-2-hardening.md](./phase-2-hardening.md)
- Razorpay webhooks: [../infrastructure/razorpay-webhooks.md](../infrastructure/razorpay-webhooks.md)
- Multi-pack fulfillment: [../ops/fulfillment-playbook.md](../ops/fulfillment-playbook.md)
