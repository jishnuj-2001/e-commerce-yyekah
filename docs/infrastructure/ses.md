# AWS SES email (YYEKAH)

Transactional email uses **Amazon SES** with templated sends. Storefront login OTP uses **Cognito customer pool** when `STOREFRONT_TEST_AUTH=false` (not `NotificationsService`). SMS OTP is deferred (SNS stub until India DLT).

## Addresses (production)

| Role | From env | Address | Notes |
|------|----------|---------|--------|
| Orders | `EMAIL_FROM_ORDERS` | `orders@yyekah.com` | Confirmed + cancelled only |
| Auth (legacy API OTP) | `EMAIL_FROM_AUTH` | `hello@yyekah.com` | Mock path only when `STOREFRONT_TEST_AUTH=true` |
| Support outbound | `EMAIL_FROM_SUPPORT` | `support@yyekah.com` | Ticket updates, staff replies |
| Announcements | `EMAIL_FROM_ANNOUNCEMENTS` | `hello@yyekah.com` | Campaigns |
| Reply-To | `SES_REPLY_TO_SUPPORT` | `support@yyekah.com` | Customer replies (Zoho inbound later) |

Cognito customer-pool passwordless OTP email is configured on the **customer user pool** SES identity (same verified address in sandbox).

## Local dev (default — mock)

```env
STOREFRONT_TEST_AUTH=true
OTP_DEV_CODE=123456
EMAIL_TRANSPORT=mock
```

- `STOREFRONT_TEST_AUTH=true` — storefront mock OTP `123456` via API (no Cognito, no SES OTP).
- `STOREFRONT_TEST_AUTH=false` — Cognito passwordless email OTP on customer pool.

## SES sandbox with personal Gmail

1. SES (`ap-south-1`) → verify `scenariolyf@gmail.com` as identity (and as recipient in sandbox).
2. Deploy templates: included in CDK `YyekahSes-{env}` stack (first deploy: run workflow with **Also run CDK**).
3. Env for real **transactional** SES (orders/support):

```env
EMAIL_TRANSPORT=ses
EMAIL_FROM_AUTH=hello@yyekah.com
EMAIL_FROM_ORDERS=orders@yyekah.com
EMAIL_FROM_SUPPORT=support@yyekah.com
EMAIL_FROM_ANNOUNCEMENTS=hello@yyekah.com
EMAIL_SANDBOX_FROM=scenariolyf@gmail.com
SES_REPLY_TO_SUPPORT=scenariolyf@gmail.com
```

`EMAIL_SANDBOX_FROM` overrides all category From addresses so sandbox never sends from unverified `hello@` / `orders@`.

4. Storefront Cognito OTP: configure customer pool SES sender to the same verified Gmail until `yyekah.com` is live.

## OTP rate limits (API mock path only)

- `EMAIL_OTP_MAX_PER_HOUR=3`
- `EMAIL_OTP_MAX_PER_DAY=10`
- HTTP throttle: 5/min request, 10/min verify on `/auth/otp/*`

Order and support mail are **not** daily-capped.

## Templates

```bash
cd backend
npx ts-node scripts/deploy-ses-templates.ts
```

Templates: `yyekah-order-confirmed`, `yyekah-order-cancelled`, `yyekah-email-otp`, `yyekah-support-reply`, `yyekah-support-status`.

## Support inbound (Zoho — deferred)

1. Verify `yyekah.com` in SES for outbound.
2. Point `support@yyekah.com` MX to Zoho; staff read replies in Zoho Mail.
3. Set `SES_REPLY_TO_SUPPORT=support@yyekah.com`.
4. App does **not** parse inbound SES in v1.

## Console

- **Providers** — SES quota, AWS usage, email log, **Pause outbound email**.
- From addresses: env vars + optional `EMAIL_SANDBOX_FROM` locally.

## Order emails

Only **ORDER_CONFIRMED** and **ORDER_CANCELLED**. In-transit updates come from **Delhivery SMS** to the delivery address phone.
