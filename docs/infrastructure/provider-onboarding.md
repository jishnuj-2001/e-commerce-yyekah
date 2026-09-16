# Provider onboarding and environment modes

Provider accounts, credentials, webhooks, records, and usage limits are isolated by environment. Secrets live only in the matching AWS account's Secrets Manager.

## Mode contract

| Provider | Dev | QA | Production |
| --- | --- | --- | --- |
| Neon | Dedicated dev project | Dedicated QA project | Dedicated protected production project |
| Razorpay | Test or disabled | Test by default; live is break-glass | Live |
| Delhivery | Simulator | Simulator or staging | Live |
| Brevo | Sandbox/allowlist or paused | Sandbox/allowlist or paused | Live verified sender |
| Cognito | Separate test pools | Separate QA pools | Separate production pools |

Credential mode and circuit state are separate. Production credentials remain live even when an operator pauses outbound payments, shipping, or email during an incident.

## Razorpay

One-time:

- Create/select the environment's Razorpay account or mode.
- Store key ID, key secret, and a unique webhook secret under `yyekah/{env}/razorpay`.
- Register that environment's API webhook; never update another environment's webhook.
- Subscribe only to required events.
- Verify HMAC using the raw body and deduplicate by Razorpay event ID.

Validation:

- Dev/QA test key IDs begin with the expected test prefix.
- Production key IDs are live and the webhook host is `api.yyekah.com`.
- A deployment fails closed on key/host/mode mismatch.
- Smoke tests never capture real money. Production smoke is read-only.

Rotation:

1. Create the replacement key/secret.
2. Update Secrets Manager.
3. Restart the API so injected secrets refresh.
4. Verify a non-destructive API call and webhook signature.
5. Revoke the old key.
6. Record actor, date, and secret version—not the value.

## Delhivery

One-time:

- Dev needs no live token when fully simulated.
- QA stores a staging token and environment-specific client/pickup details.
- Production stores a live token, registered warehouse/pickup name, and unique webhook details.
- Store tokens under `yyekah/{env}/delhivery`.

QA switching:

- `simulator`: no external shipment or pickup side effects.
- `staging`: calls only the staging endpoint and creates staging identifiers.
- `live`: break-glass only, requiring owner confirmation and audit reason.

Production:

- Only the live endpoint/token and live warehouse are accepted.
- Simulator/staging settings are rejected at startup and update time.
- Emergency `paused` stops new outbound operations without rewriting shipment history.

Test serviceability, shipment creation, label, cancellation, pickup, tracking, returns, and webhook reconciliation before go-live.

## Brevo

One-time:

- Use a separate API key/subaccount per environment when the plan permits.
- Verify `yyekah.com` and the reserved sending/authentication DNS records.
- Store the API key under `yyekah/{env}/brevo`.
- Configure sender names/addresses and reply-to values.

Non-production:

- Prefix subjects with `[DEV]` or `[QA]`.
- Restrict recipients to an explicit allowlist or sink mailbox.
- Keep campaigns paused unless a test is active.
- Apply global daily caps in addition to per-recipient OTP limits.

Production:

- Require the verified live sender and domain.
- Keep emergency outbound pause available.
- Alert before daily/monthly provider limits are exhausted.

## Cognito

- Use distinct staff/customer pools and clients per environment.
- Keep callback/logout URLs environment-local.
- Create test identities separately; never copy production tokens or passwords.
- Require production staff MFA.
- Record pool/client IDs as public configuration; never record user tokens.

## Neon

- Use separate projects and credentials.
- API uses a pooled runtime URL.
- Migration runner uses a direct URL and a migration-specific role.
- Provider monitoring uses that project's management key and project ID only.
- QA receives synthetic or anonymized data.
- Production requires tested recovery, snapshots/history, usage alerts, and connection limits.

## Runtime switching

Only an owner can change provider mode. Each switch:

1. Displays current environment and credential class.
2. Requires the intended mode and a reason.
3. Validates the required secret, key prefix, endpoint, callback/webhook host, and environment policy.
4. Runs a non-destructive provider probe.
5. Saves the setting atomically.
6. Records actor, timestamp, old/new mode, reason, and probe result.
7. Shows a persistent Console environment/mode banner.

Production rejects test/simulator modes. QA live mode is break-glass and must be reverted after its recorded test window.

## Legacy providers

Shopper OTP currently uses Brevo email. MSG91 and Resend references are legacy unless deliberately reactivated. Do not create their secrets or operational instructions automatically. Any reintroduction requires a typed mode, isolated credentials, cost limits, health checks, and this runbook update.

## Decommissioning

Pause first, export required reconciliation evidence, remove webhooks, revoke keys, remove Secrets Manager values, and then remove code/configuration. Retain audit and legally required commerce records according to policy.

