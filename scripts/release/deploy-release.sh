#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
ENV_NAME="${ENV_NAME:?ENV_NAME is required}"
AWS_ACCOUNT_ID="${AWS_ACCOUNT_ID:?AWS_ACCOUNT_ID is required}"
AWS_REGION="${AWS_REGION:?AWS_REGION is required}"
RELEASE_REF="${RELEASE_REF:?RELEASE_REF (GHCR OCI tag or digest) is required}"
MODE="${MODE:-promote}"
BAKE_SECONDS="${BAKE_SECONDS:-60}"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

actual_account="$(aws sts get-caller-identity --query Account --output text)"
[[ "$actual_account" == "$AWS_ACCOUNT_ID" ]] || {
  echo "ERROR: authenticated to account $actual_account, expected $AWS_ACCOUNT_ID" >&2
  exit 1
}
[[ "$ENV_NAME" =~ ^(dev|qa|prod)$ ]] || { echo "ERROR: invalid ENV_NAME" >&2; exit 1; }

oras pull "$RELEASE_REF" -o "$WORK"
BUNDLE_DIR="$WORK"
[[ -d "$WORK/.release" ]] && BUNDLE_DIR="$WORK/.release"
(cd "$BUNDLE_DIR" && sha256sum -c checksums.txt)
BUILD_ID="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["buildId"])' "$BUNDLE_DIR/release.json")"
API_SOURCE="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["images"]["api"])' "$BUNDLE_DIR/release.json")"
MIGRATOR_SOURCE="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["images"]["migrator"])' "$BUNDLE_DIR/release.json")"
[[ "$BUILD_ID" =~ ^[0-9a-f]{40}$ ]] || { echo "ERROR: invalid build ID" >&2; exit 1; }
if [[ -n "${EXPECTED_BUILD_ID:-}" && "$BUILD_ID" != "$EXPECTED_BUILD_ID" ]]; then
  echo "ERROR: release manifest build $BUILD_ID does not match requested $EXPECTED_BUILD_ID" >&2
  exit 1
fi

cf_out() {
  aws cloudformation describe-stacks --stack-name "$1" \
    --query "Stacks[0].Outputs[?OutputKey=='$2'].OutputValue" --output text --region "$AWS_REGION"
}
API_STACK="YyekahApi-${ENV_NAME}"
AUTH_STACK="YyekahAuth-${ENV_NAME}"
WEB_STACK="YyekahWeb-${ENV_NAME}"
ECR_URI="$(cf_out "$API_STACK" ApiEcrRepositoryUri)"
CLUSTER="$(cf_out "$API_STACK" ApiClusterName)"
SERVICE="$(cf_out "$API_STACK" ApiServiceName)"
SF_BUCKET="$(cf_out "$WEB_STACK" StorefrontBucketName)"
CO_BUCKET="$(cf_out "$WEB_STACK" ConsoleBucketName)"
SF_DIST="$(cf_out "$WEB_STACK" StorefrontDistributionId)"
CO_DIST="$(cf_out "$WEB_STACK" ConsoleDistributionId)"
API_URL="$(cf_out "$API_STACK" ApiPublicUrl)"
SF_URL="$(cf_out "$WEB_STACK" StorefrontUrl)"
CO_URL="$(cf_out "$WEB_STACK" ConsoleUrl)"
PREVIOUS_RELEASE_ID=""
if aws s3 cp "s3://$SF_BUCKET/_releases/current.json" "$WORK/previous-deployment.json" \
  --region "$AWS_REGION" >/dev/null 2>&1; then
  PREVIOUS_RELEASE_ID="$(
    python3 -c 'import json,sys; print(json.load(open(sys.argv[1])).get("releaseId",""))' \
      "$WORK/previous-deployment.json"
  )"
fi

aws ecr get-login-password --region "$AWS_REGION" |
  crane auth login -u AWS --password-stdin "${AWS_ACCOUNT_ID}.dkr.ecr.${AWS_REGION}.amazonaws.com"
