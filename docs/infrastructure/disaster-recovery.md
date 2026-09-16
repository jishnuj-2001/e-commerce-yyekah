# Disaster recovery

## Priorities

1. Protect customers from incorrect charges, fulfilment, or data disclosure.
2. Preserve evidence and stop additional side effects.
3. Restore API and storefront availability.
4. Reconcile payments, orders, inventory, shipments, refunds, and messages.

## Severity

- SEV-1: checkout unavailable, data loss/corruption, incorrect payment or fulfilment, widespread auth failure, or security incident.
- SEV-2: major degradation/provider outage with a workaround.
- SEV-3: localized or non-customer-facing failure.

For SEV-1/2, assign one incident lead, freeze unrelated deployments, keep a timestamped log, mitigate first, communicate impact, and complete a blameless review.

## Neon recovery

Production requirements:

- protected root branch;
- documented PITR/history window;
- scheduled snapshots where available;
- independent encrypted `pg_dump` backup with lifecycle retention;
- quarterly restore drill with measured RPO/RTO.

Procedure:

1. Pause writes/outbound provider operations when continued writes can worsen damage.
2. Record current release, migration IDs, incident start, and latest safe business timestamp.
3. Use Neon time-travel/read-only inspection to validate the restore point.
4. Prefer restoring into a separate branch/project for verification.
5. Validate order/payment/inventory invariants before cutover.
6. If in-place PITR is required, obtain incident approval and understand it overwrites all changes after the restore point.
7. Update only the production database secret if the recovery creates a new endpoint; restart API tasks.
8. Reconcile provider events that occurred after the restored timestamp.

Never test restoration for the first time during an incident.

## AWS application recovery

- Recreate infrastructure from the reviewed CDK release in the correct account/regions.
- Restore application versions from GHCR release manifests and environment ECR/S3 retained copies.
- Secrets are restored/rotated in Secrets Manager; never from logs or documentation.
- S3 media versioning/lifecycle provides accidental-deletion recovery within policy.
- CloudFront, ALB, ECS, and Cognito are environment-local and must use the canonical domain/account contract.

## Cognito limitation

Cognito is not a normal database backup. User password hashes are not portable through ordinary exports. Maintain an inventory/export strategy for recoverable profile attributes and a tested customer/staff reauthentication or password-reset communication plan.

## Provider continuity

- Razorpay remains financial source evidence for captures/refunds; fetch and reconcile by provider IDs.
- Delhivery remains shipment evidence for AWBs/pickups/scans; reconcile into restored order state.
- Brevo remains delivery evidence for accepted/sent messages; do not blindly resend after restore.
- Webhook idempotency storage lost during a database restore can cause reprocessing; handlers must also verify current business state/provider IDs.

## Recovery drills

Quarterly:

- restore a Neon backup to an isolated target;
- deploy a known release manifest to a clean non-production stack;
- switch UI/API to a previous release;
- rotate one non-production provider secret;
- exercise provider pause and reconciliation;
- record actual RPO, RTO, missing permissions, and runbook corrections.

## Completion

Service recovery is not complete until financial and fulfilment reconciliation is finished, customer impact is assessed, credentials exposed during the incident are rotated, monitoring is normal, and follow-up actions have owners and dates.

