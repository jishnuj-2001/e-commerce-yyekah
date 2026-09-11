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
#   SEED_MARKETS          true|false — run npm run seed:markets after schema sync (default: false)
#   RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET / RAZORPAY_WEBHOOK_SECRET
#                         if set, updates Secrets Manager razorpay JSON
#   BREVO_API_KEY         if set, updates Secrets Manager yyekah/{env}/brevo JSON {apiKey}
#   ROOT_DOMAIN           default: yyekah.com — CDK custom domain root (-c rootDomain=…)
#                         set empty to keep CloudFront default hostnames only
#   DELHIVERY_API_TOKEN   if set, updates Secrets Manager delhivery JSON
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

ENV_NAME="${ENV_NAME:-dev}"
AWS_REGION="${AWS_REGION:-ap-south-1}"
AWS_ACCOUNT_ID="${AWS_ACCOUNT_ID:-103731055251}"
RUN_CDK="${RUN_CDK:-false}"
DEPLOY_API="${DEPLOY_API:-true}"
DEPLOY_WEB="${DEPLOY_WEB:-true}"
SEED_MARKETS="${SEED_MARKETS:-false}"
STOREFRONT_TEST_AUTH="${STOREFRONT_TEST_AUTH:-false}"
# Custom domain root for CloudFront aliases (Hostinger DNS). Empty = CF defaults only.
ROOT_DOMAIN="${ROOT_DOMAIN-yyekah.com}"

if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "ERROR: DATABASE_URL is required" >&2
  exit 1
fi

echo "==> YYEKAH deploy · env=${ENV_NAME} · region=${AWS_REGION} · rootDomain=${ROOT_DOMAIN:-<none>} · seed_markets=${SEED_MARKETS} · storefront_test_auth=${STOREFRONT_TEST_AUTH}"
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
  echo "==> CDK deploy --all -c env=${ENV_NAME}${ROOT_DOMAIN:+ -c rootDomain=${ROOT_DOMAIN}}"
  echo "    If EdgeCert is PENDING_VALIDATION: ACM us-east-1 → add Hostinger DNS CNAMEs (see docs/infrastructure/custom-domain-dev.md)"
  cd "$ROOT/infrastructure"
  if [[ ! -d node_modules ]]; then npm ci; fi
  export CDK_DEFAULT_ACCOUNT="${AWS_ACCOUNT_ID}"
  export CDK_DEFAULT_REGION="${AWS_REGION}"
  # Customer OTP lambdas need Secrets Manager SDK in the asset bundle.
  if [[ -f lambda/customer-otp/package.json ]]; then
    echo "==> npm ci infrastructure/lambda/customer-otp"
    (cd lambda/customer-otp && npm ci --omit=dev)
  fi
  # CloudFront ACM lives in us-east-1 — bootstrap that region once (idempotent).
  if [[ -n "${ROOT_DOMAIN}" ]]; then
    echo "==> CDK bootstrap aws://${AWS_ACCOUNT_ID}/us-east-1 (EdgeCert)"
    npx cdk bootstrap "aws://${AWS_ACCOUNT_ID}/us-east-1"
  fi
  CDK_ARGS=(-c "env=${ENV_NAME}" --require-approval never)
  if [[ -n "${ROOT_DOMAIN}" ]]; then
    CDK_ARGS+=(-c "rootDomain=${ROOT_DOMAIN}")
  fi
  npx cdk deploy --all "${CDK_ARGS[@]}"
  cd "$ROOT"
  put_neon_secret
fi

echo "==> Skip SES template upsert (email is Brevo HTML)"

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

if [[ -n "${BREVO_API_KEY:-}" && "${BREVO_API_KEY}" != "replace-me" ]]; then
  echo "==> Update Brevo secret"
  BREVO_JSON=$(python3 - <<'PY'
import json, os
print(json.dumps({"apiKey": os.environ["BREVO_API_KEY"]}))
PY
)
  aws secretsmanager put-secret-value \
    --secret-id "yyekah/${ENV_NAME}/brevo" \
    --secret-string "$BREVO_JSON" \
    --region "$AWS_REGION" >/dev/null || \
    echo "WARN: could not update yyekah/${ENV_NAME}/brevo (create stacks / secret first)"
