# Brevo (transactional email)

YYEKAH sends order, support, announcement, and shopper OTP mail through **Brevo** (`EMAIL_TRANSPORT=brevo`). HTML is built in Nest (`backend/src/modules/notifications/email-layout.ts`) and posted to `https://api.brevo.com/v3/smtp/email`. There are no stored SES templates.

Local and Deploy · Dev send **real** Brevo mail. Missing `BREVO_API_KEY` fails the send with a clear error (no silent mock). CI may set `EMAIL_TRANSPORT=mock` so pull requests do not email strangers.

## 1. Account + DNS (do this first)

1. Sign up at [brevo.com](https://www.brevo.com) (Starter is enough for boutique OTP + transactional).
2. Add sender **`hello@yyekah.com`** and verify domain **yyekah.com**. All mail (orders, OTP, support) uses this mailbox.
3. Branded tracking host: **`send.yyekah.com`**. In Hostinger add **exactly** the CNAMEs Brevo prints. Do not point `send` at CloudFront. From address stays `hello@yyekah.com`; this host is only for click/open wrappers.
4. In Hostinger DNS, replace Amazon SES records:
   - Remove the 3 SES DKIM CNAMEs.
   - SPF TXT on `@` — keep Google for inbound, swap SES for Brevo (use Brevo’s exact include if the dashboard differs):

     ```text
     v=spf1 include:_spf.google.com include:spf.brevo.com ~all
     ```

   - Add Brevo DKIM CNAME(s).
   - Leave Google MX / inbound `hello@` as they are. Brevo is send-only.

## 2. Keys (API vs SMTP vs MCP)

Brevo’s **SMTP & API** page has two keys. YYEKAH only uses the REST API (`POST https://api.brevo.com/v3/smtp/email` with header `api-key`).

| Key | Prefix | Use |
| --- | --- | --- |
| **API key** | `xkeysib-` | Nest + Cognito OTP lambda + usage poller. Put in `BREVO_API_KEY` / secret `yyekah/{env}/brevo` `{"apiKey":"..."}` |
| **SMTP key** | `xsmtpsib-` | Password for `smtp-relay.brevo.com` only. **Do not use.** |
| **MCP / AI key** | “Create MCP server API key” | Cursor plugin only. Never on ECS. |

Create an **API key** named e.g. `yyekah-api`. Do **not** tick “Create MCP server API key”.

- Local: `BREVO_API_KEY` in `backend/.env`
- AWS: secret `yyekah/{env}/brevo` JSON `{"apiKey":"..."}` (CDK creates a placeholder; put the real key with Deploy · Dev `BREVO_API_KEY` or `aws secretsmanager put-secret-value`)

Optional Cursor plugin: a separate **MCP server API key** in Cursor → Plugins → Brevo. Never put that token on ECS.

## 3. Authorized IPs — leave unlocked

Settings → SMTP & API → **Authorized IPs** can block unknown IPs for API **and** SMTP. Shared list.

**Do not turn IP blocking on.** The API stack uses public subnets with `natGateways: 0`, so ECS outbound IPs change every task. The Cognito OTP lambda and your laptop also have ephemeral IPs. Blocking without a stable NAT Elastic IP will 401 OTP and order mail.

Authorization for mail is the **REST API key** in Secrets Manager (`yyekah/{env}/brevo`), never in the storefront. Nest only calls Brevo after staff/customer session checks (and OTP from the Cognito lambda). Browser writes to our API must come from an allowed `Origin` (`CORS_ORIGINS` — www / console / localhost). That is not a substitute for Brevo’s IP list: Origin is a browser header on requests **to YYEKAH**, not something Brevo can verify.

If you later want a lock at Brevo, add a NAT gateway + Elastic IP first (~$32/mo), put ECS + the OTP lambda behind it, then authorize that IP plus the operator’s home IP.

## From identity

Defaults: **`hello@yyekah.com`** for every category (orders, support, auth OTP, announcements, catalog). Reply-To: `EMAIL_REPLY_TO` (same hello@).

Configure in Console → **Settings → Infrastructure**. Env overrides: `EMAIL_FROM_*`. Optional `EMAIL_SANDBOX_FROM` forces every From to one mailbox (local only).

Storefront CTAs use `STOREFRONT_PUBLIC_URL` (default `https://www.yyekah.com`).

## Events (Nest HTML)

| Event | CTA |
| --- | --- |
| Order confirmed | View order |
| Order cancelled | View order |
| Order shipped | View shipping status (in-app) |
| Pack fail / short pick / RTO | View order |
| Support reply / status | Open order |
| Product Q&A answered / rejected | View product / orders |
| Shopper 6-digit OTP | — (code as headline) |

Announcements use HTML body + optional CTA. Footer: Manage email preferences (`/account?tab=profile`).

OTP is code-as-headline (no button). Layout is a white canvas, left logo, system sans, one full-width ink CTA. Local visual dump:

```bash
cd backend && npx ts-node --transpile-only scripts/dump-email-templates.ts
```

## Notification toggles

`categoryEnabled` / `eventEnabled` / `outboundPaused` are enforced in `NotificationsService.isEventEnabled`. **EMAIL_OTP always sends** even when outbound is paused.

## Analytics vs vendor quota

- Console charts (`GET /admin/messages/analytics`) read **`EmailSendLog`** (OTP vs orders vs support).
- Dashboard / Settings → Infrastructure **Email (Brevo)** tile polls Brevo:
  - `GET /v3/account` — remaining send credits, plan, relay on/off
  - `GET /v3/smtp/statistics/aggregatedReport` — 24h / 30d requests, delivered, bounces, spam, blocked
  - `GET /v3/senders` — `hello@` / `orders@` active
  - `GET /v3/senders/domains` — `yyekah.com` authenticated + verified

Do not list blocked contacts (that API returns shopper emails). Inbox alerts: `infra.brevo_credits`, `infra.brevo_relay`, `infra.brevo_domain`.

## Shopper login OTP

Customer Cognito pool uses **CUSTOM_AUTH**:

1. Storefront `CUSTOM_AUTH` → Define / Create / Verify lambdas
2. CreateAuthChallenge generates a **6-digit** code and POSTs HTML to Brevo
3. Storefront UI collects 6 digits

`STOREFRONT_TEST_AUTH=false` on local and Deploy · Dev (Cognito + Brevo). If someone turns test-auth on, Nest still emails a **random** 6-digit via Brevo — never `123456`. CI storefront builds may keep `NEXT_PUBLIC_STOREFRONT_TEST_AUTH=true` with `EMAIL_TRANSPORT=mock` so PRs do not send mail.

Staff console Cognito (password) is unchanged; forgot-password uses Cognito’s default mailbox.

## Domain

See [custom-domain-email.md](./custom-domain-email.md).
