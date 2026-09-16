const { execFileSync } = require('node:child_process');
const path = require('node:path');
const { ESLint } = require('eslint');

const root = process.cwd();
const requestedBase = process.env.LINT_BASE_SHA || 'HEAD';
const policyAdoptionCommit = 'e7067ecb234fe2cc989ceb2ffbb3f9a80a883952';
const repositoryPrefix = `${path.basename(root)}/`;

let effectiveBase = requestedBase;
try {
  execFileSync(
    'git',
    ['merge-base', '--is-ancestor', policyAdoptionCommit, requestedBase],
    { cwd: root, stdio: 'ignore' },
  );
} catch {
  try {
    execFileSync(
      'git',
      ['merge-base', '--is-ancestor', policyAdoptionCommit, 'HEAD'],
      { cwd: root, stdio: 'ignore' },
    );
    effectiveBase = policyAdoptionCommit;
  } catch {
    // The adoption commit is unavailable in shallow/local history.
  }
}

function diffFrom(base) {
  return execFileSync(
    'git',
    [
      'diff',
      '--unified=0',
      '--diff-filter=ACMR',
      base,
      '--',
      'src/**/*.ts',
      'test/**/*.ts',
    ],
    { cwd: root, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 },
  );
}

let diff;
try {
  diff = diffFrom(effectiveBase);
} catch {
  diff = diffFrom('HEAD^');
}

const changed = new Map();
let file;
for (const line of diff.split(/\r?\n/)) {
  if (line.startsWith('+++ b/')) {
    file = line.slice(6);
    if (file.startsWith(repositoryPrefix)) {
      file = file.slice(repositoryPrefix.length);
    }
    if (!changed.has(file)) changed.set(file, []);
    continue;
  }
  if (!file || !line.startsWith('@@')) continue;
  const match = line.match(/\+(\d+)(?:,(\d+))?/);
  if (!match) continue;
  const start = Number(match[1]);
  const count = Number(match[2] || 1);
  if (count > 0) changed.get(file).push([start, start + count - 1]);
}

if (changed.size === 0) {
  console.log('No changed backend TypeScript lines to lint.');
  process.exit(0);
}

async function main() {
  const eslint = new ESLint();
  const results = await eslint.lintFiles([...changed.keys()]);
  const filtered = results
    .map((result) => {
      const relative = path.relative(root, result.filePath).replaceAll('\\', '/');
      const ranges = changed.get(relative) || [];
      const messages = result.messages.filter(
        (message) =>
          !message.line ||
          ranges.some(
            ([start, end]) => message.line >= start && message.line <= end,
          ),
      );
      return {
        ...result,
        messages,
        errorCount: messages.filter((message) => message.severity === 2).length,
        warningCount: messages.filter((message) => message.severity === 1).length,
      };
    })
    .filter((result) => result.messages.length > 0);

  if (filtered.length > 0) {
    const formatter = await eslint.loadFormatter('stylish');
    console.error(await formatter.format(filtered));
  }

  const errorCount = filtered.reduce((sum, result) => sum + result.errorCount, 0);
  if (errorCount > 0) {
    console.error(`${errorCount} lint error(s) were introduced on changed lines.`);
    process.exit(1);
  }

  console.log(`Changed-line lint passed for ${changed.size} backend file(s).`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
