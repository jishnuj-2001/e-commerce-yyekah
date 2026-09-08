# Amazon SES (transactional email)

YYEKAH sends order, support, announcement, and shopper OTP mail through **SES only** (`EMAIL_TRANSPORT=ses`). Local/dev without credentials uses mock logging.

Shared HTML lives in `backend/src/modules/notifications/email-layout.ts` (`wrapBrandedEmail`, `emailCta`). CDK (`infrastructure/lib/ses-stack.ts`) and `npx ts-node scripts/deploy-ses-templates.ts` import `SES_TEMPLATE_SPECS` from that kit — do not paste a third copy of the shell.

## From identity

All categories default to **`hello@yyekah.com`** (orders, support, auth OTP, announcements). Reply-To is the same.

Configure in Console → **Settings → Infrastructure** (single From name/address + category/event toggles). Env overrides: `EMAIL_FROM_*`, `EMAIL_SANDBOX_FROM` (dev sandbox override).

Storefront links in CTAs use `STOREFRONT_PUBLIC_URL` (default `https://www.yyekah.com`).

## Templates (CDK `YyekahSes-*`)

| Template | Event | CTA |
| --- | --- | --- |
| `yyekah-order-confirmed` | Checkout | View order |
| `yyekah-order-cancelled` | Cancel | View order |
| `yyekah-order-shipped` | Shipped (tracking webhook) | Track shipment + View order |
| `yyekah-order-couldnt-ship` | Pack fail / RTO (`ORDER_PACK_FAILED`) | View order |
| `yyekah-support-reply` | Staff reply | Open your order |
| `yyekah-support-status` | Ticket status | Open your order |
| `yyekah-question-answered` | Product Q&A | View product |
| `yyekah-question-rejected` | Question not published | View orders |
| `yyekah-auth-otp` | Shopper 4-digit login OTP | — |
| `yyekah-email-otp` | Legacy alias (same design; CDK id `EmailOtp`) | — |

Announcements use `sendHtml` (dynamic body). Optional `ctaLabel` + `ctaHref` (`/path` or `https://*.yyekah.com`) render an ink rectangle button. Footer: Manage email preferences (`/account?tab=profile`).

HTML is dark/light-safe (`color-scheme` + `@media prefers-color-scheme`) with the CDN logo (`EMAIL_LOGO_URL` / `logo-ink.png`).

After changing template HTML, deploy without a full CDK pass:

```bash
cd backend && npx ts-node scripts/deploy-ses-templates.ts
```

## Notification toggles

`categoryEnabled` / `eventEnabled` / `outboundPaused` are enforced in `NotificationsService.isEventEnabled`. **EMAIL_OTP always sends** even when outbound is paused. Defaults: confirmed / shipped / cancelled / couldn’t-ship on; packed / delivered / ticket-opened off.

## Analytics

`GET /admin/messages/analytics?range=30d` returns totals + `byEvent` (reason). Console Infrastructure panel shows a 30-day per-reason overview.

## Shopper login OTP

Customer Cognito pool uses **CUSTOM_AUTH** challenges:

1. Storefront `CUSTOM_AUTH` → Define / Create / Verify lambdas  
2. CreateAuthChallenge generates a **4-digit** code and sends `yyekah-auth-otp` via SES  
3. Storefront UI collects 4 digits  

`STOREFRONT_TEST_AUTH=true` still uses API mock OTP (6-digit / `123456`) and skips Cognito.

Staff console Cognito (password) is unchanged.

## Domain + production

See [custom-domain-email.md](./custom-domain-email.md) for DKIM/SPF/DMARC and SES production access. Until production access is granted, SES sandbox only delivers to verified recipients.
