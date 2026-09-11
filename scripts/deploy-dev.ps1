# Deploy YYEKAH dev: CDK stacks, API image, static UIs to S3/CloudFront.
# Requires: aws cli, docker, node/npm, CDK deps installed in infrastructure/
param(
  [string]$Region = "ap-south-1",
  [string]$EnvName = "dev",
  [string]$Account = "103731055251",
  [string]$RootDomain = "yyekah.com",
  [switch]$SkipCdk,
  [bool]$StorefrontTestAuth = $false
)

$Root = Split-Path -Parent $PSScriptRoot
$StorefrontTestAuthValue = if ($StorefrontTestAuth) { "true" } else { "false" }
Write-Host "Storefront test auth (API OTP path): $StorefrontTestAuthValue"
Write-Host "Custom domain root: $(if ($RootDomain) { $RootDomain } else { '<none>' })"

function Read-DotEnvValue {
  param([string]$FilePath, [string]$Key)
  if (-not (Test-Path $FilePath)) { return $null }
  $line = Get-Content $FilePath | Where-Object { $_ -match "^\s*$([regex]::Escape($Key))\s*=" } | Select-Object -First 1
  if (-not $line) { return $null }
  return ($line -replace "^\s*$([regex]::Escape($Key))\s*=\s*", '').Trim().Trim('"').Trim("'")
}

Write-Host "==> Caller identity"
aws sts get-caller-identity --region $Region | Out-Host

$DbUrl = $env:DATABASE_URL
if (-not $DbUrl) {
  $DbUrl = Read-DotEnvValue (Join-Path $Root "backend\.env") "DATABASE_URL"
}
if (-not $DbUrl) {
  throw "Set DATABASE_URL env or backend/.env before deploy (Neon connection string)."
}

Write-Host "==> Ensure Neon secret value"
$SecretName = "yyekah/$EnvName/neon-database-url"
aws secretsmanager put-secret-value `
  --secret-id $SecretName `
  --secret-string $DbUrl `
  --region $Region 2>$null
if ($LASTEXITCODE -ne 0) {
  Write-Host "Secret may not exist yet (created on cdk deploy). Will update after stacks."
}

Write-Host "==> CDK deploy --all"
if ($SkipCdk) {
  Write-Host "Skipping CDK (-SkipCdk)"
} else {
Set-Location (Join-Path $Root "infrastructure")
if (-not (Test-Path "node_modules")) { npm ci }
$otpDir = Join-Path $Root "infrastructure\lambda\customer-otp"
if (Test-Path (Join-Path $otpDir "package.json")) {
  Write-Host "==> npm ci infrastructure/lambda/customer-otp"
  Push-Location $otpDir
  npm ci --omit=dev
  Pop-Location
}
$env:CDK_DEFAULT_ACCOUNT = $Account
$env:CDK_DEFAULT_REGION = $Region
if ($RootDomain) {
  Write-Host "==> CDK bootstrap aws://${Account}/us-east-1 (EdgeCert / ACM)"
  & npx cdk bootstrap "aws://${Account}/us-east-1"
  if ($LASTEXITCODE -ne 0) { throw "cdk bootstrap us-east-1 failed" }
  Write-Host "    rootDomain=$RootDomain (ACM us-east-1 — add Hostinger validation CNAMEs if PENDING)"
}
$cdkArgs = @("deploy", "--all", "-c", "env=$EnvName", "--require-approval", "never")
if ($RootDomain) {
  $cdkArgs += @("-c", "rootDomain=$RootDomain")
}
& npx cdk @cdkArgs
if ($LASTEXITCODE -ne 0) { throw "cdk deploy failed" }
}

Write-Host "==> Skip SES template upsert (email is Brevo HTML)"
Set-Location $Root

aws secretsmanager put-secret-value `
  --secret-id $SecretName `
  --secret-string $DbUrl `
  --region $Region | Out-Null