fi

if [[ -n "${NEON_API_KEY:-}" && "${NEON_API_KEY}" != "replace-me" && -n "${NEON_PROJECT_ID:-}" && "${NEON_PROJECT_ID}" != "replace-me" ]]; then
  echo "==> Update Neon management secret"
  NEON_MGMT_JSON=$(python3 - <<'PY'
import json, os
print(json.dumps({
  "NEON_API_KEY": os.environ["NEON_API_KEY"],
  "NEON_PROJECT_ID": os.environ["NEON_PROJECT_ID"],
}))
PY
)
  aws secretsmanager put-secret-value \
    --secret-id "yyekah/${ENV_NAME}/neon-mgmt" \
    --secret-string "$NEON_MGMT_JSON" \
    --region "$AWS_REGION" >/dev/null || \
    echo "WARN: could not update yyekah/${ENV_NAME}/neon-mgmt (create stacks / secret first)"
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

echo "==> Prisma db push"
cd "$ROOT/backend"
if [[ ! -d node_modules ]]; then npm ci; fi
npx prisma generate
npx prisma db push --skip-generate --accept-data-loss
if [[ "$SEED_MARKETS" == "true" ]]; then
  echo "==> Seed markets"
  npm run seed:markets
fi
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
POOL_ID="$(cf_out "YyekahAuth-${ENV_NAME}" StaffUserPoolId || true)"
if [[ -z "$POOL_ID" || "$POOL_ID" == "None" ]]; then
  POOL_ID="$(cf_out "YyekahAuth-${ENV_NAME}" UserPoolId)"
fi
CUSTOMER_POOL_ID="$(cf_out "YyekahAuth-${ENV_NAME}" CustomerUserPoolId)"
CONSOLE_CLIENT_ID="$(cf_out "YyekahAuth-${ENV_NAME}" ConsoleClientId)"
STOREFRONT_CLIENT_ID="$(cf_out "YyekahAuth-${ENV_NAME}" StorefrontClientId)"
SF_BUCKET="$(cf_out "YyekahWeb-${ENV_NAME}" StorefrontBucketName)"
CO_BUCKET="$(cf_out "YyekahWeb-${ENV_NAME}" ConsoleBucketName)"
SF_DIST="$(cf_out "YyekahWeb-${ENV_NAME}" StorefrontDistributionId)"
CO_DIST="$(cf_out "YyekahWeb-${ENV_NAME}" ConsoleDistributionId)"
SF_URL="$(cf_out "YyekahWeb-${ENV_NAME}" StorefrontUrl)"
CO_URL="$(cf_out "YyekahWeb-${ENV_NAME}" ConsoleUrl)"
SF_CF_DOMAIN="$(cf_out "YyekahWeb-${ENV_NAME}" StorefrontCloudFrontDomain || true)"
CO_CF_DOMAIN="$(cf_out "YyekahWeb-${ENV_NAME}" ConsoleCloudFrontDomain || true)"
API_CF_DOMAIN="$(cf_out "YyekahApi-${ENV_NAME}" ApiCloudFrontDomain || true)"
MEDIA_CF_DOMAIN="$(cf_out "YyekahStorage-${ENV_NAME}" MediaCdnDomain || true)"
MEDIA_ASSETS_HOST="$(cf_out "YyekahStorage-${ENV_NAME}" MediaAssetsHost || true)"

echo "API:        $API_PUBLIC"
echo "Storefront: $SF_URL"
echo "Console:    $CO_URL"
if [[ -n "$MEDIA_ASSETS_HOST" && "$MEDIA_ASSETS_HOST" != "None" ]]; then
  echo "Media:      https://${MEDIA_ASSETS_HOST}"
fi
if [[ -n "$SF_CF_DOMAIN" && "$SF_CF_DOMAIN" != "None" ]]; then
  echo "CF DNS targets (Hostinger CNAME → these, no https://):"
  echo "  storefront: $SF_CF_DOMAIN"
  echo "  console:    $CO_CF_DOMAIN"
  echo "  api:        $API_CF_DOMAIN"
  if [[ -n "$MEDIA_CF_DOMAIN" && "$MEDIA_CF_DOMAIN" != "None" ]]; then
    echo "  assets:     $MEDIA_CF_DOMAIN"
  fi
