#!/usr/bin/env bash
# Deploy YYEKAH to a named AWS/CDK env (default: dev).
# Used by GitHub Actions and local Linux/macOS. Windows: use deploy-dev.ps1.
#
# Required env:
#   DATABASE_URL          Neon connection string
#   AWS credentials       via env / profile / OIDC (aws cli must work)
#
# Optional env:
#   ENV_NAME              default: dev
#   AWS_REGION            default: ap-south-1
#   AWS_ACCOUNT_ID        default: 103731055251
#   RUN_CDK               true|false (default: false in CI, set true to deploy stacks)
#   DEPLOY_API            true|false (default: true)
#   DEPLOY_WEB            true|false (default: true)
#   RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET / RAZORPAY_WEBHOOK_SECRET
#                         if set, updates Secrets Manager razorpay JSON
#   RESEND_API_KEY        if set, updates Secrets Manager resend JSON
#   DELHIVERY_API_TOKEN   if set, updates Secrets Manager delhivery JSON
#   MSG91_AUTH_KEY        if set, updates Secrets Manager msg91 JSON (+ optional template/widget)
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

ENV_NAME="${ENV_NAME:-dev}"
AWS_REGION="${AWS_REGION:-ap-south-1}"
AWS_ACCOUNT_ID="${AWS_ACCOUNT_ID:-103731055251}"
RUN_CDK="${RUN_CDK:-false}"
DEPLOY_API="${DEPLOY_API:-true}"
DEPLOY_WEB="${DEPLOY_WEB:-true}"

if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "ERROR: DATABASE_URL is required" >&2
  exit 1
fi

echo "==> YYEKAH deploy · env=${ENV_NAME} · region=${AWS_REGION}"
aws sts get-caller-identity --region "$AWS_REGION"

SECRET_NAME="yyekah/${ENV_NAME}/neon-database-url"

put_neon_secret() {
  if aws secretsmanager put-secret-value \
    --secret-id "$SECRET_NAME" \
    --secret-string "$DATABASE_URL" \
    --region "$AWS_REGION" >/dev/null 2>&1; then
    echo "Updated secret $SECRET_NAME"
  else
    echo "Secret $SECRET_NAME not ready yet (create stacks first)"
  fi
}

put_neon_secret

if [[ "$RUN_CDK" == "true" ]]; then
  echo "==> CDK deploy --all -c env=${ENV_NAME}"
  cd "$ROOT/infrastructure"
  if [[ ! -d node_modules ]]; then npm ci; fi
  npx cdk deploy --all -c "env=${ENV_NAME}" --require-approval never
  cd "$ROOT"
  put_neon_secret
fi

if [[ -n "${RAZORPAY_KEY_ID:-}" && -n "${RAZORPAY_KEY_SECRET:-}" && -n "${RAZORPAY_WEBHOOK_SECRET:-}" ]]; then
  echo "==> Update Razorpay secret"
  RAZORPAY_JSON=$(python3 - <<'PY'
import json, os
print(json.dumps({
  "RAZORPAY_KEY_ID": os.environ["RAZORPAY_KEY_ID"],
  "RAZORPAY_KEY_SECRET": os.environ["RAZORPAY_KEY_SECRET"],
  "RAZORPAY_WEBHOOK_SECRET": os.environ["RAZORPAY_WEBHOOK_SECRET"],
}))
PY
)
  aws secretsmanager put-secret-value \
    --secret-id "yyekah/${ENV_NAME}/razorpay" \
    --secret-string "$RAZORPAY_JSON" \
    --region "$AWS_REGION" >/dev/null || \
    echo "WARN: could not update yyekah/${ENV_NAME}/razorpay (create stacks / secret first)"
fi

if [[ -n "${RESEND_API_KEY:-}" && "${RESEND_API_KEY}" != "replace-me" ]]; then
  echo "==> Update Resend secret"
  RESEND_JSON=$(python3 - <<'PY'
import json, os
print(json.dumps({"RESEND_API_KEY": os.environ["RESEND_API_KEY"]}))
PY
)
  aws secretsmanager put-secret-value \
    --secret-id "yyekah/${ENV_NAME}/resend" \
    --secret-string "$RESEND_JSON" \
    --region "$AWS_REGION" >/dev/null || \
    echo "WARN: could not update yyekah/${ENV_NAME}/resend (create stacks / secret first)"
fi