$BackendEnv = Join-Path $Root "backend\.env"
$RzKeyId = $env:RAZORPAY_KEY_ID
if (-not $RzKeyId) { $RzKeyId = Read-DotEnvValue $BackendEnv "RAZORPAY_KEY_ID" }
$RzKeySecret = $env:RAZORPAY_KEY_SECRET
if (-not $RzKeySecret) { $RzKeySecret = Read-DotEnvValue $BackendEnv "RAZORPAY_KEY_SECRET" }
$RzWebhook = $env:RAZORPAY_WEBHOOK_SECRET
if (-not $RzWebhook) { $RzWebhook = Read-DotEnvValue $BackendEnv "RAZORPAY_WEBHOOK_SECRET" }
if ($RzKeyId -and $RzKeySecret -and $RzWebhook) {
  & (Join-Path $Root "scripts\put-razorpay-secret.ps1") -Region $Region -EnvName $EnvName
} else {
  Write-Warning "Razorpay keys missing in backend/.env - payments will fail until secret is set."
}

$DelhiveryToken = $env:DELHIVERY_API_TOKEN
if (-not $DelhiveryToken) { $DelhiveryToken = Read-DotEnvValue $BackendEnv "DELHIVERY_API_TOKEN" }
if ($DelhiveryToken -and $DelhiveryToken -ne "replace-me") {
  & (Join-Path $Root "scripts\put-delhivery-secret.ps1") -Region $Region -EnvName $EnvName
} else {
  Write-Warning "Delhivery token missing - shipping API calls fail until secret yyekah/$EnvName/delhivery is set."
}

# MSG91 secret removed from CDK stack — SMS deferred until India DLT

$BrevoKey = $env:BREVO_API_KEY
if (-not $BrevoKey) { $BrevoKey = Read-DotEnvValue $BackendEnv "BREVO_API_KEY" }
if ($BrevoKey -and $BrevoKey -ne "replace-me") {
  $BrevoJson = (@{ apiKey = $BrevoKey } | ConvertTo-Json -Compress)
  aws secretsmanager put-secret-value `
    --secret-id "yyekah/$EnvName/brevo" `
    --secret-string $BrevoJson `
    --region $Region 2>$null
  if ($LASTEXITCODE -ne 0) {
    Write-Warning "Could not update yyekah/$EnvName/brevo (create stacks / secret first)."
  } else {
    Write-Host "==> Updated Brevo secret"
  }
} else {
  Write-Warning "BREVO_API_KEY missing — OTP and order mail fail until secret yyekah/$EnvName/brevo is set."
}

$NeonApiKey = $env:NEON_API_KEY
if (-not $NeonApiKey) { $NeonApiKey = Read-DotEnvValue $BackendEnv "NEON_API_KEY" }
$NeonProjectId = $env:NEON_PROJECT_ID
if (-not $NeonProjectId) { $NeonProjectId = Read-DotEnvValue $BackendEnv "NEON_PROJECT_ID" }
if ($NeonApiKey -and $NeonApiKey -ne "replace-me" -and $NeonProjectId -and $NeonProjectId -ne "replace-me") {
  $NeonJson = (@{ NEON_API_KEY = $NeonApiKey; NEON_PROJECT_ID = $NeonProjectId } | ConvertTo-Json -Compress)
  aws secretsmanager put-secret-value `
    --secret-id "yyekah/$EnvName/neon-mgmt" `
    --secret-string $NeonJson `
    --region $Region 2>$null
  if ($LASTEXITCODE -ne 0) {
    Write-Warning "Could not update yyekah/$EnvName/neon-mgmt (create stacks / secret first)."
  } else {
    Write-Host "==> Updated Neon management secret"
  }
} else {
  Write-Warning "NEON_API_KEY / NEON_PROJECT_ID missing — Providers Neon tile stays Not configured until yyekah/$EnvName/neon-mgmt is set."
}

Write-Host "==> Prisma db push (Neon schema sync)"
Set-Location (Join-Path $Root "backend")
if (-not (Test-Path "node_modules")) { npm ci }
$env:DATABASE_URL = $DbUrl
npx prisma generate
npx prisma db push --skip-generate --accept-data-loss
if ($env:SEED_MARKETS -eq "true") {
  Write-Host "==> Seed markets"
  npm run seed:markets
  if ($LASTEXITCODE -ne 0) { throw "seed:markets failed" }
}
Set-Location $Root

