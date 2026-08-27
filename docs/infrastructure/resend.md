# Resend (transactional email)

Nest `NotificationsService` sends via Resend when `RESEND_API_KEY` is set; otherwise logs `[email:mock]`. Console **Email** (`/emails`) controls category + event toggles and shows analytics.

## No custom domain (Pilot)

| From | Notes |
|------|--------|
| `YYEKAH <onboarding@resend.dev>` | Works without Domains setup. Resend only delivers to the **Resend account owner** inbox. |
| Verified domain / `*.resend.app` | Required to deliver to real customer addresses. Add + verify under [Resend → Domains](https://resend.com/domains), then set `EMAIL_FROM`. |

A 403 like `domain is not verified` means `EMAIL_FROM` (or Console → Email From) points at a domain not verified on the API key’s Resend account — switch From to `onboarding@resend.dev` or a verified domain.

Free tier: **3,000/mo**, **100/day**. OTP SMS stays MSG91 later — email OTP uses Resend when enabled.

## Categories & events

| Category | Events |
|----------|--------|
| ORDERS | confirmed, packed, shipped, delivered, cancelled → **checkout / order email** |
| SUPPORT | opened, status updates (+ optional staff note) → **verified profile email** only |
| AUTH | email OTP → address being verified |
| ANNOUNCEMENTS | campaign send → **verified profile email** only (opt-in) |

### Support = status + email (not chat)

Tickets are case tracking. Console staff change status (and return/refund RMA actions); customers get Resend status emails with an optional customer-facing note. Storefront **Account → Tickets** is read-only status and history — no in-app reply thread. Customer replies by email are out of scope until inbound webhook work.

### Announcements audience

Campaigns send only when **both** are true: `announceEmailOptIn` and a **verified profile email**. Console “Announcement emails on” uses that same gate. Checkout email is not used. Zero eligible recipients → send refused.

Refund **paid** email only after Finance completes payout (Finance issue #9). Kill switch pauses all except OTP.

## Setup

1. Resend account → API key `re_…`
2. Local `backend/.env`:

```
RESEND_API_KEY=re_...
EMAIL_FROM=YYEKAH <onboarding@resend.dev>
EMAIL_LOGO_URL=https://d3dkk5ij56181z.cloudfront.net/brand/logo-ink.png
```

3. Clear Console → Email **From address** if it still has an unverified `*.resend.app` override.
4. AWS: secret `yyekah/dev/resend` → `RESEND_API_KEY`; CDK injects into Fargate. Or `.\scripts\put-resend-secret.ps1`
5. `GET /api/health` → `checks.email`: `resend` | `mock`
6. Console → Email → toggles + graphs (quick filters 24h / 7d / 30d / MTD)

## Email OTP

Codes are always **random 6-digit**, hashed in DB, **expire in 10 minutes**, max 5 attempts. Profile and login email OTP **await Resend** — if send fails, the API returns an error (no silent “OTP sent”). Optional `OTP_DEV_CODE` is a non-production verify bypass for smoke scripts only — it is never what gets emailed. With `onboarding@resend.dev`, delivery only works to the **Resend account owner** inbox; the code is still logged in the backend console in development.

## Smoke

- Order pay → confirmation to **checkout email**
- Mark packed / shipped (simulator AWB) / delivered / cancelled
- Support: open ticket → Console status change (+ optional note) → **profile email** + Account Tickets history
- Email OTP request → inbox (or backend OTP log) shows real code; enter that code to sign in
- Announcement: shopper must have verified profile email + opt-in; then send and check progress
