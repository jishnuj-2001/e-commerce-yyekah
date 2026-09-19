#!/usr/bin/env bash
# Local quality baseline: Semgrep (Docker) + Knip (backend + storefront).
# Usage from repo root: bash scripts/quality-scan.sh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

echo "==> Semgrep (typescript / nodejs / react / nextjs / security-audit + .semgrep.yml)"
docker run --rm \
  --volume "$ROOT:/src" \
  --workdir /src \
  semgrep/semgrep:1.110.0 \
  semgrep scan \
  --config=p/typescript \
  --config=p/nodejs \
  --config=p/react \
  --config=p/nextjs \
  --config=p/security-audit \
  --config=.semgrep.yml \
  --error \
  --metrics=off \
  || true

echo ""
echo "==> Knip · backend (files / deps)"
(cd backend && npm run quality:knip) || true

echo ""
echo "==> Knip · storefront-ui (files / deps)"
(cd storefront-ui && npm run quality:knip) || true

echo ""
echo "Done. Review findings above; CI job 'Code quality' runs the same Semgrep packs."
