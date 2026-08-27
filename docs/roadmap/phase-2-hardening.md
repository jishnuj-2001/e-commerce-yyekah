# Phase 2 hardening — turn on for real auth / pay / email

## 1. Dogfood checklist (local, mock pay)

1. API + storefront + console running
2. Shop → add item → checkout → Place Order (`PAYMENTS_DISABLED=true`)
3. Console → Orders → Confirm → Pack → Ship + tracking
4. Inventory: on-hand decreased by qty

## 2. Cognito staff login

**Console** (`console-ui/.env.local`):

```
NEXT_PUBLIC_AUTH_MODE=cognito
NEXT_PUBLIC_COGNITO_REGION=ap-south-1
NEXT_PUBLIC_COGNITO_USER_POOL_ID=ap-south-1_1QLvqLkAK
NEXT_PUBLIC_COGNITO_CLIENT_ID=49nsjsbiutnfb8o82b7p7s1dl
```

**Backend** (`backend/.env`):

```
AUTH_DISABLED=false
COGNITO_REGION=ap-south-1
COGNITO_USER_POOL_ID=ap-south-1_1QLvqLkAK
COGNITO_CLIENT_ID_CONSOLE=49nsjsbiutnfb8o82b7p7s1dl
COGNITO_CLIENT_ID_STOREFRONT=6e4v43qucraj6n2rg42teiulom
```

Create a staff user (AWS CLI, once):

```bash
aws cognito-idp admin-create-user \
  --user-pool-id ap-south-1_1QLvqLkAK \
  --username founder@yyekah.com \
  --user-attributes Name=email,Value=founder@yyekah.com Name=email_verified,Value=true \
  --temporary-password 'TempPass123' \
  --region ap-south-1

aws cognito-idp admin-add-user-to-group \
  --user-pool-id ap-south-1_1QLvqLkAK \
  --username founder@yyekah.com \
  --group-name OWNER \
  --region ap-south-1

aws cognito-idp admin-set-user-password \
  --user-pool-id ap-south-1_1QLvqLkAK \
  --username founder@yyekah.com \
  --password 'YourStablePass1' \
  --permanent \
  --region ap-south-1
```

Then sign in on `:3001/login` with email/password.

Redeploy auth stack when ready for Hosted UI domain: `npx cdk deploy YyekahAuth-dev -c env=dev` (adds `yyekah-dev` Cognito domain).

## 3. Razorpay Test Mode (sandbox — no live money)

Never put `rzp_live_*` keys in local `.env`.

### Dashboard setup

1. Create / open [Razorpay Dashboard](https://dashboard.razorpay.com/) → toggle **Test Mode** (top).
2. **Settings → API Keys** → Generate Test Key → copy Key ID + Key Secret (`rzp_test_…`).
3. Optional local webhooks: ngrok `https://<id>.ngrok.io/api/webhooks/razorpay`  
   Events: `payment.captured`, `order.paid`  
   Copy webhook secret into `RAZORPAY_WEBHOOK_SECRET`.  
   **Local can rely on client `POST /api/payments/confirm` alone** — webhook is backup.  
Full webhook setup (ngrok + nginx sample): [razorpay-webhooks.md](../infrastructure/razorpay-webhooks.md).

### `backend/.env`

```
# Instant mock PAID (no Checkout modal):
PAYMENTS_DISABLED=true

# OR Razorpay Test Checkout (test cards only):
PAYMENTS_DISABLED=false
RAZORPAY_KEY_ID=rzp_test_xxxxxxxx
RAZORPAY_KEY_SECRET=xxxxxxxx
# RAZORPAY_WEBHOOK_SECRET=whsec_xxxx   # optional with ngrok
```

If `PAYMENTS_DISABLED=false` but keys are missing, API falls back to mock pay.

### Test cards (Checkout modal)

Prefer **domestic Mastercard** — some Test Mode accounts reject Visa `4111…` with “International cards are not supported” until international cards are activated (not needed for INR).

| Result | Method | Details |
|--------|--------|---------|
| Success | Card (Mastercard) | `5267 3181 8797 5449` · any CVV · any future expiry → mock bank **Success** |
| Success | Card (Visa, if allowed) | `4111 1111 1111 1111` |
| Success | UPI | `success@razorpay` |
| Success | Netbanking | any bank → **Success** |
| Failure | Card | `4000 0000 0000 0002` or mock bank **Failure** |

Never put `rzp_live_*` keys here. International cards require a separate Dashboard enablement — leave off for local sandbox.

### Flows to verify

1. **Pay** → modal → success card → `/order-confirmation`, console order `PAID`, stock committed.
2. **Dismiss** modal → `POST /api/payments/cancel` releases reserve; bag unchanged.
3. **TTL** — unpaid `PENDING_PAYMENT` older than 30 minutes is cancelled + released on the next `POST /checkout/session`.
4. Flip back to mock anytime with `PAYMENTS_DISABLED=true`.

Still **not** in scope: live settlement, Resend, SMS OTP, courier APIs.

---

Needs AWS credentials that can `s3:PutObject` on `MEDIA_BUCKET` (same profile as CDK).  
Without creds, admin catalog still accepts a pasted image URL; presign returns `mock: true`.

```
AWS_REGION=ap-south-1
MEDIA_BUCKET=...
MEDIA_CDN_DOMAIN=...
```

## 5. Order email (Resend Free)

Free tier: **3,000 emails/mo**, **100/day** hard cap — enough for Pilot. Pro (~$20 / 50k) later.

1. [Resend](https://resend.com) → Domains → verify `yyekah.com` (or subdomain).
2. Create API key `re_…`.
3. Local `backend/.env` (or AWS Secrets Manager `yyekah/dev/resend`):

```
RESEND_API_KEY=re_...
EMAIL_FROM=YYEKAH <orders@yyekah.com>
```

If unset (or CDK placeholder `replace-me`), sends are mocked and logged as `[email:mock]`. Live sends log `[email:resend] … id=…`.  
`GET /api/health` → `checks.email`: `resend` | `mock`.

Also used for support replies and announcement emails (not marketing broadcasts).

---

## 6. Storefront customer OTP (dev)

Shoppers use **email or phone OTP** — not Cognito password yet.

```
CUSTOMER_JWT_SECRET=yyekah-dev-customer-secret-change-me
OTP_DEV_CODE=000000
```

- `POST /api/auth/otp/request` → logs OTP to API console (no SMS/email in local)
- `POST /api/auth/otp/verify` → returns customer JWT (also accepts `OTP_DEV_CODE`)
- Protected: `GET/PATCH /api/me`, `/me/orders`, `/me/addresses`, `POST /api/checkout/session`

Add-to-bag and checkout on the storefront require this session.

**Staging later:** swap mock OTP for real SMS/email (or Cognito custom auth) without changing the storefront Bearer pattern.

---

## Deferred (not Phase 4)

| Keep as-is | Flip later |
|------------|------------|
| `PAYMENTS_DISABLED=true` until you paste `rzp_test_*` | Razorpay Test Mode (see §3) |
| Mock shopper OTP | Real SMS/email OTP |
| Order email → API log (`[email:mock]`) | Resend Free (`RESEND_API_KEY`) |
| Paste image URL | S3 with AWS creds |

**Staff Cognito is not deferred** — use `AUTH_DISABLED=false` with console `NEXT_PUBLIC_AUTH_MODE=cognito`.

Do not block Phase 4 (stock integrity) on payments/email/OTP.
