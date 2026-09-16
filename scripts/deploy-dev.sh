#!/usr/bin/env bash
# Compatibility wrapper. Releases are built once by .github/workflows/release.yml.
set -euo pipefail
export ENV_NAME="${ENV_NAME:-dev}"
: "${AWS_ACCOUNT_ID:?Set the explicit dev AWS account ID}"
: "${AWS_REGION:?Set the dev AWS region}"
: "${RELEASE_REF:?Set the immutable GHCR release tag/digest}"
exec "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/release/deploy-release.sh"
