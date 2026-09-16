#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
OUT="${1:-$ROOT/.release}"
BUILD_ID="${BUILD_ID:-$(git -C "$ROOT" rev-parse HEAD)}"
SOURCE_DATE_EPOCH="${SOURCE_DATE_EPOCH:-$(git -C "$ROOT" show -s --format=%ct "$BUILD_ID")}"
export SOURCE_DATE_EPOCH NEXT_TELEMETRY_DISABLED=1

rm -rf "$OUT"
mkdir -p "$OUT"

build_ui() {
  local name="$1"
  (
    cd "$ROOT/$name-ui"
    npm ci
    npm run build
    find out -exec touch -h -d "@${SOURCE_DATE_EPOCH}" {} +
    tar --sort=name --mtime="@${SOURCE_DATE_EPOCH}" \
      --owner=0 --group=0 --numeric-owner -czf "$OUT/${name}.tar.gz" -C out .
  )
}

# Runtime values are injected at promotion, so these archives are identical in every account.
build_ui storefront
build_ui console

(
  cd "$OUT"
  sha256sum storefront.tar.gz console.tar.gz > checksums.txt
)

if command -v syft >/dev/null 2>&1; then
  syft dir:"$ROOT/backend" -o spdx-json="$OUT/backend.spdx.json"
else
  printf '{"spdxVersion":"SPDX-2.3","name":"yyekah-backend","comment":"Install syft for a complete SBOM"}\n' \
    > "$OUT/backend.spdx.json"
fi

python3 - "$OUT" "$BUILD_ID" "${API_IMAGE:?API_IMAGE is required}" \
  "${MIGRATOR_IMAGE:?MIGRATOR_IMAGE is required}" <<'PY'
import hashlib, json, pathlib, sys
out, build_id, api, migrator = pathlib.Path(sys.argv[1]), *sys.argv[2:]
def digest(name):
    return hashlib.sha256((out / name).read_bytes()).hexdigest()
manifest = {
    "schemaVersion": 1,
    "buildId": build_id,
    "source": {"repository": __import__("os").environ.get("GITHUB_REPOSITORY", ""), "commit": build_id},
    "images": {"api": api, "migrator": migrator},
    "web": {
        "storefront": {"file": "storefront.tar.gz", "sha256": digest("storefront.tar.gz")},
        "console": {"file": "console.tar.gz", "sha256": digest("console.tar.gz")},
    },
}
(out / "release.json").write_text(json.dumps(manifest, indent=2, sort_keys=True) + "\n")
PY
