# Custom domain email (`hello@yyekah.com`)

YYEKAH sends transactional mail via **Amazon SES** from **`hello@yyekah.com`** (orders, support, OTP, announcements). Receiving mail is separate (Google Workspace / Hostinger mailbox / forwarder).

## What you get

| Direction | How |
| --- | --- |
| **Outbound** (orders, support, OTP) | SES From: `hello@yyekah.com` after domain verify |
| **Inbound** (customers emailing hello@) | Google MX / mailbox you already set up |

## 1. Verify `yyekah.com` in SES (send)

Deploy CDK with `-c rootDomain=yyekah.com` (Deploy · Dev `run_cdk=true`). Stack **YyekahSes-dev** creates a domain identity and outputs three **DKIM** CNAME pairs.

In **Hostinger → DNS** for `yyekah.com`, add:

1. The **3 DKIM CNAMEs** from SES / stack outputs.
2. **SPF** (one TXT on `@`) — include Google + SES:

   ```text
   v=spf1 include:_spf.google.com include:amazonses.com ~all
   ```

3. **DMARC** (TXT on `_dmarc`):

   ```text
   v=DMARC1; p=none; rua=mailto:hello@yyekah.com
   ```

Wait until SES identity is **Verified**. Request [production access](https://docs.aws.amazon.com/ses/latest/dg/request-production-access.html) before real customers (sandbox only delivers to verified recipients).

## 2. Inbox for `hello@yyekah.com`

You already use Google for `hello@` (MX → `SMTP.GOOGLE.COM`). Keep that for inbound; SES only sends.

## 3. App config

API env (CDK):

- `EMAIL_FROM_*=hello@yyekah.com`
- `SES_REPLY_TO_SUPPORT=hello@yyekah.com`
- Templates + toggles: [ses.md](./ses.md)

## Checklist

1. [ ] CDK deploy with `rootDomain=yyekah.com`
2. [ ] 3× SES DKIM CNAMEs on Hostinger
3. [ ] SPF includes Google + `amazonses.com`
4. [ ] DMARC TXT
5. [ ] SES identity **Verified**
6. [ ] SES production access
7. [ ] Traffic CNAMEs for `dev` / `console.dev` / `api.dev` → CloudFront ([custom-domain-dev.md](./custom-domain-dev.md))
8. [ ] Test order confirmation + 4-digit login OTP
