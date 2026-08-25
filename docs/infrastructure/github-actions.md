# GitHub Actions — YYEKAH (dev)

Manual deploy pipeline for the **`dev`** AWS / CDK environment. Staging and production GitHub Environments are **not** configured yet.

| Workflow | Trigger | Purpose |
|----------|---------|---------|
| **YYEKAH · CI** | PR / push / manual | Build backend, storefront, console (no AWS) |
| **YYEKAH · Deploy · Dev** | **Manual only** (`workflow_dispatch`) | Deploy API + UIs to AWS `env=dev` |

Deploy script: [scripts/deploy-dev.sh](../../scripts/deploy-dev.sh) (Linux/CI). Local Windows: [scripts/deploy-dev.ps1](../../scripts/deploy-dev.ps1).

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

## How to deploy

1. Push code to GitHub (default branch).
2. **Actions → YYEKAH · Deploy · Dev → Run workflow**
3. Choose options:
   - **Deploy API** / **Deploy web** — usual day-to-day (default on)
   - **Also run CDK** — only when infra/CDK changed (default off)
4. Approve the Environment gate if you enabled reviewers.
5. Open the job summary for Storefront / Console / API URLs.

Local Windows remains supported:

```powershell
.\scripts\deploy-dev.ps1
```

---

## Branding / naming conventions

| Item | Convention |
|------|------------|
| Workflow titles | `YYEKAH · CI`, `YYEKAH · Deploy · Dev` |
| GitHub Environment | `dev` (later: `staging`, `production`) |
| AWS / CDK context | `-c env=dev` → stacks `Yyekah*-dev` |
| Secrets Manager | `yyekah/dev/...` |
| Concurrency | `yyekah-deploy-dev` (one deploy at a time) |

---

## Later (not now)

- GitHub Environments `staging` / `production` with separate AWS accounts + Neon
- Auto-deploy on merge to `main` (keep manual until the team wants it)
- OIDC-only (drop access keys)
