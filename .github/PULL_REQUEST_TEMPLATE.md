## Summary

<!-- What changed and why (1–3 bullets). -->

-

## Surfaces touched

- [ ] Backend API
- [ ] Storefront
- [ ] Console
- [ ] Infrastructure / CDK
- [ ] Docs

## Test plan

- [ ] Tests cover the changed success and failure paths
- [ ] Authorization, idempotency, and retry behavior reviewed where relevant
- [ ] CI is green; no check was bypassed without an owner/date

## Release safety

- [ ] API remains compatible with the currently deployed UI/API version
- [ ] Schema change is additive, or an expand/backfill/contract plan is linked
- [ ] Generated migration SQL was reviewed for data loss and long locks
- [ ] Provider calls use the intended dev/QA/prod mode and cannot create accidental live side effects
- [ ] Feature flag or emergency pause exists for risky customer/provider behavior
- [ ] Logs and analytics exclude secrets and unnecessary customer/payment data
- [ ] Cost/usage impact and required monitoring were considered
- [ ] Rollback or forward-fix path is described

## Deployment awareness

- [ ] No environment-specific secret, URL, or generated build output was committed
- [ ] DNS, Cognito callback, CORS, cookie, webhook, or provider setup changes are documented
- [ ] QA business journeys required for this change are listed below

## Notes

Target release behavior, QA scenarios, migration notes, provider effects, and operator actions:
