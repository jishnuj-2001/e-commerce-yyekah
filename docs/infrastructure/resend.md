# Resend (transactional email)

Nest `NotificationsService` sends via Resend when `RESEND_API_KEY` is set; otherwise logs `[email:mock]`. Console **Settings → Messaging** controls category/event toggles and per-category From addresses. **Providers** (`/providers`) shows Resend quota (API headers), analytics, and infra usage.

## No custom domain (Pilot)

| From | Notes |
|------|--------|
| `YYEKAH <onboarding@resend.dev>` | Works without Domains setup. Resend only delivers to the **Resend account owner** inbox. |
| Verified domain / `*.resend.app` | Required to deliver to real customer addresses. Add + verify under [Resend → Domains](https://resend.com/domains), then set `EMAIL_FROM`. |

A 403 like `domain is not verified` means `EMAIL_FROM` (or Console → Email From) points at a domain not verified on the API key’s Resend account — switch From to `onboarding@resend.dev` or a verified domain.

Free tier: **3,000/mo**, **100/day**. OTP SMS stays MSG91 later — email OTP uses Resend when enabled.

## Plans and cost control

Resend **Transactional** plans (not Marketing/Broadcast for order email):

| Plan | Cost | Volume | YYEKAH use |
|------|------|--------|------------|
| **Free** | $0 | 3,000/mo, **100/day hard cap** | Dev dogfood; early prod if &lt;100 emails/day |
| **Pro** | $20/mo | 50,000/mo, no daily cap | First prod with verified domain |
| **Overages** | On paid plans only | ~$0.90 per extra **1,000** emails | Occasional sale spike after Pro |

“Pay as you go” is **Transactional Overages** (Settings → toggle) when you exceed a **paid** plan’s monthly bucket — not a separate starter plan. Default overage cap is 5× monthly quota.

**Rough volume:** ~2–4 emails per order + OTP + support. ~30 orders/day ≈ 60–120 emails/day → **100/day free cap** is often the limit before Pro.

**App guards (no extra infra):** Settings → Messaging **pause outbound** (transactional only; OTP still allowed), per-event toggles, `TEST_OTP=true` on dev ECS (no Resend on login OTP). Quota bars on **Providers** use Resend API headers (not internal log counts). See [operations.md](./operations.md#vendor-cost-control).

## Per-category From addresses

| Category | Default From | Resend requirement |
|----------|--------------|-------------------|
| ORDERS | `order@yyekah.com` | Verified on domain |
| SUPPORT | `support@yyekah.com` | Verified on domain |
| AUTH (email OTP) | `hello@yyekah.com` | Verified on domain |
| ANNOUNCEMENTS | `hello@yyekah.com` | Verified on domain |

Configure in Console → Settings → Messaging. Fallback: global `fromAddress` → `EMAIL_FROM` → `onboarding@resend.dev`.

## Quota monitoring

Resend has no `GET /account/usage`. The API returns `x-resend-daily-quota` and `x-resend-monthly-quota` on send responses; backend stores these and polls `GET /emails/metrics` for the monthly cycle. Limits configured via `RESEND_DAILY_LIMIT` / `RESEND_MONTHLY_LIMIT` (default 100 / 3000).

**Recommendation:** Free + `TEST_OTP` for dev; verify domain for prod; upgrade to **Pro** when hitting 100/day or needing predictable sending.

## Categories & events

| Category | Events |
|----------|--------|
| ORDERS | confirmed, shipped, delivered, cancelled, couldn’t-ship → **checkout / order email** |
| SUPPORT | opened, status updates, refund pending, refund / ticket rejected (+ optional staff note) → **verified profile email, else checkout**. No refund-paid email. |
| AUTH | email OTP → address being verified |
| ANNOUNCEMENTS | campaign send → **verified profile email** only (opt-in) |

### Support = status + email (not chat)

Tickets are case tracking. Console staff change status (and return/refund RMA actions); customers get Resend status emails with an optional customer-facing note. Storefront **Account → Tickets** is read-only status and history — no in-app reply thread. Customer replies by email are out of scope until inbound webhook work.

### Announcements audience

Campaigns send only when **both** are true: `announceEmailOptIn` and a **verified profile email**. Console “Announcement emails on” uses that same gate. Checkout email is not used. Zero eligible recipients → send refused.

Finance approve pays out without email. Reject emails the customer. Kill switch pauses all except OTP.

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
