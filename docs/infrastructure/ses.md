# Amazon SES (transactional email)

YYEKAH sends order, support, announcement, and shopper OTP mail through **SES only** (`EMAIL_TRANSPORT=ses`). Local/dev without credentials uses mock logging.

Shared HTML lives in `backend/src/modules/notifications/email-layout.ts` (`wrapBrandedEmail`, `emailCta`, item rows, OTP body). Deploy upserts `SES_TEMPLATE_SPECS` via `npx ts-node scripts/deploy-ses-templates.ts` — do not paste a third copy of the shell. CDK `YyekahSes-*` owns domain / sandbox identity and updates templates already in the stack; it does not create new SES template names (CloudFormation cannot adopt names that already exist).

Layout is a **white canvas**, left logo, system sans, one full-width ink CTA. OTP is code-as-headline (no button). Product thumbs are HTTPS catalog URLs. Customer mail never links to a public courier tracker.

## From identity

All categories default to **`hello@yyekah.com`** (orders, support, auth OTP, announcements). Reply-To is the same.

Configure in Console → **Settings → Infrastructure** (single From name/address + category/event toggles). Env overrides: `EMAIL_FROM_*`, `EMAIL_SANDBOX_FROM` (dev sandbox override).

Storefront links in CTAs use `STOREFRONT_PUBLIC_URL` (default `https://www.yyekah.com`).

## Templates (`deploy-ses-templates.ts`)

| Template | Event | CTA |
| --- | --- | --- |
| `yyekah-order-confirmed` | Checkout | View order |
| `yyekah-order-cancelled` | Cancel | View order |
| `yyekah-order-shipped` | Shipped (tracking webhook) | View shipping status (in-app order) |
| `yyekah-order-couldnt-ship` | Pack fail / short pick / RTO (`ORDER_PACK_FAILED`) | View order |
| `yyekah-support-reply` | Staff reply | Open order |
| `yyekah-support-status` | Ticket status (`headline` / `lead` / `detailHtml` per event) | Open order |
| `yyekah-question-answered` | Product Q&A | View product |
| `yyekah-question-rejected` | Question not published | View orders |
| `yyekah-auth-otp` | Shopper 6-digit login / email-verify OTP | — |
| `yyekah-email-otp` | Legacy alias (same HTML as auth OTP) | — |

Announcements use `sendHtml` (dynamic body). Optional `ctaLabel` + `ctaHref` (`/path` or `https://*.yyekah.com`) render a full-width ink button. Footer: Manage email preferences (`/account?tab=profile`).

HTML is `color-scheme: light` (ink on white). Logo from `EMAIL_LOGO_URL` / `logo-ink.png`.

Deploy · Dev upserts these on every run (`scripts/deploy-ses-templates.ts`). CDK does not create new template names (they already exist in the account). After changing HTML locally:

```bash
cd backend && npx ts-node --transpile-only scripts/deploy-ses-templates.ts
```

Local visual dump (writes `.tmp-email-*.html` at the repo root):

```bash
cd backend && npx ts-node --transpile-only scripts/dump-email-templates.ts
```

## Notification toggles

`categoryEnabled` / `eventEnabled` / `outboundPaused` are enforced in `NotificationsService.isEventEnabled`. **EMAIL_OTP always sends** even when outbound is paused. Defaults: confirmed / shipped / cancelled / couldn’t-ship on; packed / delivered / ticket-opened off.

## Analytics

`GET /admin/messages/analytics?range=30d` returns totals + `byEvent` (reason). Console Infrastructure panel shows a 30-day per-reason overview.

## Shopper login OTP

Customer Cognito pool uses **CUSTOM_AUTH** challenges:

1. Storefront `CUSTOM_AUTH` → Define / Create / Verify lambdas
2. CreateAuthChallenge generates a **6-digit** code and sends `yyekah-auth-otp` via SES (`code` + `codeDisplay`)
3. Storefront UI collects 6 digits

`STOREFRONT_TEST_AUTH=true` still uses API mock OTP (6-digit / `123456`) and skips Cognito.

Staff console Cognito (password) is unchanged.

## Domain + production

See [custom-domain-email.md](./custom-domain-email.md) for DKIM/SPF/DMARC and SES production access. Until production access is granted, SES sandbox only delivers to verified recipients.
