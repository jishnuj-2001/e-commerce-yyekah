# Domains, DNS, certificates, and callbacks

[`infrastructure/lib/domain-hosts.ts`](../../infrastructure/lib/domain-hosts.ts) is the canonical application hostname source. Do not duplicate hostname rules in workflows or application code.

## Hostname matrix

| Surface | Dev | QA | Production |
| --- | --- | --- | --- |
| Storefront | `dev.yyekah.com` | `qa.yyekah.com` | `www.yyekah.com` |
| Console | `console.dev.yyekah.com` | `console.qa.yyekah.com` | `console.yyekah.com` |
| API | `api.dev.yyekah.com` | `api.qa.yyekah.com` | `api.yyekah.com` |
| Assets | `assets.dev.yyekah.com` | `assets.qa.yyekah.com` | `assets.yyekah.com` |

`yyekah.com` permanently redirects to `https://www.yyekah.com`. It is not an alternate application origin.

Reserve `send.yyekah.com` and other email-authentication names for Brevo DNS. Do not point them to CloudFront. Cognito hosted domains remain environment-specific AWS domains unless a custom auth domain is deliberately introduced.

## Certificates

CloudFront certificates must be in `us-east-1`, inside the AWS account that owns that environment:

- Dev: primary `dev.yyekah.com`, SAN `*.dev.yyekah.com`.
- QA: primary `qa.yyekah.com`, SAN `*.qa.yyekah.com`.
- Production: primary `yyekah.com`, SAN `*.yyekah.com`.

Keep every ACM validation CNAME in Hostinger after issuance. Removing it can prevent automatic renewal.

## Hostinger records

For each environment, obtain the four CloudFront distribution domains from CloudFormation outputs and add CNAMEs. Values contain only the `*.cloudfront.net` hostname—never `https://` or a path.

Production apex redirection is configured through Hostinger's redirect capability or a dedicated redirect distribution. Do not use a CNAME at the apex where the DNS provider does not support alias flattening.

Email SPF, DKIM, DMARC, and Brevo verification records are managed separately and must not be overwritten during application DNS changes.

## Application security rules

- CloudFront sends `X-Robots-Tag: noindex, nofollow, noarchive` for every console and for non-production storefronts.
- CORS allows only the exact storefront and console custom origins for the environment.
- Production must not retain `*.cloudfront.net` bootstrap origins after domain cutover.
- Cognito callback/logout URLs use only the matching environment.
- Session cookies are host-only; never set `Domain=.yyekah.com`.
- CSP and runtime configuration reference matching environment hosts.
- Razorpay webhook: `https://api.<env-host>/api/webhooks/razorpay`.
- Delhivery webhook: `https://api.<env-host>/api/webhooks/delhivery/tracking`.
- Provider dashboard entries and webhook secrets are unique per environment.

## Change procedure

1. Generate and review CDK diff.
2. Request/attach the ACM certificate.
3. Add validation CNAMEs and wait for `Issued`.
4. Deploy CloudFront aliases.
5. Add traffic CNAMEs.
6. Wait for DNS propagation.
7. Verify DNS resolution, TLS SAN, HTTP redirect behavior, CORS, Cognito callbacks, asset access, and provider webhook URLs.
8. Run smoke tests against custom hosts. A successful fallback CloudFront hostname is not sufficient.
9. Record the change and evidence in the environment worksheet.

## Verification commands

```bash
nslookup qa.yyekah.com
nslookup console.qa.yyekah.com
nslookup api.qa.yyekah.com
nslookup assets.qa.yyekah.com
curl -fsS https://api.qa.yyekah.com/api/health
curl -fsSI https://qa.yyekah.com/
curl -fsSI https://console.qa.yyekah.com/
```

Inspect the certificate in a browser or with an approved TLS inspection tool and verify the requested hostname appears in SANs.

## Failure and rollback

- Certificate pending: verify exact validation names/values and that Hostinger did not append the root twice.
- CloudFront alias conflict: locate and remove the hostname from the old distribution only after confirming traffic ownership.
- CORS/auth failure: compare runtime config, API CORS, cookie host, and Cognito callback outputs.
- Bad release behind correct DNS: use the application rollback workflow; do not change DNS.
- Wrong distribution target: restore the previous CNAME value and wait for TTL.
- Never delete ACM validation records during rollback.