copy_once() {
  local source="$1" target="$2"
  local source_digest target_digest
  source_digest="$(crane digest "$source")"
  if target_digest="$(crane digest "$target" 2>/dev/null)"; then
    [[ "$target_digest" == "$source_digest" ]] || {
      echo "ERROR: immutable target tag $target already has a different digest" >&2
      exit 1
    }
  else
    crane copy "$source" "$target"
  fi
}
copy_once "$API_SOURCE" "${ECR_URI}:api-${BUILD_ID}"
copy_once "$MIGRATOR_SOURCE" "${ECR_URI}:migrator-${BUILD_ID}"
API_DIGEST="$(crane digest "${ECR_URI}:api-${BUILD_ID}")"
MIGRATOR_DIGEST="$(crane digest "${ECR_URI}:migrator-${BUILD_ID}")"
API_IMAGE="${ECR_URI}@${API_DIGEST}"
MIGRATOR_IMAGE="${ECR_URI}@${MIGRATOR_DIGEST}"

CURRENT_TD="$(aws ecs describe-services --cluster "$CLUSTER" --services "$SERVICE" \
  --query 'services[0].taskDefinition' --output text --region "$AWS_REGION")"
DEPLOYMENT_STARTED=false
WEB_SNAPSHOTTED=false
SNAPSHOT_PREFIX="_rollback/${GITHUB_RUN_ID:-local}-${BUILD_ID}"

restore_on_failure() {
  local exit_code=$?
  trap - EXIT
  if [[ "$exit_code" != "0" && "$DEPLOYMENT_STARTED" == "true" ]]; then
    set +e
    echo "Deployment failed; restoring the previous API task and web roots" >&2
    aws ecs update-service --cluster "$CLUSTER" --service "$SERVICE" \
      --task-definition "$CURRENT_TD" --region "$AWS_REGION" >/dev/null
    aws ecs wait services-stable --cluster "$CLUSTER" --services "$SERVICE" \
      --region "$AWS_REGION"
    if [[ "$WEB_SNAPSHOTTED" == "true" ]]; then
      for bucket_dist in "$SF_BUCKET|$SF_DIST" "$CO_BUCKET|$CO_DIST"; do
        bucket="${bucket_dist%%|*}"
        dist="${bucket_dist##*|}"
        aws s3 sync "s3://$bucket/$SNAPSHOT_PREFIX/" "s3://$bucket/" --delete \
          --exclude 'releases/*' --exclude '_releases/*' --exclude '_rollback/*' \
          --region "$AWS_REGION"
        aws cloudfront create-invalidation --distribution-id "$dist" --paths '/*' \
          --region "$AWS_REGION" >/dev/null
      done
    fi
    set -e
  fi
  rm -rf "$WORK"
  exit "$exit_code"
}
trap restore_on_failure EXIT

aws ecs describe-task-definition --task-definition "$CURRENT_TD" --region "$AWS_REGION" \
  --query taskDefinition > "$WORK/task-definition.json"

register_task() {
  local image="$1" command_json="$2" family_suffix="$3"
  python3 - "$WORK/task-definition.json" "$WORK/register.json" "$image" "$command_json" "$BUILD_ID" "$family_suffix" <<'PY'
import json, sys
src, dst, image, command, build, suffix = sys.argv[1:]
d=json.load(open(src))
for k in ("taskDefinitionArn","revision","status","requiresAttributes","compatibilities","registeredAt","registeredBy"):
    d.pop(k,None)
d["family"]=d["family"].split(":")[0] + suffix
c=d["containerDefinitions"][0]
c["image"]=image
if command:
    c["command"]=json.loads(command)
    c.pop("healthCheck", None)
    c.pop("portMappings", None)
else:
    c.pop("command", None)
env=[x for x in c.get("environment",[]) if x["name"]!="BUILD_ID"]
env.append({"name":"BUILD_ID","value":build})
c["environment"]=env
json.dump(d,open(dst,"w"))
PY
  aws ecs register-task-definition --cli-input-json "file://$WORK/register.json" \
    --query 'taskDefinition.taskDefinitionArn' --output text --region "$AWS_REGION"
}