fi

# Export for GitHub Actions step outputs / callers
mkdir -p "$ROOT/.deploy-out"
cat > "$ROOT/.deploy-out/urls.env" <<EOF
API_PUBLIC=${API_PUBLIC}
STOREFRONT_URL=${SF_URL}
CONSOLE_URL=${CO_URL}
STOREFRONT_CF_DOMAIN=${SF_CF_DOMAIN:-}
CONSOLE_CF_DOMAIN=${CO_CF_DOMAIN:-}
API_CF_DOMAIN=${API_CF_DOMAIN:-}
MEDIA_CF_DOMAIN=${MEDIA_CF_DOMAIN:-}
MEDIA_ASSETS_HOST=${MEDIA_ASSETS_HOST:-}
STOREFRONT_TEST_AUTH=${STOREFRONT_TEST_AUTH}
SEED_MARKETS=${SEED_MARKETS}
ROOT_DOMAIN=${ROOT_DOMAIN:-}
RAZORPAY_WEBHOOK_URL=${API_PUBLIC%/}/webhooks/razorpay
EOF

echo "==> Razorpay webhook ${API_PUBLIC%/}/webhooks/razorpay"
node "$ROOT/scripts/sync-razorpay-webhook.mjs" "${API_PUBLIC%/}/webhooks/razorpay" || \
  echo "WARN: Razorpay webhook URL was not updated — set it in the dashboard to ${API_PUBLIC%/}/webhooks/razorpay"

sync_api_storefront_test_auth() {
  local cluster="yyekah-api-${ENV_NAME}"
  local service_arn
  service_arn="$(aws ecs list-services --cluster "$cluster" --region "$AWS_REGION" --query 'serviceArns[0]' --output text)"
  if [[ -z "$service_arn" || "$service_arn" == "None" ]]; then
    return 0
  fi
  local service_name="${service_arn##*/}"
  local otp_code=""
  local storefront_public="${SF_URL:-}"
  storefront_public="${storefront_public%/}"
  local console_public="${CO_URL:-}"
  console_public="${console_public%/}"
  local sf_cf="${SF_CF_DOMAIN:-}"
  local co_cf="${CO_CF_DOMAIN:-}"
  echo "==> ECS STOREFRONT_TEST_AUTH=${STOREFRONT_TEST_AUTH} STOREFRONT_PUBLIC_URL=${storefront_public:-<unset>} COOKIE_SAMESITE=none"
  python3 - <<'PY' "$cluster" "$service_name" "$AWS_REGION" "$STOREFRONT_TEST_AUTH" "$otp_code" "$storefront_public" "$console_public" "$sf_cf" "$co_cf"
import json, subprocess, sys

cluster, service, region, auth_value, otp_code, storefront_public, console_public, sf_cf, co_cf = sys.argv[1:10]

def aws_json(args):
    return json.loads(subprocess.check_output(["aws", *args, "--region", region], text=True))

td_arn = subprocess.check_output(
    [
        "aws", "ecs", "describe-services",
        "--cluster", cluster,
        "--services", service,
        "--query", "services[0].taskDefinition",
        "--output", "text",
        "--region", region,
    ],
    text=True,
).strip()
if not td_arn or td_arn == "None":
    sys.exit(0)

td = aws_json(["ecs", "describe-task-definition", "--task-definition", td_arn])["taskDefinition"]
for key in [
    "taskDefinitionArn", "revision", "status", "requiresAttributes",
    "compatibilities", "registeredAt", "registeredBy",
]:
    td.pop(key, None)

def upsert_env(env, name, value):
    for item in env:
        if item.get("name") == name:
            if value == "":
                env.remove(item)
            else:
                item["value"] = value
            return env
    if value != "":
        env.append({"name": name, "value": value})
    return env

for container in td.get("containerDefinitions", []):
    env = list(container.get("environment") or [])
    env = upsert_env(env, "STOREFRONT_TEST_AUTH", auth_value)
    env = upsert_env(env, "OTP_DEV_CODE", "")
    env = upsert_env(env, "EMAIL_TRANSPORT", "brevo")
    env = upsert_env(env, "STOREFRONT_PUBLIC_URL", storefront_public)
    # None: localhost + CloudFront hosts can send cookies to api.dev (Lax cannot).
    # Custom domains stay valid (Secure + Origin CSRF).
    env = upsert_env(env, "COOKIE_SAMESITE", "none")
    origins = []
    for raw in (
        "http://localhost:3000",
        "http://localhost:3001",
        storefront_public,
        console_public,
        f"https://{sf_cf}" if sf_cf and sf_cf != "None" else "",
        f"https://{co_cf}" if co_cf and co_cf != "None" else "",
    ):
        o = (raw or "").strip().rstrip("/")
        if o and o not in origins:
            origins.append(o)
    if origins:
        env = upsert_env(env, "CORS_ORIGINS", ",".join(origins))
    container["environment"] = env

new_td = aws_json(["ecs", "register-task-definition", "--cli-input-json", json.dumps(td)])
new_arn = new_td["taskDefinition"]["taskDefinitionArn"]
subprocess.check_call([
    "aws", "ecs", "update-service",
    "--cluster", cluster,
    "--service", service,
    "--task-definition", new_arn,
    "--force-new-deployment",
    "--region", region,
])
print(f"Registered {new_arn}")
PY
}

