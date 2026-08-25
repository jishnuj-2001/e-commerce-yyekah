# YYEKAH — Engineering docs

Internal docs for the Phase-1 e-commerce platform (storefront, console, API, AWS).

| Doc | Purpose |
|-----|---------|
| [Architecture overview](./architecture/system-design.md) | System design, services, data flow |
| [Backend decision](./architecture/backend-decision.md) | Express vs Spring — recommendation |
| [Console product scope](./console-ui/product-scope.md) | What the ops console must do |
| [Infrastructure (AWS)](./infrastructure/aws-overview.md) | Cognito, S3, Neon, CDK shape |
| [GitHub Actions (dev)](./infrastructure/github-actions.md) | Manual deploy + CI; Environment `dev` |
| [Roadmap & phases](./roadmap/phases.md) | Historical build order from mock → live |
| [Platform phases tracker](./roadmap/platform-phases.md) | **Current** A–F plan: integrity → India production → export |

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