$ApiPublic = aws cloudformation describe-stacks `
  --stack-name "YyekahApi-$EnvName" `
  --query "Stacks[0].Outputs[?OutputKey=='ApiPublicUrl'].OutputValue" `
  --output text `
  --region $Region
if (-not $ApiPublic -or $ApiPublic -eq "None") {
  $ApiUrl = aws cloudformation describe-stacks `
    --stack-name "YyekahApi-$EnvName" `
    --query "Stacks[0].Outputs[?OutputKey=='ApiUrl'].OutputValue" `
    --output text `
    --region $Region
  $ApiPublic = "$ApiUrl/api"
}
$EcrUri = aws cloudformation describe-stacks `
  --stack-name "YyekahApi-$EnvName" `
  --query "Stacks[0].Outputs[?OutputKey=='ApiEcrRepositoryUri'].OutputValue" `
  --output text `
  --region $Region
$PoolId = aws cloudformation describe-stacks `
  --stack-name "YyekahAuth-$EnvName" `
  --query "Stacks[0].Outputs[?OutputKey=='StaffUserPoolId'].OutputValue" `
  --output text `
  --region $Region
if (-not $PoolId -or $PoolId -eq "None") {
  $PoolId = aws cloudformation describe-stacks `
    --stack-name "YyekahAuth-$EnvName" `
    --query "Stacks[0].Outputs[?OutputKey=='UserPoolId'].OutputValue" `
    --output text `
    --region $Region
}
$CustomerPoolId = aws cloudformation describe-stacks `
  --stack-name "YyekahAuth-$EnvName" `
  --query "Stacks[0].Outputs[?OutputKey=='CustomerUserPoolId'].OutputValue" `
  --output text `
  --region $Region
$ConsoleClientId = aws cloudformation describe-stacks `
  --stack-name "YyekahAuth-$EnvName" `
  --query "Stacks[0].Outputs[?OutputKey=='ConsoleClientId'].OutputValue" `
  --output text `
  --region $Region
$StorefrontClientId = aws cloudformation describe-stacks `
  --stack-name "YyekahAuth-$EnvName" `
  --query "Stacks[0].Outputs[?OutputKey=='StorefrontClientId'].OutputValue" `
  --output text `
  --region $Region
$SfBucket = aws cloudformation describe-stacks `
  --stack-name "YyekahWeb-$EnvName" `
  --query "Stacks[0].Outputs[?OutputKey=='StorefrontBucketName'].OutputValue" `
  --output text `
  --region $Region
$CoBucket = aws cloudformation describe-stacks `
  --stack-name "YyekahWeb-$EnvName" `
  --query "Stacks[0].Outputs[?OutputKey=='ConsoleBucketName'].OutputValue" `
  --output text `
  --region $Region
$SfDist = aws cloudformation describe-stacks `
  --stack-name "YyekahWeb-$EnvName" `
  --query "Stacks[0].Outputs[?OutputKey=='StorefrontDistributionId'].OutputValue" `
  --output text `
  --region $Region
$CoDist = aws cloudformation describe-stacks `
  --stack-name "YyekahWeb-$EnvName" `
  --query "Stacks[0].Outputs[?OutputKey=='ConsoleDistributionId'].OutputValue" `
  --output text `
  --region $Region
$SfUrl = aws cloudformation describe-stacks `
  --stack-name "YyekahWeb-$EnvName" `
  --query "Stacks[0].Outputs[?OutputKey=='StorefrontUrl'].OutputValue" `
  --output text `
  --region $Region
$CoUrl = aws cloudformation describe-stacks `
  --stack-name "YyekahWeb-$EnvName" `
  --query "Stacks[0].Outputs[?OutputKey=='ConsoleUrl'].OutputValue" `
  --output text `
  --region $Region
$SfCfDomain = aws cloudformation describe-stacks `
  --stack-name "YyekahWeb-$EnvName" `
  --query "Stacks[0].Outputs[?OutputKey=='StorefrontCloudFrontDomain'].OutputValue" `
  --output text `
  --region $Region 2>$null
