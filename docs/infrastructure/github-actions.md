# GitHub Actions — YYEKAH

> Historical dev-only reference. The active build-once flow is documented in [release-runbook.md](./release-runbook.md): CI on `main`, automatic dev deployment, and evidence-gated manual QA/production promotion. Do not follow the legacy release-branch or `db push` steps below.

| Workflow | Trigger | Purpose |
|----------|---------|---------|
| **YYEKAH · CI** | PR / push to `main` + release branches / manual | Build backend, storefront, console (no AWS) |
| **YYEKAH · Deploy · Dev** | **Manual** (`workflow_dispatch`) | Deploy API + UIs to AWS `env=dev` from **`Release_Dev`** |

Deploy script: [scripts/deploy-dev.sh](../../scripts/deploy-dev.sh) (Linux/CI). Local Windows: [scripts/deploy-dev.ps1](../../scripts/deploy-dev.ps1).

**Full ops runbook:** [operations.md](./operations.md) (deploy order, failures, migrations, rollback, cost control).

---

## Environment ↔ branch map

Use **one release branch per environment** (merge feature work via PRs into the target release branch):

| Git branch | GitHub Environment | AWS / CDK | Deploy workflow |
|------------|--------------------|-----------|-----------------|
| `Release_Dev` | `dev` | `-c env=dev` | **YYEKAH · Deploy · Dev** (default `git_ref=Release_Dev`) |
| `Release_Staging` | `staging` | `-c env=staging` | Later |
| `Release_Prod` | `production` | `-c env=prod` | Later |

`main` is for integration / PRs; **do not** treat it as a live environment branch.

---

## One-time GitHub setup

### 1. Create Environment `dev`

Repo → **Settings → Environments → New environment** → name: `dev`

Optional but recommended:

- **Deployment protection:** require 1 reviewer (yourself) before deploy runs
- **Environment URL:** paste your storefront CloudFront URL (or leave blank; the workflow sets it after deploy)

### 2. Environment variables (`dev`)

| Name | Example | Required |
|------|---------|----------|
| `AWS_REGION` | `ap-south-1` | No (defaults in workflow) |
| `AWS_ACCOUNT_ID` | `103731055251` | No (defaults in workflow) |
| `AWS_ROLE_ARN` | `arn:aws:iam::103731055251:role/yyekah-gha-dev` | **Yes if using OIDC** |

### 3. Environment secrets (`dev`)

| Name | Purpose | Required |
|------|---------|----------|
| `DATABASE_URL` | Neon Postgres URL for `dev` | **Yes** |
| `AWS_ACCESS_KEY_ID` | IAM user access key | **Yes if not using OIDC** |
| `AWS_SECRET_ACCESS_KEY` | IAM user secret | **Yes if not using OIDC** |
| `RAZORPAY_KEY_ID` | Optional — updates SM `yyekah/dev/razorpay` | No |
| `RAZORPAY_KEY_SECRET` | Optional | No |
| `RAZORPAY_WEBHOOK_SECRET` | Optional | No |
| `RESEND_API_KEY` | Optional — set SM `yyekah/dev/resend` → `RESEND_API_KEY` | No |
| `DELHIVERY_API_TOKEN` | Optional — set SM `yyekah/dev/delhivery` → `DELHIVERY_API_TOKEN` | No |
| `MSG91_AUTH_KEY` | Optional — set SM `yyekah/dev/msg91` | No |
| `MSG91_OTP_TEMPLATE_ID` | Optional — with MSG91 secret | No |
| `MSG91_WIDGET_ID` | Optional — with MSG91 secret | No |

Do **not** put Neon / Razorpay / AWS keys in repository Actions secrets for all environments — use the **`dev` Environment** so staging/prod can be isolated later.

### 4. AWS auth (pick one)

#### Option A — Access keys (fastest to start)

1. Create an IAM user with deploy permissions (ECS, ECR, S3, CloudFront, CloudFormation read, Secrets Manager for `yyekah/dev/*`, optionally CDK deploy).
2. Put `AWS_ACCESS_KEY_ID` + `AWS_SECRET_ACCESS_KEY` on Environment `dev`.
3. Leave `AWS_ROLE_ARN` empty.

#### Option B — OIDC (recommended when you have 15 minutes)

1. Create GitHub OIDC identity provider in IAM (if missing):  
   URL `https://token.actions.githubusercontent.com`, audience `sts.amazonaws.com`.
2. Create role `yyekah-gha-dev` trusted for this repo + `environment:dev`.
3. Attach a deploy policy (same scope as above).
4. Set Environment variable `AWS_ROLE_ARN` to that role ARN.
5. Remove access-key secrets.

