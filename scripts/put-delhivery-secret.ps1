# Push DELHIVERY_API_TOKEN from backend/.env (or env) into Secrets Manager.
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
$token = $env:DELHIVERY_API_TOKEN
if (-not $token) { $token = Read-DotEnvValue $envFile "DELHIVERY_API_TOKEN" }

if (-not $token -or $token -eq "replace-me") {
  throw "Missing DELHIVERY_API_TOKEN in backend/.env (or env)"
}

$payload = [ordered]@{ DELHIVERY_API_TOKEN = $token }
$json = $payload | ConvertTo-Json -Compress
$tmp = Join-Path $env:TEMP "yyekah-delhivery-secret.json"
[System.IO.File]::WriteAllText($tmp, $json, [System.Text.UTF8Encoding]::new($false))

$secretName = "yyekah/$EnvName/delhivery"
aws secretsmanager put-secret-value `
  --secret-id $secretName `
  --secret-string "file://$tmp" `
  --region $Region | Out-Null
Remove-Item $tmp -Force
Write-Host "Updated secret $secretName"
Write-Host "Restart ECS tasks (or re-run deploy) so Fargate picks up the new value."