$CoCfDomain = aws cloudformation describe-stacks `
  --stack-name "YyekahWeb-$EnvName" `
  --query "Stacks[0].Outputs[?OutputKey=='ConsoleCloudFrontDomain'].OutputValue" `
  --output text `
  --region $Region 2>$null
$ApiCfDomain = aws cloudformation describe-stacks `
  --stack-name "YyekahApi-$EnvName" `
  --query "Stacks[0].Outputs[?OutputKey=='ApiCloudFrontDomain'].OutputValue" `
  --output text `
  --region $Region 2>$null
$MediaCfDomain = aws cloudformation describe-stacks `
  --stack-name "YyekahStorage-$EnvName" `
  --query "Stacks[0].Outputs[?OutputKey=='MediaCdnDomain'].OutputValue" `
  --output text `
  --region $Region 2>$null
$MediaAssetsHost = aws cloudformation describe-stacks `
  --stack-name "YyekahStorage-$EnvName" `
  --query "Stacks[0].Outputs[?OutputKey=='MediaAssetsHost'].OutputValue" `
  --output text `
  --region $Region 2>$null

Write-Host "API: $ApiPublic"
Write-Host "Storefront: $SfUrl"
Write-Host "Console: $CoUrl"
if ($MediaAssetsHost -and $MediaAssetsHost -ne "None") {
  Write-Host "Media: https://$MediaAssetsHost"
}
if ($SfCfDomain -and $SfCfDomain -ne "None") {
  Write-Host "CF DNS targets (Hostinger CNAME):"
  Write-Host "  storefront: $SfCfDomain"
  Write-Host "  console:    $CoCfDomain"
  Write-Host "  api:        $ApiCfDomain"
  if ($MediaCfDomain -and $MediaCfDomain -ne "None") {
    Write-Host "  assets:     $MediaCfDomain"
  }
}
$RazorpayWebhookUrl = "$($ApiPublic.TrimEnd('/'))/webhooks/razorpay"
Write-Host "Razorpay webhook: $RazorpayWebhookUrl"
node "$Root\scripts\sync-razorpay-webhook.mjs" $RazorpayWebhookUrl
if ($LASTEXITCODE -ne 0) {
  Write-Warning "Razorpay webhook URL was not updated — set it in the dashboard to $RazorpayWebhookUrl"
}

# Persist production env templates for manual builds
$sfEnvPath = Join-Path $Root "storefront-ui\.env.production"
@(
  "NEXT_PUBLIC_API_URL=$ApiPublic"
  "NEXT_PUBLIC_USE_API_CATALOG=true"
  "NEXT_PUBLIC_STOREFRONT_TEST_AUTH=$StorefrontTestAuthValue"
  "NEXT_PUBLIC_STOREFRONT_URL=$SfUrl"
  "NEXT_PUBLIC_COGNITO_REGION=$Region"
  "NEXT_PUBLIC_COGNITO_CUSTOMER_POOL_ID=$CustomerPoolId"
  "NEXT_PUBLIC_COGNITO_CLIENT_ID=$StorefrontClientId"
) | Set-Content $sfEnvPath -Encoding utf8
$coEnvPath = Join-Path $Root "console-ui\.env.production"
@(
  "NEXT_PUBLIC_API_URL=$ApiPublic"
  "NEXT_PUBLIC_STOREFRONT_URL=$SfUrl"
  "NEXT_PUBLIC_AUTH_MODE=cognito"
  "NEXT_PUBLIC_COGNITO_REGION=$Region"
  "NEXT_PUBLIC_COGNITO_USER_POOL_ID=$PoolId"
  "NEXT_PUBLIC_COGNITO_CLIENT_ID=$ConsoleClientId"
) | Set-Content $coEnvPath -Encoding utf8