if [[ "$MODE" != "rollback" ]]; then
  MIGRATION_TD="$(register_task "$MIGRATOR_IMAGE" '["sh","scripts/migrate-deploy.sh"]' '-migrator')"
  NETWORK="$(aws ecs describe-services --cluster "$CLUSTER" --services "$SERVICE" \
    --query 'services[0].networkConfiguration' --output json --region "$AWS_REGION")"
  TASK_ARN="$(aws ecs run-task --cluster "$CLUSTER" --task-definition "$MIGRATION_TD" \
    --launch-type FARGATE --network-configuration "$NETWORK" \
    --query 'tasks[0].taskArn' --output text --region "$AWS_REGION")"
  [[ "$TASK_ARN" != "None" ]] || { echo "ERROR: migration task did not start" >&2; exit 1; }
  aws ecs wait tasks-stopped --cluster "$CLUSTER" --tasks "$TASK_ARN" --region "$AWS_REGION"
  EXIT_CODE="$(aws ecs describe-tasks --cluster "$CLUSTER" --tasks "$TASK_ARN" \
    --query 'tasks[0].containers[0].exitCode' --output text --region "$AWS_REGION")"
  if [[ "$EXIT_CODE" != "0" ]]; then
    aws ecs describe-tasks --cluster "$CLUSTER" --tasks "$TASK_ARN" \
      --query 'tasks[0].{stoppedReason:stoppedReason,containers:containers[*].{name:name,reason:reason,exitCode:exitCode}}' \
      --output json --region "$AWS_REGION" >&2
    echo "ERROR: migration exited $EXIT_CODE; API and web were not changed" >&2
    exit 1
  fi
fi

NEW_TD="$(register_task "$API_IMAGE" '' '')"
DEPLOYMENT_STARTED=true
aws ecs update-service --cluster "$CLUSTER" --service "$SERVICE" --task-definition "$NEW_TD" \
  --deployment-configuration 'deploymentCircuitBreaker={enable=true,rollback=true},maximumPercent=200,minimumHealthyPercent=100' \
  --region "$AWS_REGION" >/dev/null
aws ecs wait services-stable --cluster "$CLUSTER" --services "$SERVICE" --region "$AWS_REGION"
curl --fail --silent --show-error --retry 6 --retry-all-errors \
  "${API_URL%/}/health/ready" >/dev/null

POOL_ID="$(cf_out "$AUTH_STACK" StaffUserPoolId)"
CUSTOMER_POOL_ID="$(cf_out "$AUTH_STACK" CustomerUserPoolId)"
CONSOLE_CLIENT_ID="$(cf_out "$AUTH_STACK" ConsoleClientId)"
STOREFRONT_CLIENT_ID="$(cf_out "$AUTH_STACK" StorefrontClientId)"
deploy_web() {
  local app="$1" archive="$2" bucket="$3" dist="$4"
  local dir="$WORK/$app"
  mkdir -p "$dir"
  tar -xzf "$BUNDLE_DIR/$archive" -C "$dir"
  python3 - "$dir/runtime-config.js" "$app" <<PY
import json,sys
app=sys.argv[2]
common={"buildId":"$BUILD_ID","environment":"$ENV_NAME","apiUrl":"$API_URL","storefrontUrl":"$SF_URL","region":"$AWS_REGION"}
if app=="storefront":
  common.update({"cognitoRegion":"$AWS_REGION","cognitoCustomerPoolId":"$CUSTOMER_POOL_ID","cognitoStorefrontClientId":"$STOREFRONT_CLIENT_ID","storefrontTestAuth":False,"useApiCatalog":True,"releaseId":"$BUILD_ID"})
else:
  common.update({"authMode":"cognito","cognitoRegion":"$AWS_REGION","cognitoUserPoolId":"$POOL_ID","cognitoClientId":"$CONSOLE_CLIENT_ID","releaseId":"$BUILD_ID"})
open(sys.argv[1],"w").write("window.__YYEKAH_RUNTIME_CONFIG__="+json.dumps(common,separators=(",",":"))+";\\n")
PY
  aws s3 sync "$dir/" "s3://$bucket/releases/$BUILD_ID/" --delete --region "$AWS_REGION"
  aws s3 sync "$dir/" "s3://$bucket/" --delete --exclude 'releases/*' --exclude '_releases/*' --region "$AWS_REGION"
  aws s3 cp "$BUNDLE_DIR/release.json" "s3://$bucket/_releases/$BUILD_ID.json" \
    --metadata "environment=$ENV_NAME,mode=$MODE" --region "$AWS_REGION"
  aws cloudfront create-invalidation --distribution-id "$dist" --paths '/*' --region "$AWS_REGION" >/dev/null
}
for bucket in "$SF_BUCKET" "$CO_BUCKET"; do
  aws s3 sync "s3://$bucket/" "s3://$bucket/$SNAPSHOT_PREFIX/" \
    --exclude 'releases/*' --exclude '_releases/*' --exclude '_rollback/*' \
    --region "$AWS_REGION"