if [[ -n "${DELHIVERY_API_TOKEN:-}" && "${DELHIVERY_API_TOKEN}" != "replace-me" ]]; then
  echo "==> Update Delhivery secret"
  DELHIVERY_JSON=$(python3 - <<'PY'
import json, os
print(json.dumps({"DELHIVERY_API_TOKEN": os.environ["DELHIVERY_API_TOKEN"]}))
PY
)
  aws secretsmanager put-secret-value \
    --secret-id "yyekah/${ENV_NAME}/delhivery" \
    --secret-string "$DELHIVERY_JSON" \
    --region "$AWS_REGION" >/dev/null || \
    echo "WARN: could not update yyekah/${ENV_NAME}/delhivery (create stacks / secret first)"
fi

if [[ -n "${MSG91_AUTH_KEY:-}" && "${MSG91_AUTH_KEY}" != "replace-me" ]]; then
  echo "==> Update MSG91 secret"
  MSG91_JSON=$(python3 - <<'PY'
import json, os
print(json.dumps({
  "MSG91_AUTH_KEY": os.environ["MSG91_AUTH_KEY"],
  "MSG91_OTP_TEMPLATE_ID": os.environ.get("MSG91_OTP_TEMPLATE_ID", ""),
  "MSG91_WIDGET_ID": os.environ.get("MSG91_WIDGET_ID", ""),
}))
PY
)
  aws secretsmanager put-secret-value \
    --secret-id "yyekah/${ENV_NAME}/msg91" \
    --secret-string "$MSG91_JSON" \
    --region "$AWS_REGION" >/dev/null || \
    echo "WARN: could not update yyekah/${ENV_NAME}/msg91 (create stacks / secret first)"
fi

echo "==> Prisma db push"
cd "$ROOT/backend"
if [[ ! -d node_modules ]]; then npm ci; fi
npx prisma generate
npx prisma db push --skip-generate
cd "$ROOT"

cf_out() {
  local stack="$1" key="$2"
  aws cloudformation describe-stacks \
    --stack-name "$stack" \
    --query "Stacks[0].Outputs[?OutputKey=='${key}'].OutputValue" \
    --output text \
    --region "$AWS_REGION"
}

API_PUBLIC="$(cf_out "YyekahApi-${ENV_NAME}" ApiPublicUrl || true)"
if [[ -z "$API_PUBLIC" || "$API_PUBLIC" == "None" ]]; then
  API_URL="$(cf_out "YyekahApi-${ENV_NAME}" ApiUrl)"
  API_PUBLIC="${API_URL%/}/api"
fi
ECR_URI="$(cf_out "YyekahApi-${ENV_NAME}" ApiEcrRepositoryUri)"
POOL_ID="$(cf_out "YyekahAuth-${ENV_NAME}" UserPoolId)"
CONSOLE_CLIENT_ID="$(cf_out "YyekahAuth-${ENV_NAME}" ConsoleClientId)"
SF_BUCKET="$(cf_out "YyekahWeb-${ENV_NAME}" StorefrontBucketName)"
CO_BUCKET="$(cf_out "YyekahWeb-${ENV_NAME}" ConsoleBucketName)"
SF_DIST="$(cf_out "YyekahWeb-${ENV_NAME}" StorefrontDistributionId)"
CO_DIST="$(cf_out "YyekahWeb-${ENV_NAME}" ConsoleDistributionId)"
SF_URL="$(cf_out "YyekahWeb-${ENV_NAME}" StorefrontUrl)"
CO_URL="$(cf_out "YyekahWeb-${ENV_NAME}" ConsoleUrl)"

echo "API:        $API_PUBLIC"
echo "Storefront: $SF_URL"
echo "Console:    $CO_URL"

# Export for GitHub Actions step outputs / callers
mkdir -p "$ROOT/.deploy-out"
cat > "$ROOT/.deploy-out/urls.env" <<EOF
API_PUBLIC=${API_PUBLIC}
STOREFRONT_URL=${SF_URL}
CONSOLE_URL=${CO_URL}
EOF

