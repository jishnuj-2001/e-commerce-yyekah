# Custom domain email (`hello@yyekah.com`)

YYEKAH sends transactional mail via **Brevo** from **`hello@yyekah.com`** (orders, support, OTP, announcements). Receiving mail is separate (Google Workspace / Hostinger mailbox / forwarder). Click-tracking uses branded host **`send.yyekah.com`**.

## What you get

| Direction | How |
| --- | --- |
| **Outbound** (orders, support, OTP) | Brevo From: `hello@yyekah.com` after domain verify |
| **Click/open wrappers** | `send.yyekah.com` (Brevo branded subdomain CNAMEs) |
| **Inbound** (customers emailing hello@) | Google MX / mailbox you already set up |

## 1. Verify `yyekah.com` in Brevo (send)

In the Brevo dashboard, add and authenticate **yyekah.com**. Then in **Hostinger → DNS**:

1. **Brevo DKIM CNAME(s)** — copy from the Brevo domain screen (not SES).
2. **Branded subdomain** prefix `send` → add the CNAMEs Brevo shows for `send.yyekah.com`. Do not point `send` at CloudFront.
3. **SPF** (one TXT on `@`) — include Google + Brevo:

   ```text
   v=spf1 include:_spf.google.com include:spf.brevo.com ~all
   ```

   Use Brevo’s exact `include:` if the dashboard differs. Remove `include:amazonses.com`.
4. **DMARC** (TXT on `_dmarc`):

   ```text
   v=DMARC1; p=none; rua=mailto:hello@yyekah.com
   ```

Remove the three Amazon SES DKIM CNAMEs after Brevo is authenticated.

## 2. Inbox for `hello@yyekah.com`

You already use Google for `hello@` (MX → `SMTP.GOOGLE.COM`). Keep that for inbound; Brevo only sends.

## 3. App config

API env (CDK):

- `EMAIL_TRANSPORT=brevo`
- `EMAIL_FROM_*=hello@yyekah.com` (orders included)
- `EMAIL_REPLY_TO=hello@yyekah.com`
- Secret `yyekah/{env}/brevo` → `BREVO_API_KEY`

Templates + toggles: [brevo.md](./brevo.md)

## Checklist

1. [ ] Brevo account, sender `hello@yyekah.com`, domain `yyekah.com` authenticated
2. [ ] Hostinger: Brevo DKIM + `send.yyekah.com` CNAMEs
3. [ ] SPF includes Google + `spf.brevo.com` (no `amazonses.com`)
4. [ ] DMARC TXT
5. [ ] **API key** (`xkeysib-`, not SMTP `xsmtpsib-`) in `backend/.env` and secret `yyekah/dev/brevo`
6. [ ] Brevo Authorized IPs left unlocked (do not block unknown IPs)
7. [ ] Traffic CNAMEs for `dev` / `console.dev` / `api.dev` → CloudFront ([custom-domain-dev.md](./custom-domain-dev.md))
8. [ ] Test order confirmation + 6-digit login OTP to an unverified Gmail