Write-Host "==> Build and push API image"
docker info 2>$null | Out-Null
if ($LASTEXITCODE -ne 0) {
  throw "Docker Desktop is not running. Start Docker, then re-run this script so the API image can be pushed."
}
aws ecr get-login-password --region $Region | docker login --username AWS --password-stdin "$Account.dkr.ecr.$Region.amazonaws.com"
if ($LASTEXITCODE -ne 0) { throw "ECR login failed" }
Set-Location (Join-Path $Root "backend")
$ApiImageLocal = "yyekah-api-${EnvName}"
docker build -t "${ApiImageLocal}:latest" .
if ($LASTEXITCODE -ne 0) { throw "docker build failed" }
# Use ${EnvName}:latest - bare $EnvName:latest breaks PowerShell parsing
docker tag "${ApiImageLocal}:latest" "${EcrUri}:latest"
if ($LASTEXITCODE -ne 0) { throw "docker tag failed" }
docker push "${EcrUri}:latest"
if ($LASTEXITCODE -ne 0) { throw "docker push failed" }

$Cluster = "yyekah-api-$EnvName"
$Service = aws ecs list-services --cluster $Cluster --region $Region --query "serviceArns[0]" --output text
if ($Service -and $Service -ne "None") {
  aws ecs update-service --cluster $Cluster --service $Service --force-new-deployment --region $Region | Out-Null
  Write-Host "Waiting for ECS service stable..."
  $ServiceName = ($Service -split '/')[-1]
  aws ecs wait services-stable --cluster $Cluster --services $ServiceName --region $Region
}

Write-Host "==> Build static UIs"
# .env.local overrides .env.production on build — use .env.production.local for deploy
$sfProdLocal = Join-Path $Root "storefront-ui\.env.production.local"
$coProdLocal = Join-Path $Root "console-ui\.env.production.local"
@(
  "NEXT_PUBLIC_API_URL=$ApiPublic"
  "NEXT_PUBLIC_USE_API_CATALOG=true"
  "NEXT_PUBLIC_STOREFRONT_TEST_AUTH=$StorefrontTestAuthValue"
  "NEXT_PUBLIC_STOREFRONT_URL=$SfUrl"
  "NEXT_PUBLIC_COGNITO_REGION=$Region"
  "NEXT_PUBLIC_COGNITO_CUSTOMER_POOL_ID=$CustomerPoolId"
  "NEXT_PUBLIC_COGNITO_CLIENT_ID=$StorefrontClientId"
) | Set-Content $sfProdLocal -Encoding utf8
@(
  "NEXT_PUBLIC_API_URL=$ApiPublic"
  "NEXT_PUBLIC_STOREFRONT_URL=$SfUrl"
  "NEXT_PUBLIC_AUTH_MODE=cognito"
  "NEXT_PUBLIC_COGNITO_REGION=$Region"
  "NEXT_PUBLIC_COGNITO_USER_POOL_ID=$PoolId"
  "NEXT_PUBLIC_COGNITO_CLIENT_ID=$ConsoleClientId"
) | Set-Content $coProdLocal -Encoding utf8

# Shell env as backup (Next.js also reads process.env when already set)
$env:NEXT_PUBLIC_API_URL = $ApiPublic
$env:NEXT_PUBLIC_STOREFRONT_URL = $SfUrl
$env:NEXT_PUBLIC_USE_API_CATALOG = "true"
$env:NEXT_PUBLIC_STOREFRONT_TEST_AUTH = $StorefrontTestAuthValue
$env:NEXT_PUBLIC_COGNITO_REGION = $Region
$env:NEXT_PUBLIC_COGNITO_CUSTOMER_POOL_ID = $CustomerPoolId
$env:NEXT_PUBLIC_COGNITO_CLIENT_ID = $StorefrontClientId
$env:NEXT_PUBLIC_AUTH_MODE = "cognito"
$env:NEXT_PUBLIC_COGNITO_USER_POOL_ID = $PoolId

Set-Location (Join-Path $Root "storefront-ui")
if (-not (Test-Path "node_modules")) { npm ci }
npm run build
if ($LASTEXITCODE -ne 0) { throw "storefront build failed" }
aws s3 sync out/ "s3://$SfBucket" --delete --region $Region
aws cloudfront create-invalidation --distribution-id $SfDist --paths "/*" --region $Region | Out-Null