done
WEB_SNAPSHOTTED=true
deploy_web storefront storefront.tar.gz "$SF_BUCKET" "$SF_DIST"
deploy_web console console.tar.gz "$CO_BUCKET" "$CO_DIST"

curl --fail --silent --show-error --retry 6 --retry-all-errors "${API_URL%/}/health" >/dev/null
curl --fail --silent --show-error --retry 4 "$SF_URL" >/dev/null
curl --fail --silent --show-error --retry 4 "$CO_URL" >/dev/null
wait_for_web_release() {
  local base="$1"
  for _ in {1..18}; do
    if curl --fail --silent --show-error "${base%/}/runtime-config.js" | grep -F "$BUILD_ID" >/dev/null; then
      return 0
    fi
    sleep 10
  done
  echo "ERROR: $base did not serve release $BUILD_ID" >&2
  return 1
}
wait_for_web_release "$SF_URL"
wait_for_web_release "$CO_URL"
sleep "$BAKE_SECONDS"
curl --fail --silent --show-error "${API_URL%/}/health/ready" >/dev/null
ALARM_COUNT="$(
  aws cloudwatch describe-alarms \
    --alarm-name-prefix "Yyekah-${ENV_NAME}-Api-" \
    --state-value ALARM \
    --query 'length(MetricAlarms)' --output text --region "$AWS_REGION"
)"
[[ "$ALARM_COUNT" == "0" ]] || {
  aws cloudwatch describe-alarms \
    --alarm-name-prefix "Yyekah-${ENV_NAME}-Api-" \
    --state-value ALARM \
    --query 'MetricAlarms[].{name:AlarmName,reason:StateReason}' \
    --output table --region "$AWS_REGION" >&2
  echo "ERROR: API bake alarms are active; rolling back release" >&2
  exit 1
}

DEPLOYMENT_RECORD_PATH="${DEPLOYMENT_RECORD_PATH:-$WORK/deployment.json}"
python3 - "$DEPLOYMENT_RECORD_PATH" <<PY
import datetime,json,os,sys
json.dump({
  "schemaVersion":1,
  "releaseId":"$BUILD_ID",
  "previousReleaseId":"$PREVIOUS_RELEASE_ID" or None,
  "environment":"$ENV_NAME",
  "accountId":"$AWS_ACCOUNT_ID",
  "region":"$AWS_REGION",
  "mode":"$MODE",
  "apiDigest":"$API_DIGEST",
  "migratorDigest":"$MIGRATOR_DIGEST",
  "releaseBundleDigest":"${RELEASE_REF##*@}",
  "deployedAt":datetime.datetime.now(datetime.timezone.utc).isoformat(),
  "githubRunId":os.environ.get("GITHUB_RUN_ID","local")
},open(sys.argv[1],"w"),indent=2,sort_keys=True)
PY
for bucket in "$SF_BUCKET" "$CO_BUCKET"; do
  aws s3 cp "$DEPLOYMENT_RECORD_PATH" "s3://$bucket/_releases/deployments/${GITHUB_RUN_ID:-local}-${BUILD_ID}.json" --region "$AWS_REGION"
  aws s3 cp "$DEPLOYMENT_RECORD_PATH" "s3://$bucket/_releases/current.json" --region "$AWS_REGION"
  aws s3 rm "s3://$bucket/$SNAPSHOT_PREFIX/" --recursive --region "$AWS_REGION"
done
WEB_SNAPSHOTTED=false
if [[ -n "${GITHUB_STEP_SUMMARY:-}" ]]; then
  {
    echo "## ${MODE^} ${ENV_NAME}"
    echo "- Release: \`$BUILD_ID\`"
    echo "- Account: \`$AWS_ACCOUNT_ID\`"
    echo "- API digest: \`$API_DIGEST\`"
    echo "- Smoke and ${BAKE_SECONDS}s bake: passed"
  } >> "$GITHUB_STEP_SUMMARY"
fi
printf 'release=%s env=%s api=%s mode=%s\n' "$BUILD_ID" "$ENV_NAME" "$API_DIGEST" "$MODE"
