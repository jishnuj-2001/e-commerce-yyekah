# Custom domain · Dev (`yyekah.com`)

Hostinger owns DNS. CloudFront custom hostnames use an ACM certificate in **us-east-1** (AWS requirement). App stacks stay in `ap-south-1`.

## Hostnames (env = `dev`)

| Surface | Hostname |
| --- | --- |
| Storefront | `https://dev.yyekah.com` |
| Console | `https://console.dev.yyekah.com` |
| API | `https://api.dev.yyekah.com` (`/api` public path) |
| Media / assets | `https://assets.dev.yyekah.com` |

Cert: primary `dev.yyekah.com` + SAN `*.dev.yyekah.com`.

## Deploy

0. **One-time:** CDK must be bootstrapped in **us-east-1** (EdgeCert). Deploy scripts do this automatically; manually:

   ```bash
   cd infrastructure
   npx cdk bootstrap aws://103731055251/us-east-1
   ```

1. Push to `Release_Dev`.
2. Run **YYEKAH · Deploy · Dev** with **`run_cdk=true`** (and web/API as needed).
   - Scripts pass `-c rootDomain=yyekah.com` by default (`ROOT_DOMAIN` / `-RootDomain`).
   - Set `ROOT_DOMAIN=` empty to skip custom domains and keep `*.cloudfront.net` only.
3. While **YyekahEdgeCert-dev** / ACM status is **Pending validation**:
   - AWS Console → **Certificate Manager** → region **N. Virginia (us-east-1)**
   - Open the `yyekah-cf-dev` certificate
   - Copy each **CNAME name** / **CNAME value** under Domain validation
   - Hostinger → Domains → **yyekah.com** → DNS → Add **CNAME** records (paste as shown; Hostinger may want the left part without `.yyekah.com`)
   - Wait until certificate status is **Issued** (often 5–30 minutes). CDK waits on this step.
4. After stacks succeed, note CloudFront targets from deploy logs / stack outputs:
   - `StorefrontCloudFrontDomain`
   - `ConsoleCloudFrontDomain`
   - `ApiCloudFrontDomain`
   - `MediaCdnDomain` (CloudFront default — **CNAME target**) / `MediaAssetsHost` (`assets.dev.yyekah.com` when `rootDomain` is set)
   - First `run_cdk=true` attach: media CloudFront alias `assets.dev.yyekah.com` and ECS `MEDIA_CDN_DOMAIN=assets.dev.yyekah.com`
5. Hostinger traffic CNAMEs (Type **CNAME**, target = `xxxx.cloudfront.net` with **no** `https://`):

   | Name | Points to |
   | --- | --- |
   | `dev` | Storefront CloudFront domain |
   | `console.dev` | Console CloudFront domain |
   | `api.dev` | API CloudFront domain |
   | `assets.dev` | Media CloudFront domain (`MediaCdnDomain`) |

6. Redeploy **web** (and API if CORS/task env already updated via CDK) so frontends bake `NEXT_PUBLIC_API_URL=https://api.dev.yyekah.com/api`.
7. Razorpay webhook must be the custom API host (Deploy · Dev syncs it):
   `https://api.dev.yyekah.com/api/webhooks/razorpay`
8. Smoke:
   - `https://dev.yyekah.com`
   - `https://console.dev.yyekah.com`
   - `https://api.dev.yyekah.com/api/health`
   - `https://assets.dev.yyekah.com/{key}` (any public media object)

## Local CDK

```bash
cd infrastructure
npx cdk deploy --all -c env=dev -c rootDomain=yyekah.com
```

## Notes

- Do **not** create a Route 53 hosted zone for this flow (avoids the $0.50/mo zone fee).
- Cognito callback URLs and CORS include both the CloudFront default host and the custom host when `rootDomain` is set.
- QA later uses the same pattern (`qa.yyekah.com`, `console.qa.yyekah.com`, `api.qa.yyekah.com`, `assets.qa.yyekah.com`).
- Email From (`support@yyekah.com`): [custom-domain-email.md](./custom-domain-email.md)
