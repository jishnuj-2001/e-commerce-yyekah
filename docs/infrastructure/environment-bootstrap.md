# Environment bootstrap

This runbook creates one isolated YYEKAH environment. Repeat it for `dev`, `qa`, and `prod`. Never reuse a database, Cognito pool, provider webhook secret, or runtime credential across environments.

## Environment contract

| Environment | AWS account | Database | Provider posture |
| --- | --- | --- | --- |
| `dev` | Dedicated development account | Dedicated Neon project | Test, sandbox, or simulator only |
| `qa` | Dedicated QA account | Dedicated Neon project | Configurable test/staging modes; live is break-glass |
| `prod` | Dedicated production account | Protected Neon project | Live credentials; emergency pause remains available |

Record non-secret outputs in a copy of [environment-worksheet.md](./environment-worksheet.md). Store credentials only in the target AWS account's Secrets Manager.

## 1. Secure the AWS account

Required access: AWS Organizations/root-account administrator.

- [ ] Create or invite the workload account and assign the correct billing contact.
- [ ] Enable root MFA; do not create root access keys.
- [ ] Configure IAM Identity Center administrator access and a separate read-only role.
- [ ] Enable account-level alternate security and operations contacts.
- [ ] Create an AWS Budget and cost-anomaly monitor. Record the alert recipients.
- [ ] Subscribe at least one monitored operations mailbox to the environment SNS cost-alert topic and confirm the subscription email; an unsubscribed topic does not notify a human.
- [ ] Confirm the workload region is `ap-south-1`; CloudFront certificates use `us-east-1`.
- [ ] Record the account ID and setup owner in the environment worksheet.

Expected evidence: account ID, budget name, administrator role ARN, and screenshots/links to the account contacts. No credentials.

Rollback: remove the account from deployment trust before closing it. Account closure is never part of an application rollback.

## 2. Configure GitHub-to-AWS OIDC

Required access: target AWS IAM administrator and repository administrator.

- [ ] Use the account administrator only for the first CDK deployment; `YyekahDeployment-<env>` creates the GitHub OIDC provider and narrowly scoped release role. Do not pre-create a duplicate OIDC provider.
- [ ] Create a separate human/automation infrastructure-deploy role with CDK/CloudFormation permissions; the application release role intentionally cannot mutate stacks.
- [ ] Restrict each release role to the exact ID-bound GitHub Environment claim (`repo:jishnuj-2001@100787432/e-commerce-yyekah@1345936289:environment:<dev|qa|prod>`). The build workflow itself receives no AWS role.
- [ ] Keep `infrastructure/cdk.json` `githubOidcRepository` aligned with GitHub's ID-bound OIDC subject (`owner@owner-id/repository@repository-id`). Re-synthesize every account if the repository is transferred or recreated.
- [ ] Do not add long-lived AWS access keys to GitHub.
- [ ] Record role ARNs as non-secret repository configuration.
- [ ] Run `aws sts get-caller-identity` in a dry-run workflow and verify the exact target account.

GitHub Free does not protect this private repository or provide private Environment secrets. Runtime secrets therefore stay in AWS. Upgrade GitHub before relying on protected-branch governance; manual promotion alone is not enforced separation of duties.

Expected evidence: OIDC provider ARN, role ARNs, trust-policy review, and a successful identity-only workflow run.

Rollback: revoke the role trust or disable the workflow. Do not delete runtime resources.

### 2a. Configure the GitHub repository

- [ ] Make `main` the default integration branch; the `workflow_run` release trigger only runs when its workflow file exists on the default branch.
- [ ] Create GitHub Environments named exactly `dev`, `qa`, and `prod`. They supply the OIDC subject even though required reviewers are unavailable on the current private Free plan.
- [ ] Add repository variables `DEV_AWS_ACCOUNT_ID`, `DEV_AWS_ROLE_ARN`, `DEV_AWS_REGION`, and equivalent `QA_*` and `PROD_*` values. Use `ap-south-1` for each region.
- [ ] Keep provider and database secrets out of GitHub; the workflows read them from account-local Secrets Manager through ECS.
- [ ] In Actions settings, allow repository workflows and permit the `GITHUB_TOKEN` to publish private GHCR packages. Keep workflow permissions scoped in YAML.
- [ ] Confirm the API, migrator, and release packages inherit repository access.
- [ ] Run CI on a PR, merge to `main`, and confirm the release workflow starts only after CI succeeds.
- [ ] Confirm dev deploy evidence appears as `verified-dev-<commit SHA>` before attempting QA promotion.
- [ ] For QA/production, type the target account ID in the manual workflow and retain the UAT/approval record outside GitHub until protected Environments are available.

## 3. Bootstrap CDK

Required access: target infrastructure-deploy role.

```bash
cd infrastructure
CDK_DEFAULT_ACCOUNT=<target-account> npx cdk bootstrap aws://<target-account>/ap-south-1
CDK_DEFAULT_ACCOUNT=<target-account> npx cdk bootstrap aws://<target-account>/us-east-1
```