# Always sync shop-auth flags onto the running task (no image rebuild required).
sync_api_storefront_test_auth

if [[ "$DEPLOY_API" == "true" ]]; then
  echo "==> Build and push API image"
  aws ecr get-login-password --region "$AWS_REGION" \
    | docker login --username AWS --password-stdin "${AWS_ACCOUNT_ID}.dkr.ecr.${AWS_REGION}.amazonaws.com"
  cd "$ROOT/backend"
  docker build -t "yyekah-api-${ENV_NAME}:latest" .
  docker tag "yyekah-api-${ENV_NAME}:latest" "${ECR_URI}:latest"
  docker push "${ECR_URI}:latest"
  cd "$ROOT"

  # Re-sync after image push so the new task definition keeps the flags.
  sync_api_storefront_test_auth

  CLUSTER="yyekah-api-${ENV_NAME}"
  SERVICE_ARN="$(aws ecs list-services --cluster "$CLUSTER" --region "$AWS_REGION" --query 'serviceArns[0]' --output text)"
  if [[ -n "$SERVICE_ARN" && "$SERVICE_ARN" != "None" ]]; then
    SERVICE_NAME="${SERVICE_ARN##*/}"
    echo "Waiting for ECS service stable..."
    aws ecs wait services-stable --cluster "$CLUSTER" --services "$SERVICE_NAME" --region "$AWS_REGION"
  fi
fi

if [[ "$DEPLOY_WEB" == "true" ]]; then
  echo "==> Build and sync storefront"
  export NEXT_PUBLIC_API_URL="$API_PUBLIC"
  export NEXT_PUBLIC_USE_API_CATALOG=true
  export NEXT_PUBLIC_STOREFRONT_TEST_AUTH="$STOREFRONT_TEST_AUTH"
  export NEXT_PUBLIC_STOREFRONT_URL="$SF_URL"
  export NEXT_PUBLIC_COGNITO_REGION="$AWS_REGION"
  export NEXT_PUBLIC_COGNITO_CUSTOMER_POOL_ID="$CUSTOMER_POOL_ID"
  export NEXT_PUBLIC_COGNITO_CLIENT_ID="$STOREFRONT_CLIENT_ID"
  cat > "$ROOT/storefront-ui/.env.production.local" <<EOF
