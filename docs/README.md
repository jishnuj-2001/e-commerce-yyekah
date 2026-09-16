# YYEKAH — Engineering docs

Internal docs for the Phase-1 e-commerce platform (storefront, console, API, AWS).

| Doc | Purpose |
|-----|---------|
| [Architecture overview](./architecture/system-design.md) | System design, services, data flow |
| [Backend decision](./architecture/backend-decision.md) | Express vs Spring — recommendation |
| [Console product scope](./console-ui/product-scope.md) | What the ops console must do |
| [Infrastructure (AWS)](./infrastructure/aws-overview.md) | Cognito, S3, Neon, CDK shape |
| [Operations runbook](./infrastructure/operations.md) | Deploy, migrations, rollback, cost, vendor abuse |
| [Infrastructure progress](./infrastructure/progress.md) | Current vs future CDK/deploy/ops checklist |
| [GitHub Actions (dev)](./infrastructure/github-actions.md) | Manual deploy + CI; Environment `dev` |
| [Resend (email)](./infrastructure/resend.md) | Free-tier transactional email setup |
| [Delhivery (shipping)](./infrastructure/delhivery.md) | Staging+sim hybrid; prod cutover = URL + token + sim flag |
| [Roadmap & phases](./roadmap/phases.md) | Historical build order from mock → live |
| [Platform phases tracker](./roadmap/platform-phases.md) | **Current** A–F plan: integrity → India production → export |
| [Commerce ops money mesh](./roadmap/commerce-ops-money-mesh.md) | GMV ≠ Razorpay ≠ bank; anti-mismatch; CA handoff |
| [Commerce ops dogfood](./ops/commerce-ops-dogfood.md) | Manual E2E checklist (Razorpay test + Delhivery sim) |
| [Parallel work (product UI paused)](./roadmap/parallel-work-product-ui-paused.md) | What to ship while storefront/console product UIs are frozen |
| [Fulfillment playbook](./ops/fulfillment-playbook.md) | Multi-pack / multi-warehouse allocation & ops |
| [UI test scenarios](./ops/ui-test-scenarios.md) | Manual checklist: stock, same/multi-WH bag, pick & pack |

**Repos (monorepo — two frontend apps, not one):**

| Folder | Role |
|--------|------|
| `storefront-ui/` | **Separate app** — customer shop (Next.js) — mock today |
| `console-ui/` | **Separate app** — back-office ops (own deploy / domain) |
| `backend/` | Shared HTTP API + domain logic |
| `infrastructure/` | AWS CDK (Cognito, S3, compute, networking) |
| `docs/` | This documentation |

Do not fold console routes into the storefront. Both apps talk to the same API.

Brand reference imagery lives in `docs/yyekah-broshure/` (guidance only, not product assets).
