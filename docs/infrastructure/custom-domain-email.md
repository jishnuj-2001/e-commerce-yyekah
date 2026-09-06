# Custom domain email (`support@yyekah.com`)

YYEKAH sends transactional mail via **Amazon SES** (`EMAIL_FROM_SUPPORT=support@yyekah.com` already on the API). Receiving / reading mail in an inbox is separate (Hostinger Mail, Zoho, etc.).

## What you get

| Direction | How |
| --- | --- |
| **Outbound** (orders, support replies, OTP later) | SES From: `support@`, `orders@`, `hello@` after domain verify |
| **Inbound** (customers emailing support@) | Real mailbox or free forwarder — not SES by default |

## 1. Verify `yyekah.com` in SES (send)

Deploy CDK with `-c rootDomain=yyekah.com` (Deploy · Dev `run_cdk=true`). Stack **YyekahSes-dev** creates a domain identity and outputs three **DKIM** CNAME pairs (`DkimCname1Name` / `DkimCname1Value`, …).

In **Hostinger → DNS** for `yyekah.com`, add:

1. The **3 DKIM CNAMEs** from stack outputs (or SES console → Identities → `yyekah.com` → DNS records).
2. **SPF** (TXT on `@` / root) — merge if you already have SPF:

   ```text
   v=spf1 include:amazonses.com ~all
   ```

   If Hostinger Mail also sends, keep their include and add `include:amazonses.com` in one SPF string.

3. **DMARC** (TXT on `_dmarc`):

   ```text
   v=DMARC1; p=none; rua=mailto:support@yyekah.com
   ```

   (Tighten `p=quarantine` later once mail looks good.)

Wait until SES identity status is **Verified**. Until SES leaves **sandbox**, you can only send to verified recipient emails — request [production access](https://docs.aws.amazon.com/ses/latest/dg/request-production-access.html) before real customers.

## 2. Mailbox for `support@yyekah.com` (receive)

Domain-only registration does **not** include a full mailbox. Pick one:

### A — Hostinger Business Email (simplest if staying on Hostinger)

1. hPanel → **Emails** → start trial / Starter plan for `yyekah.com`.
2. Create mailbox **`support`**.
3. Hostinger will ask for MX (and maybe SPF/DKIM) — add those DNS records.
4. Keep SES DKIM + `include:amazonses.com` in SPF so **app sends** and **mailbox receives**.

### B — Free forward (cheapest)

Use a free forwarder (e.g. **ImprovMX**, **Cloudflare Email Routing** if you move DNS) so `support@yyekah.com` → your Gmail. Add their MX records on Hostinger. Still use SES for outbound From addresses.

### C — Zoho Mail free / Google Workspace

Create `support@` there; point MX to that provider; same SPF merge with SES.

## 3. App config (already wired)

API env (CDK):

- `EMAIL_FROM_SUPPORT=support@yyekah.com`
- `EMAIL_FROM_ORDERS=orders@yyekah.com`
- `EMAIL_FROM_AUTH=hello@yyekah.com`
- `SES_REPLY_TO_SUPPORT=support@yyekah.com`

Console → Settings → Messaging can override From per category; leave blank to use env defaults.

Dev still uses `EMAIL_SANDBOX_FROM` (personal Gmail) until the domain is verified and you clear sandbox override for that env.

## Checklist

1. [ ] CDK deploy with `rootDomain=yyekah.com`
2. [ ] 3× SES DKIM CNAMEs on Hostinger
3. [ ] SPF includes `amazonses.com`
4. [ ] DMARC TXT
5. [ ] SES identity **Verified**
6. [ ] Create `support@` mailbox or forwarder + MX
7. [ ] SES production access (before customer sends)
8. [ ] Send a test support reply from console to a real inbox