if [[ "$DEPLOY_API" == "true" ]]; then
  echo "==> Build and push API image"
  aws ecr get-login-password --region "$AWS_REGION" \
    | docker login --username AWS --password-stdin "${AWS_ACCOUNT_ID}.dkr.ecr.${AWS_REGION}.amazonaws.com"
  cd "$ROOT/backend"
  docker build -t "yyekah-api-${ENV_NAME}:latest" .
  docker tag "yyekah-api-${ENV_NAME}:latest" "${ECR_URI}:latest"
  docker push "${ECR_URI}:latest"
  cd "$ROOT"

  CLUSTER="yyekah-api-${ENV_NAME}"
  SERVICE_ARN="$(aws ecs list-services --cluster "$CLUSTER" --region "$AWS_REGION" --query 'serviceArns[0]' --output text)"
  if [[ -n "$SERVICE_ARN" && "$SERVICE_ARN" != "None" ]]; then
    SERVICE_NAME="${SERVICE_ARN##*/}"
    aws ecs update-service --cluster "$CLUSTER" --service "$SERVICE_NAME" --force-new-deployment --region "$AWS_REGION" >/dev/null
    echo "Waiting for ECS service stable..."
    aws ecs wait services-stable --cluster "$CLUSTER" --services "$SERVICE_NAME" --region "$AWS_REGION"
  fi
fi

if [[ "$DEPLOY_WEB" == "true" ]]; then
  echo "==> Build and sync storefront"
  export NEXT_PUBLIC_API_URL="$API_PUBLIC"
  export NEXT_PUBLIC_USE_API_CATALOG=true
  cat > "$ROOT/storefront-ui/.env.production.local" <<EOF
NEXT_PUBLIC_API_URL=${API_PUBLIC}
NEXT_PUBLIC_USE_API_CATALOG=true
EOF
  cd "$ROOT/storefront-ui"
  if [[ ! -d node_modules ]]; then npm ci; fi
  npm run build
  aws s3 sync out/ "s3://${SF_BUCKET}" --delete --region "$AWS_REGION"
  aws cloudfront create-invalidation --distribution-id "$SF_DIST" --paths "/*" --region "$AWS_REGION" >/dev/null

  echo "==> Build and sync console"
  export NEXT_PUBLIC_AUTH_MODE=cognito
  export NEXT_PUBLIC_COGNITO_REGION="$AWS_REGION"
  export NEXT_PUBLIC_COGNITO_USER_POOL_ID="$POOL_ID"
  export NEXT_PUBLIC_COGNITO_CLIENT_ID="$CONSOLE_CLIENT_ID"
  cat > "$ROOT/console-ui/.env.production.local" <<EOF
NEXT_PUBLIC_API_URL=${API_PUBLIC}
NEXT_PUBLIC_AUTH_MODE=cognito
NEXT_PUBLIC_COGNITO_REGION=${AWS_REGION}
NEXT_PUBLIC_COGNITO_USER_POOL_ID=${POOL_ID}
NEXT_PUBLIC_COGNITO_CLIENT_ID=${CONSOLE_CLIENT_ID}
EOF
  cd "$ROOT/console-ui"
  if [[ ! -d node_modules ]]; then npm ci; fi
  npm run build
  aws s3 sync out/ "s3://${CO_BUCKET}" --delete --region "$AWS_REGION"
  aws cloudfront create-invalidation --distribution-id "$CO_DIST" --paths "/*" --region "$AWS_REGION" >/dev/null
  cd "$ROOT"
fi

echo "==> Smoke"
HEALTH_JSON="$(curl -fsS --max-time 45 "${API_PUBLIC}/health")"
echo "API health: $HEALTH_JSON"
export HEALTH_JSON
python3 -c 'import json,os,sys; data=json.loads(os.environ["HEALTH_JSON"]); status=data.get("status"); checks=data.get("checks") or {}; print(f"status={status} checks={checks}");
sys.exit(1 if status=="error" or checks.get("database")=="error" else 0)'

SF_CODE="$(curl -sS -o /dev/null -w '%{http_code}' --max-time 30 "$SF_URL")"
echo "Storefront HTTP $SF_CODE"
[[ "$SF_CODE" == "200" ]] || { echo "Storefront check failed"; exit 1; }

CO_CODE="$(curl -sS -o /dev/null -w '%{http_code}' --max-time 30 "$CO_URL")"
echo "Console HTTP $CO_CODE"
[[ "$CO_CODE" == "200" ]] || { echo "Console check failed"; exit 1; }

echo ""
echo "Done."
echo "  Storefront: $SF_URL"
echo "  Console:    $CO_URL"
echo "  API:        $API_PUBLIC"
