# YYEKAH AWS CDK

Phase 1 stacks:

| Stack | Resources |
|-------|-----------|
| `YyekahAuth-{env}` | Cognito user pool, groups, storefront + console app clients |
| `YyekahStorage-{env}` | S3 media bucket + CloudFront |
| `YyekahApi-{env}` | ECR repo + Secrets Manager placeholder for Neon URL |

## Commands

```bash
npm install
npx cdk synth -c env=dev
npx cdk deploy --all -c env=dev
```

Requires AWS credentials (`aws configure` or env vars).

Neon is **not** created by CDK — create a project in Neon, then put `DATABASE_URL` into secret `yyekah/dev/neon-database-url`.

Fargate/ALB for the Nest API is intentionally deferred until the first container image is ready.
