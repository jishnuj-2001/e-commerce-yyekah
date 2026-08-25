param(
  [string]$Region = "ap-south-1",
  [string]$EnvName = "dev"
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot

function Read-DotEnvValue {
  param([string]$FilePath, [string]$Key)
  if (-not (Test-Path $FilePath)) { return $null }
  $line = Get-Content $FilePath | Where-Object { $_ -match "^\s*$([regex]::Escape($Key))\s*=" } | Select-Object -First 1
  if (-not $line) { return $null }
  return ($line -replace "^\s*$([regex]::Escape($Key))\s*=\s*", '').Trim().Trim('"').Trim("'")
}

$envFile = Join-Path $Root "backend\.env"
$keyId = Read-DotEnvValue $envFile "RAZORPAY_KEY_ID"
$keySecret = Read-DotEnvValue $envFile "RAZORPAY_KEY_SECRET"
$webhook = Read-DotEnvValue $envFile "RAZORPAY_WEBHOOK_SECRET"

if (-not $keyId -or -not $keySecret -or -not $webhook) {
  throw "Missing RAZORPAY_* values in backend/.env"
}

$payload = [ordered]@{
  RAZORPAY_KEY_ID = $keyId
  RAZORPAY_KEY_SECRET = $keySecret
  RAZORPAY_WEBHOOK_SECRET = $webhook
}
$json = $payload | ConvertTo-Json -Compress
$tmp = Join-Path $env:TEMP "yyekah-razorpay-secret.json"
[System.IO.File]::WriteAllText($tmp, $json, [System.Text.UTF8Encoding]::new($false))

$secretName = "yyekah/$EnvName/razorpay"
aws secretsmanager put-secret-value `
  --secret-id $secretName `
  --secret-string "file://$tmp" `
  --region $Region | Out-Null
Remove-Item $tmp -Force
Write-Host "Updated secret $secretName"
