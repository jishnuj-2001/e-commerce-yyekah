# Release runbook

One release is one immutable manifest. The API image digest, migration image digest, storefront archive checksum, console archive checksum, and Git SHA do not change between dev, QA, and production.

## Development criteria

- Use a short-lived feature/fix branch from `main`.
- Keep the PR small and releasable; incomplete behavior is behind a safe feature flag.
- Add tests for success, authorization, idempotency, and failure paths.
- Keep API changes backward-compatible with the currently deployed UI.
- Classify schema changes as additive, backfill, or contract/destructive.
- CI rejects destructive SQL in migrations created after the policy-adoption baseline (`20260916000000`). Older deployed migrations retain their original checksums. A scheduled contract release must place `-- yyekah-reviewed-contract-migration: <change-ticket>` before the reviewed statement and include backup/rollback evidence.
- Fresh environments start from the reviewed `20260916200000` schema baseline and then apply forward migrations; existing environments never reapply or rewrite that baseline.
- Confirm provider calls use timeouts, idempotency keys, bounded retry, and the correct environment mode.
- Note cost, observability, rollout, and rollback effects in the PR.

## CI acceptance

A release candidate is created only after:

- format, lint, type, unit, migration, integration, build, and required browser checks pass;
- the production Docker image starts and reports liveness;
- Gitleaks passes; dependency and Trivy findings are currently reported for remediation but are not yet blocking;
- all migrations apply to a disposable PostgreSQL database;
- CDK tests, compilation, and synthesis pass;
- release artifacts and manifest checksums are published successfully.

## Dev deployment

Merge to `main` automatically deploys the release candidate to dev:

1. Verify manifest/checksums and target AWS account.
2. Copy API/migrator images by digest to environment ECR.
3. Run pending migrations.
4. Deploy API and wait for ECS stability.
5. Publish the exact storefront/console archives with dev runtime config.
6. Run smoke and integration tests.
7. Record the release as dev-verified or failed.

No human deployment action is expected.

## QA promotion

The operator selects a dev-verified release ID; the workflow must reject any other artifact.

Automated checks:

- successful dev deployment evidence for the exact release ID and bundle digest;
- explicit target account confirmation and OIDC identity;
- exact artifact digest equality;
- API/UI deployment, smoke, and release-ID checks.

Business UAT is proportional to changed surfaces:

- browse/search/product/cart;
- customer OTP/account;
- promotion, pricing, stock, and checkout;
- Razorpay test payment and webhook;
- order, pick/pack, invoice, shipping simulation/staging, cancellation;
- return, inward, inspection, refund;
- Brevo sandbox delivery where messaging changed.

Record tester, timestamp, release ID, scenarios, failures, and sign-off. Promotion failure does not alter the release artifact; fix code through a new PR/release.

## Production promotion

Select only the exact QA-approved release.

Before approval:

- review generated change and migration summary;
- confirm production provider mode preflight;
- confirm no active provider incident or exhausted quota;
- confirm current release and rollback target;
- confirm backup/PITR for migration risk;
- schedule customer communication or maintenance only when necessary.

The operator reviews the change summary, provider posture, migration risk, and recovery readiness before starting the workflow. The workflow:

1. Verifies successful QA deployment evidence for the exact release ID and bundle digest.
2. Verifies the production AWS account and domains.
3. Applies backward-compatible migrations once.
4. Rolls API tasks while retaining the old healthy task.
5. Runs readiness and API smoke.
6. Switches storefront/console to the immutable release.
7. Runs non-destructive production smoke.
8. Observes alarms and business signals during the bake window.
9. Marks the release known-good or triggers code/UI rollback.

Production smoke never captures payment, creates a real shipment, or sends to uncontrolled recipients.

## Release record

Record:

- release ID and Git SHA;
- source CI run and artifact digests/checksums;
- target account/environment;
- previous release;
- migrations applied;
- provider modes;
- operator/approver;
- start/end time;
- smoke/UAT/bake results;
- rollback or follow-up incident links.

## Exceptional manual coordination

Required for destructive or long migrations, large backfills, DNS/certificate changes, provider credential rotation/onboarding, infrastructure replacement, maintenance windows, and data recovery. Routine feature and bugfix releases require no console commands or secret copying.

