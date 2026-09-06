# Amazon SES (transactional email)

YYEKAH sends order, support, announcement, and shopper OTP mail through **SES only** (`EMAIL_TRANSPORT=ses`). Local/dev without credentials uses mock logging.

## From identity

All categories default to **`hello@yyekah.com`** (orders, support, auth OTP, announcements). Reply-To is the same.

Configure in Console → **Settings → Infrastructure** (single From name/address + category/event toggles). Env overrides: `EMAIL_FROM_*`, `EMAIL_SANDBOX_FROM` (dev sandbox override).

## Templates (CDK `YyekahSes-*`)

| Template | Event |
| --- | --- |
| `yyekah-order-confirmed` | Checkout |
| `yyekah-order-cancelled` | Cancel |
| `yyekah-order-shipped` | Shipped (tracking webhook) |
| `yyekah-support-reply` | Staff reply |
| `yyekah-support-status` | Ticket status |
| `yyekah-auth-otp` | Shopper 4-digit login OTP |
| `yyekah-email-otp` | Legacy alias (same design) |

HTML is dark/light-safe (`color-scheme` + `@media prefers-color-scheme`) with the CDN logo (`EMAIL_LOGO_URL` / `logo-ink.png`).

## Notification toggles

`categoryEnabled` / `eventEnabled` / `outboundPaused` are enforced in `NotificationsService.isEventEnabled`. **EMAIL_OTP always sends** even when outbound is paused. Defaults: confirmed / shipped / cancelled on; packed / delivered / pack-failed off.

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