Set-Location (Join-Path $Root "console-ui")
$env:NEXT_PUBLIC_COGNITO_CLIENT_ID = $ConsoleClientId
if (-not (Test-Path "node_modules")) { npm ci }
npm run build
if ($LASTEXITCODE -ne 0) { throw "console build failed" }
aws s3 sync out/ "s3://$CoBucket" --delete --region $Region
aws cloudfront create-invalidation --distribution-id $CoDist --paths "/*" --region $Region | Out-Null

Write-Host "==> Smoke"
# Prefer CloudFront domains when custom DNS (dev.yyekah.com) is not resolvable yet.
$smokeApi = $ApiPublic
$smokeSf = $SfUrl
$smokeCo = $CoUrl
function Test-HttpOk([string]$Uri, [int]$TimeoutSec = 5) {
  try {
    $r = Invoke-WebRequest -Uri $Uri -UseBasicParsing -TimeoutSec $TimeoutSec
    return ($r.StatusCode -ge 200 -and $r.StatusCode -lt 400)
  } catch {
    return $false
  }
}
if ($ApiCfDomain -and $ApiCfDomain -ne "None") {
  if (-not (Test-HttpOk "$ApiPublic/health")) {
    Write-Host "Custom API host not reachable — smoking CloudFront $ApiCfDomain"
    $smokeApi = "https://$ApiCfDomain/api"
  }
}
if ($SfCfDomain -and $SfCfDomain -ne "None") {
  if (-not (Test-HttpOk $SfUrl)) {
    Write-Host "Custom storefront host not reachable — smoking CloudFront $SfCfDomain"
    $smokeSf = "https://$SfCfDomain"
  }
}
if ($CoCfDomain -and $CoCfDomain -ne "None") {
  if (-not (Test-HttpOk $CoUrl)) {
    Write-Host "Custom console host not reachable — smoking CloudFront $CoCfDomain"
    $smokeCo = "https://$CoCfDomain"
  }
}

try {
  $health = Invoke-RestMethod -Uri "$smokeApi/health" -TimeoutSec 45
  Write-Host "API health: $($health.status) ($smokeApi)"
  if ($health.status -eq "error") {
    throw "API health status is error"
  }
  if ($health.checks -and $health.checks.database -and $health.checks.database -ne "ok") {
    throw "API database check failed: $($health.checks.database)"
  }
} catch {
  throw "API health check failed: $_"
}
try {
  $code = (Invoke-WebRequest -Uri $smokeSf -UseBasicParsing -TimeoutSec 30).StatusCode
  Write-Host "Storefront HTTP $code ($smokeSf)"
  if ($code -ne 200) { throw "Storefront returned HTTP $code" }
} catch {
  throw "Storefront check failed: $_"
}
try {
  $code = (Invoke-WebRequest -Uri $smokeCo -UseBasicParsing -TimeoutSec 30).StatusCode
  Write-Host "Console HTTP $code ($smokeCo)"
  if ($code -ne 200) { throw "Console returned HTTP $code" }
} catch {
  throw "Console check failed: $_"
}

Write-Host ""
Write-Host "Done."
if ($StorefrontTestAuthValue -eq "true") {
  Write-Host "  Storefront: $SfUrl  (API OTP path — random 6-digit via Brevo)"
} else {
  Write-Host "  Storefront: $SfUrl  (Cognito custom auth · 6-digit Brevo OTP)"
}
Write-Host "  Console:    $CoUrl  (staff pool $PoolId)"
Write-Host "  API:        $ApiPublic"
Write-Host "  Customer pool: $CustomerPoolId / storefront client: $StorefrontClientId"
if ($MediaAssetsHost -and $MediaAssetsHost -ne "None") {
  Write-Host "  Media: https://$MediaAssetsHost"
  if ($MediaCfDomain -and $MediaCfDomain -ne "None" -and $MediaCfDomain -ne $MediaAssetsHost) {
    Write-Host "  Hostinger: CNAME assets.$EnvName → $MediaCfDomain"
  }
}
