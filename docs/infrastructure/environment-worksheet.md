# Environment worksheet

Copy this file for each environment or track the same fields in an approved private operations system. Record references only—never passwords, tokens, connection strings, recovery codes, or secret values.

## Ownership

- Environment:
- Environment class (`dev`, `qa`, `prod`):
- Setup owner:
- Operations owner:
- Created:
- Last validated:
- Status:

## AWS

- Account ID:
- Workload region:
- Certificate region:
- Application OIDC role ARN:
- Infrastructure OIDC role ARN:
- CDK bootstrap stack/version (`ap-south-1`):
- CDK bootstrap stack/version (`us-east-1`):
- Budget/anomaly monitor:
- CloudFormation stacks:
- ECS cluster/service:
- ECR API/migrator repositories:
- Storefront/console/media buckets:
- CloudFront distribution IDs:
- CloudWatch alarm names:

## Domains

- Storefront:
- Console:
- API:
- Assets:
- ACM certificate ARN/status:
- ACM validation evidence:
- Hostinger record change/evidence:
- Apex redirect evidence, if production:
- CORS/callback/cookie preflight result:

## Neon

- Project ID:
- Region:
- Runtime secret ARN:
- Migration secret ARN:
- Management secret ARN:
- Production branch protection:
- PITR/history window:
- Snapshot/backup policy:
- Last restore drill and evidence:

## Cognito

- Staff pool/client IDs:
- Customer pool/client IDs:
- Hosted domain:
- First owner reference:
- Staff MFA policy:
- Callback/logout validation evidence:

## Razorpay

- Account/mode reference:
- Secret ARN:
- Webhook ID/URL:
- Webhook secret version:
- Last signature/idempotency test:
- Current runtime mode/state:

## Delhivery

- Account/environment reference:
- Secret ARN:
- API endpoint:
- Client/pickup/warehouse references:
- Webhook ID/URL:
- Last simulator/staging/live validation:
- Current runtime mode/state:

## Brevo

- Account/subaccount reference:
- Secret ARN:
- Sender/domain verification:
- Non-production recipient policy:
- Daily/monthly cap:
- Current runtime mode/state:
- Last delivery test:

## Release readiness

- Initial infrastructure deployment:
- Reference data seed:
- Current release ID:
- Previous rollback release ID:
- Build-ID verification:
- Smoke suite:
- Business UAT:
- API rollback drill:
- UI rollback drill:
- Provider pause/resume drill:
- Open exceptions with owners/dates:

