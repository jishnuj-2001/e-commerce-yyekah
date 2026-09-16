param(
  [Parameter(Mandatory = $true)][string]$Account,
  [Parameter(Mandatory = $true)][string]$Region,
  [Parameter(Mandatory = $true)][string]$ReleaseRef
)

$env:ENV_NAME = "dev"
$env:AWS_ACCOUNT_ID = $Account
$env:AWS_REGION = $Region
$env:RELEASE_REF = $ReleaseRef

$git = Get-Command git -ErrorAction SilentlyContinue
$gitBash = if ($git) {
  Join-Path (Split-Path (Split-Path $git.Source -Parent) -Parent) "bin\bash.exe"
}
$bash = if ($gitBash -and (Test-Path $gitBash)) {
  $gitBash
} else {
  (Get-Command bash -ErrorAction SilentlyContinue).Source
}
if (-not $bash) {
  throw "bash is required (Git for Windows or WSL) to run the immutable release deployer."
}
& $bash (Join-Path $PSScriptRoot "release/deploy-release.sh")
if ($LASTEXITCODE -ne 0) { throw "Immutable dev deployment failed." }