NEXT_PUBLIC_API_URL=${API_PUBLIC}
NEXT_PUBLIC_USE_API_CATALOG=true
NEXT_PUBLIC_STOREFRONT_TEST_AUTH=${STOREFRONT_TEST_AUTH}
NEXT_PUBLIC_STOREFRONT_URL=${SF_URL}
NEXT_PUBLIC_COGNITO_REGION=${AWS_REGION}
NEXT_PUBLIC_COGNITO_CUSTOMER_POOL_ID=${CUSTOMER_POOL_ID}
NEXT_PUBLIC_COGNITO_CLIENT_ID=${STOREFRONT_CLIENT_ID}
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
NEXT_PUBLIC_STOREFRONT_URL=${SF_URL}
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
# Prefer CloudFront domains when custom DNS (dev.yyekah.com) is not resolvable yet.
smoke_base_api="$API_PUBLIC"
smoke_sf="$SF_URL"
smoke_co="$CO_URL"
if [[ -n "${API_CF_DOMAIN:-}" && "$API_CF_DOMAIN" != "None" ]]; then
  if ! curl -fsS --max-time 5 "${API_PUBLIC}/health" >/dev/null 2>&1; then
    echo "Custom API host not reachable — smoking CloudFront ${API_CF_DOMAIN}"
    smoke_base_api="https://${API_CF_DOMAIN}/api"
  fi
fi
if [[ -n "${SF_CF_DOMAIN:-}" && "$SF_CF_DOMAIN" != "None" ]]; then
  if ! curl -fsS --max-time 5 -o /dev/null "$SF_URL" >/dev/null 2>&1; then
    echo "Custom storefront host not reachable — smoking CloudFront ${SF_CF_DOMAIN}"
    smoke_sf="https://${SF_CF_DOMAIN}"
  fi
fi
if [[ -n "${CO_CF_DOMAIN:-}" && "$CO_CF_DOMAIN" != "None" ]]; then
  if ! curl -fsS --max-time 5 -o /dev/null "$CO_URL" >/dev/null 2>&1; then
    echo "Custom console host not reachable — smoking CloudFront ${CO_CF_DOMAIN}"
    smoke_co="https://${CO_CF_DOMAIN}"
  fi
fi

HEALTH_JSON="$(curl -fsS --max-time 45 "${smoke_base_api}/health")"
echo "API health: $HEALTH_JSON"
export HEALTH_JSON
python3 -c 'import json,os,sys; data=json.loads(os.environ["HEALTH_JSON"]); status=data.get("status"); checks=data.get("checks") or {}; print(f"status={status} checks={checks}");
sys.exit(1 if status=="error" or checks.get("database")=="error" else 0)'

SF_CODE="$(curl -sS -o /dev/null -w '%{http_code}' --max-time 30 "$smoke_sf")"
echo "Storefront HTTP $SF_CODE ($smoke_sf)"
[[ "$SF_CODE" == "200" ]] || { echo "Storefront check failed"; exit 1; }

CO_CODE="$(curl -sS -o /dev/null -w '%{http_code}' --max-time 30 "$smoke_co")"
echo "Console HTTP $CO_CODE ($smoke_co)"
[[ "$CO_CODE" == "200" ]] || { echo "Console check failed"; exit 1; }

echo ""
echo "Done."
if [[ "$STOREFRONT_TEST_AUTH" == "true" ]]; then
  echo "  Storefront: $SF_URL  (API OTP path — random 6-digit via Brevo)"
else
  echo "  Storefront: $SF_URL  (Cognito custom auth · 6-digit Brevo OTP)"
fi
echo "  Console:    $CO_URL  (Cognito staff login · pool $POOL_ID)"
echo "  API:        $API_PUBLIC"
echo "  Razorpay webhook: ${API_PUBLIC%/}/webhooks/razorpay"
echo "  Customer pool: $CUSTOMER_POOL_ID · storefront client: $STOREFRONT_CLIENT_ID"
if [[ -n "${SF_CF_DOMAIN:-}" && "$SF_CF_DOMAIN" != "None" ]]; then
  echo "  CF targets: sf=$SF_CF_DOMAIN co=$CO_CF_DOMAIN api=$API_CF_DOMAIN"
fi
if [[ -n "${MEDIA_ASSETS_HOST:-}" && "$MEDIA_ASSETS_HOST" != "None" ]]; then
  echo "  Media:      https://${MEDIA_ASSETS_HOST}"
  if [[ -n "${MEDIA_CF_DOMAIN:-}" && "$MEDIA_CF_DOMAIN" != "None" && "$MEDIA_CF_DOMAIN" != "$MEDIA_ASSETS_HOST" ]]; then
    echo "  Hostinger:  CNAME assets.${ENV_NAME} → ${MEDIA_CF_DOMAIN}"
  fi
fi
