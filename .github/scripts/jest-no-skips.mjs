// Runs a Jest script of api/package.json and also fails when a test did not run:
// skipped, todo, or left out by another one's `only`. Jest itself passes those,
// and one spec skips itself where there is no git checkout.
// From api/: node ../.github/scripts/jest-no-skips.mjs test
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';

// Anything after the script's name goes to Jest, such as the one spec to run
const [script, ...jestArguments] = process.argv.slice(2);
if (!script) throw new Error('Name the npm script to run: test or test:e2e');

const folder = mkdtempSync(join(tmpdir(), 'jest-report-'));
const file = join(folder, 'report.json');
const jest = spawnSync(
  'npm',
  [
    ...['run', script, '--', '--ci', '--json', `--outputFile=${file}`],
    ...jestArguments,
  ],
  { stdio: 'inherit' },
);

// Throws, and so fails, when Jest stopped before it wrote a report
const report = JSON.parse(readFileSync(file, 'utf8'));
rmSync(folder, { recursive: true });

const notRun = report.testResults.flatMap(({ name, assertionResults }) =>
  assertionResults
    .filter(({ status }) => status !== 'passed' && status !== 'failed')
    .map((test) => `${relative('.', name)}: ${test.fullName} (${test.status})`),
);
if (report.numTotalTests === 0) notRun.push('no test at all was found');
if (notRun.length > 0) {
  console.error(`\nTests that did not run:\n  ${notRun.join('\n  ')}`);
}
process.exitCode = jest.status === 0 && notRun.length === 0 ? 0 : 1;
