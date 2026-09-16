#!/usr/bin/env sh
set -eu

BASELINE="prisma/baseline/20260916200000.sql"
FIRST_FORWARD_MIGRATION="20260916203000_provider_runtime_modes"

: "${DATABASE_URL:?DATABASE_URL is required}"

database_state="$(
  node <<'NODE'
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
prisma.$queryRawUnsafe(`
  SELECT
    (SELECT count(*) FROM pg_tables
      WHERE schemaname = 'public' AND tablename <> '_prisma_migrations')::text AS app_tables,
    CASE WHEN to_regclass('public._prisma_migrations') IS NULL
      THEN 'absent' ELSE 'present' END AS migration_table
`).then(([row]) => {
  process.stdout.write(`${row.app_tables}|${row.migration_table}`);
}).finally(() => prisma.$disconnect());
NODE
)"
app_table_count="${database_state%%|*}"
migration_table="${database_state##*|}"

if [ "$app_table_count" = "0" ]; then
  if [ "$migration_table" != "absent" ]; then
    echo "Refusing to baseline a non-pristine database with migration metadata." >&2
    exit 1
  fi

  echo "Pristine database detected; applying reviewed schema baseline."
  clean_baseline="$(mktemp)"
  trap 'rm -f "$clean_baseline"' EXIT
  node - "$BASELINE" "$clean_baseline" <<'NODE'
const fs = require('node:fs');
const source = fs.readFileSync(process.argv[2], 'utf8').replace(/^\uFEFF/, '');
fs.writeFileSync(process.argv[3], source, 'utf8');
NODE
  npx prisma db execute --file "$clean_baseline" --schema prisma/schema.prisma
  for directory in prisma/migrations/*; do
    migration="$(basename "$directory")"
    [ -d "$directory" ] || continue
    [ "$migration" = "$FIRST_FORWARD_MIGRATION" ] && break
    npx prisma migrate resolve --applied "$migration"
  done
fi

exec npx prisma migrate deploy
