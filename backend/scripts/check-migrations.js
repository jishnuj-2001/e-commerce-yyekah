const { execFileSync } = require('node:child_process');

const base = process.env.MIGRATION_BASE_SHA || 'HEAD';
// Existing migrations before CI policy adoption retain their deployed checksums.
// The ratchet applies to every migration created from this timestamp onward.
const policyAdoptionMigration = '20260916000000';
const reviewedMarker = 'yyekah-reviewed-contract-migration:';
const risky =
  /\b(DROP\s+(TABLE|COLUMN|TYPE|INDEX)|RENAME\s+(TO|COLUMN)|TRUNCATE|DELETE\s+FROM|ALTER\s+COLUMN|SET\s+NOT\s+NULL)\b/i;

function migrationDiff(revision) {
  return execFileSync(
    'git',
    [
      'diff',
      '--unified=0',
      '--diff-filter=ACMR',
      revision,
      '--',
      'prisma/migrations/**/*.sql',
    ],
    { encoding: 'utf8' },
  );
}

let diff;
try {
  diff = migrationDiff(base);
} catch {
  diff = migrationDiff('HEAD^');
}

let file = '';
let reviewed = false;
let policyApplies = false;
const violations = [];
for (const line of diff.split(/\r?\n/)) {
  if (line.startsWith('+++ b/')) {
    file = line.slice(6).replace(/^backend\//, '');
    reviewed = false;
    const migrationId = file.match(/prisma\/migrations\/(\d+)_/)?.[1] || '';
    policyApplies = migrationId >= policyAdoptionMigration;
    continue;
  }
  if (
    !file ||
    !policyApplies ||
    !line.startsWith('+') ||
    line.startsWith('+++')
  )
    continue;
  const sql = line.slice(1);
  if (sql.toLowerCase().includes(reviewedMarker)) reviewed = true;
  if (risky.test(sql)) violations.push({ file, sql: sql.trim(), reviewed });
}

const unreviewed = violations.filter((violation) => !violation.reviewed);
if (unreviewed.length > 0) {
  for (const violation of unreviewed) {
    console.error(`${violation.file}: risky migration SQL: ${violation.sql}`);
  }
  console.error(
    `Use an expand-contract migration. If this is a scheduled contract release, add "-- ${reviewedMarker} <change-ticket>" before the risky statement and document backup/rollback evidence in the PR.`,
  );
  process.exit(1);
}

if (violations.length > 0) {
  console.warn(
    `${violations.length} explicitly reviewed contract migration statement(s) detected.`,
  );
} else {
  console.log('Migration policy check passed: no new destructive SQL detected.');
}
