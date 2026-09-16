# Rollback runbook

Rollback restores a previously verified immutable application release. It does not rebuild old source and does not automatically reverse database migrations or external provider side effects.

## When to rollback

- API cannot reach steady state.
- Smoke or critical browser journey fails.
- Material increase in 5xx, latency, restarts, auth failures, payment failures, or order creation errors.
- Incorrect pricing, stock, payment, fulfilment, messaging, or customer-visible behavior.

Prefer a fast feature/provider pause when it safely stops harm. Roll back code when the release itself is defective.

## API rollback

1. Identify current and previous release manifests.
2. Confirm the previous API is compatible with migrations already applied.
3. Update ECS to the previous ECR image digest/task definition.
4. Wait for target health and service stability.
5. Verify build ID, readiness, auth, and core read paths.
6. Monitor 5xx, latency, restarts, payments, webhooks, and orders.

ECS deployment circuit breaker handles task-start/health failures. The deployer also restores the previous task definition and pre-deploy web snapshots when readiness, web release-ID checks, or bake alarms fail. Later business failures invoke the rollback workflow.

## Storefront and console rollback

1. Select the previous release manifest.
2. Verify archive checksum.
3. Restore the verified archive from its immutable S3 prefix to the web root while preserving release/record prefixes.
4. Regenerate only the environment's public runtime config.
5. Invalidate entry HTML/runtime config as required.
6. Verify build ID, assets, API target, auth, and critical navigation.

Do not use DNS changes to roll back application code.

## Database compatibility

- Never run an automatic down migration.
- Additive/expand migrations stay in place while old compatible code is restored.
- Forward-fix migration/code is the default response.
- If the previous app cannot use the migrated schema, do not deploy it; pause the affected feature and ship a compatible forward fix.
- Use Neon PITR only for confirmed destructive/data-corruption incidents with incident leadership approval.

## Provider reconciliation

After rollback, check side effects that code rollback cannot undo:

- Razorpay captures, refunds, webhook retries, and order/payment state.
- Delhivery shipments, cancellations, pickup requests, AWBs, and tracking webhooks.
- Brevo accepted/delivered/failed emails and campaigns.
- Inventory reservations, stock adjustments, invoices, returns, and refunds.

Reconciliation actions must be idempotent, recorded, and reviewed.

## Failure during rollback

- Freeze further deployments.
- Keep emergency provider pauses active where needed.
- Assign an incident lead and record a timeline.
- Restore one component at a time: API, UI, then reconcile providers/data.
- If both current and previous API fail, validate database readiness, Secrets Manager versions, Cognito, and provider configuration before changing infrastructure.

## Completion

Rollback completes only when build IDs match the selected manifest, alarms normalize, critical journeys pass, provider side effects are reconciled, and the release/incident record names the root cause and follow-up owner.

