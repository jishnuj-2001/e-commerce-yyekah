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
$authKey = Read-DotEnvValue $envFile "MSG91_AUTH_KEY"
$templateId = Read-DotEnvValue $envFile "MSG91_OTP_TEMPLATE_ID"
$widgetId = Read-DotEnvValue $envFile "MSG91_WIDGET_ID"

if (-not $authKey) {
  throw "Missing MSG91_AUTH_KEY in backend/.env"
}

$payload = [ordered]@{
  MSG91_AUTH_KEY = $authKey
  MSG91_OTP_TEMPLATE_ID = if ($templateId) { $templateId } else { "" }
  MSG91_WIDGET_ID = if ($widgetId) { $widgetId } else { "" }
}
$json = $payload | ConvertTo-Json -Compress
$tmp = Join-Path $env:TEMP "yyekah-msg91-secret.json"
[System.IO.File]::WriteAllText($tmp, $json, [System.Text.UTF8Encoding]::new($false))

$secretName = "yyekah/$EnvName/msg91"
aws secretsmanager put-secret-value `
  --secret-id $secretName `
  --secret-string "file://$tmp" `
  --region $Region | Out-Null
Remove-Item $tmp -Force
Write-Host "Updated secret $secretName"