Trust policy sketch:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": {
        "Federated": "arn:aws:iam::ACCOUNT_ID:oidc-provider/token.actions.githubusercontent.com"
      },
      "Action": "sts:AssumeRoleWithWebIdentity",
      "Condition": {
        "StringEquals": {
          "token.actions.githubusercontent.com:aud": "sts.amazonaws.com"
        },
        "StringLike": {
          "token.actions.githubusercontent.com:sub": "repo:YOUR_ORG/YOUR_REPO:environment:dev"
        }
      }
    }
  ]
}
```

---

## How to deploy (dev)

1. Merge the work you want live into **`Release_Dev`** (PR from a feature branch).
2. **Actions → YYEKAH · Deploy · Dev → Run workflow**
3. Keep **git_ref** = `Release_Dev` (default). The job fails if another branch is entered.
4. Options:
   - **Deploy API** / **Deploy web** — usual day-to-day (default on)
   - **Also run CDK** — only when infra/CDK changed (default off)
5. Approve the Environment gate if you enabled reviewers.
6. Open the job summary for Storefront / Console / API URLs.

If Environment secret `RESEND_API_KEY` is set, deploy updates Secrets Manager `yyekah/dev/resend` (see [resend.md](./resend.md) and [secrets.md](./secrets.md)).

If Environment secret `DELHIVERY_API_TOKEN` is set, deploy updates Secrets Manager `yyekah/dev/delhivery` (see [delhivery.md](./delhivery.md)). **First time:** run Deploy · Dev with **Also run CDK** so the secret + ECS injection exist, then put the token (GHA secret or `.\scripts\put-delhivery-secret.ps1`).

Local Windows remains supported:

```powershell
.\scripts\deploy-dev.ps1
```

---

## Deploy order and customer impact

The deploy script runs **sequentially** (`set -e` — later steps skip on failure):

1. Optional CDK (`run_cdk`, default off)
2. Vendor secrets → Secrets Manager
3. **`prisma db push`** (today) — target: **`prisma migrate deploy`** for promoted envs
4. **API** — ECR `:latest` → ECS restart → wait stable
5. **Storefront** — build → S3 sync → CloudFront invalidation
6. **Console** — build → S3 sync → CloudFront invalidation
7. **Razorpay webhook** — `scripts/sync-razorpay-webhook.mjs` points Dashboard URL at `{ApiPublicUrl}/webhooks/razorpay` (custom domain, not CloudFront)
8. **Smoke** — API health, storefront 200, console 200

**Order rule for coordinated releases:** database → **API before UIs**. Never deploy web before API when the UI needs new API behavior.

**Customer impact (current):** Single ECS task + `minHealthyPercent: 0` → brief API outage (~30–120s) during API deploy. Static UIs may show cached assets for ~1–2 min after sync. Deploy off-peak for prod.

Details: [operations.md](./operations.md#customer-impact-during-deploy).

---

## Versioning and rollback

**Today:** No build id in health or UIs. ECR image tag is `:latest` only. Job summary shows URLs but not git SHA (yet).

**Target:** Inject `github.sha` at deploy into ECR tag, API `BUILD_ID`, console `NEXT_PUBLIC_BUILD_ID`, and job summary. **No manual version field** — git SHA is ops truth. Optional human tag `v0.2.0` on `Release_Prod` for changelog.

### Manual rollback (no auto-revert)

Deploying API + UIs together does **not** auto-rollback if smoke fails.

1. Note the bad deploy from GHA logs or (future) health `buildId`
2. **Actions → YYEKAH · Deploy · Dev** — checkout **previous known-good commit** on `Release_Dev` (merge that SHA to the branch first, or use workflow ref if supported)
3. Or locally: `git checkout <sha>` on `Release_Dev`, run `deploy-dev.sh` / `deploy-dev.ps1`
4. **UIs:** rebuild + S3 sync from same SHA (S3 has no built-in rollback)
5. **Database:** forward-fix or Neon PITR — migrations do not auto-undo

| Failure | Typical fix |
|---------|-------------|
| DB step red | Fix migration; redeploy |
| API red after DB | Re-run API deploy (schema may be ahead) |
| Web red after API | Re-run web deploy only |
| UI live, API not | **Deploy API immediately** or rollback UI SHA |

Full playbooks: [operations.md](./operations.md#rollback-manual).

---

## Deploy workflow options

| Input | Default | Use |
|-------|---------|-----|
| `deploy_api` | true | API image + ECS |
| `deploy_web` | true | Storefront + console |
| `run_cdk` | false | Infra/CDK changes only |

**Smoke runs even if API/web skipped** — can be misleading if surfaces were not deployed.

---

## Branding / naming conventions

| Item | Convention |
|------|------------|
| Workflow titles | `YYEKAH · CI`, `YYEKAH · Deploy · Dev` |
| Release branches | `Release_Dev`, `Release_Staging`, `Release_Prod` |
| GitHub Environment | `dev` (later: `staging`, `production`) |
| AWS / CDK context | `-c env=dev` → stacks `Yyekah*-dev` |
| Secrets Manager | `yyekah/dev/...` |
| Concurrency | `yyekah-deploy-dev` (one deploy at a time) |

---

## Later (not now)

- Deploy workflows for `Release_Staging` / `Release_Prod` with Environments `staging` / `production`
- Separate AWS accounts + Neon per environment
- Auto-deploy on push to a release branch (optional; keep manual until the team wants it)
- OIDC-only (drop access keys)