- [ ] Confirm both `CDKToolkit` stacks complete successfully.
- [ ] Record bootstrap stack versions.
- [ ] Run `cdk synth -c env=<dev|qa|prod> -c rootDomain=yyekah.com -c githubRepository=jishnuj-2001/e-commerce-yyekah`.
- [ ] Verify the synthesized account and region; stop on any mismatch.

Rollback: use CloudFormation rollback for failed bootstrap changes. Do not manually delete bootstrap assets used by active stacks.

## 4. Create Neon

Required access: Neon project administrator.

- [ ] Create a dedicated project in the closest supported region.
- [ ] Create separate runtime and migration roles.
- [ ] Use a pooled URL for the API and a direct URL for migrations.
- [ ] Protect the production root branch and configure the recovery/history window.
- [ ] Configure production snapshots and an independent encrypted backup.
- [ ] Create a Neon management API key scoped to this project.
- [ ] Store connection strings and management credentials in target Secrets Manager.
- [ ] For QA, seed synthetic data or an anonymized copy; never copy raw production PII.
- [ ] Run the migration runner. On a truly pristine database it applies `prisma/baseline/20260916200000.sql`, records immutable pre-adoption migrations, and then runs forward migrations. It refuses to baseline a database that already contains migration metadata.
- [ ] Verify `prisma migrate status` and schema drift after the runner completes.

Expected evidence: project ID, region, branch name, recovery setting, secret ARNs, and migration run ID. Do not record URLs/passwords.

Rollback: use a forward fix by default. Use Neon point-in-time restore only under the database incident runbook.

## 5. Deploy foundational stacks

Required access: target infrastructure-deploy role.

- [ ] Run CDK diff and review replacements, IAM changes, and deletion policies.
- [ ] For the first deployment into an empty account, run `npx cdk deploy --all -c env=<dev|qa|prod> -c rootDomain=yyekah.com -c githubRepository=jishnuj-2001/e-commerce-yyekah -c bootstrapImage=true`; this includes a temporary healthy API bootstrap image plus the account-local OIDC release role, certificate, web, auth, storage, and API stacks.
- [ ] After the first immutable release is promoted into account ECR, omit `bootstrapImage=true` on every later CDK deployment so infrastructure updates retain the established `latest` compatibility image until the release workflow installs a digest-pinned task definition.
- [ ] Confirm production S3, ECR, Cognito, secrets, and logs use retention-safe policies.
- [ ] Capture CloudFormation outputs for CloudFront distributions, buckets, Cognito pools/clients, ECR repositories, ECS cluster/service, and public URLs.
- [ ] Get the account-wide default services monitor ARN with `aws ce get-anomaly-monitors --query "AnomalyMonitors[?MonitorType=='DIMENSIONAL' && MonitorDimension=='SERVICE'].MonitorArn | [0]" --output text` and pass it as `-c costAnomalyMonitorArn=<arn>` so the stack creates an environment subscription without attempting AWS's prohibited second dimensional monitor.
- [ ] Do not deploy an application image until DNS and secrets pass preflight.

Expected evidence: CloudFormation stack links and outputs in the worksheet.

Rollback: allow CloudFormation to roll back. Investigate retained resources before retrying; never force-delete production data stores.

## 6. Configure DNS and certificates

Follow [domains-dns.md](./domains-dns.md).

- [ ] Add ACM validation records in Hostinger and keep them permanently.
- [ ] Wait for certificate status `Issued`.
- [ ] Add all four traffic CNAMEs for this environment.
- [ ] Configure the apex redirect for production.
- [ ] Verify DNS, TLS hostname coverage, CloudFront aliases, and custom-host smoke checks.

Expected evidence: DNS record export, certificate ARN/status, and smoke output.

## 7. Configure Cognito

- [ ] Confirm separate customer and staff pools and app clients.
- [ ] Verify exact callback/logout URLs for this environment only.
- [ ] Create the first staff owner through the controlled bootstrap procedure.
- [ ] Require staff MFA before production traffic.
- [ ] Test login/logout and ensure cookies are host-only.

Expected evidence: pool/client IDs, owner username/email reference, MFA policy, and test timestamp. Never record tokens.

## 8. Configure providers

Follow [provider-onboarding.md](./provider-onboarding.md).

- [ ] Razorpay credentials and unique webhook.
- [ ] Delhivery token, endpoint, pickup/warehouse, and unique webhook.
- [ ] Brevo API key, sender verification, recipient policy, and caps.
- [ ] Provider mode preflight passes for the environment class.
- [ ] Emergency pause/resume is tested without changing credential class.

## 9. Seed and verify

- [ ] Seed only required markets/reference data; production seeding must be idempotent.
- [ ] Publish an immutable release to dev or select a previously verified release for QA/prod.
- [ ] Deploy by release manifest and run migrations.
- [ ] Verify build IDs for API, storefront, and console.
- [ ] Run environment smoke tests and the relevant business journey suite.
- [ ] Confirm CloudWatch alarms and provider usage monitoring.
- [ ] Perform a rollback drill before accepting the environment.
- [ ] For production, perform and record a Neon restore drill before go-live.

## Completion

An environment is ready only when the worksheet is complete, all custom hosts pass, provider modes match the environment contract, recovery is tested, and no secret exists in GitHub logs or documentation.

