import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { readExport } from '../history-import/export-reader';
import { buildHistoryReport } from './history-report';

/**
 * Reads an export and writes the report and its daily series next to it, or to
 * another folder. Returns the paths written. It never replaces a report, which
 * may have notes written into it by hand, and never writes one where git would
 * track it, because it holds personal data.
 */
export async function writeHistoryReport(
  exportPath: string,
  outputFolder = dirname(exportPath),
): Promise<string[]> {
  const reportPath = join(outputFolder, 'history-report.md');
  const seriesPath = join(outputFolder, 'history-report.csv');
  const paths = [reportPath, seriesPath];
  const existing = paths.filter((path) => existsSync(path));
  if (existing.length > 0) {
    throw new Error(
      `Already there, so nothing was written: ${existing.join(', ')}`,
    );
  }
  paths.forEach(requireUntracked);

  const { markdown, csv } = buildHistoryReport(await readExport(exportPath));
  await writeFile(reportPath, markdown);
  await writeFile(seriesPath, csv);
  return paths;
}

/** Passes outside any git checkout, and on a machine without git. */
function requireUntracked(path: string): void {
  const { error, status, stderr } = spawnSync(
    'git',
    ['-C', dirname(path), 'check-ignore', '--quiet', '--', basename(path)],
    // The message is read below, so it has to be in English.
    { encoding: 'utf8', env: { ...process.env, LC_ALL: 'C' } },
  );
  const noGit = error && 'code' in error && error.code === 'ENOENT';
  if (noGit || status === 0 || stderr.includes('not a git repository')) {
    return;
  }
  throw new Error(
    status === 1
      ? `Git does not ignore ${path}, and the report holds personal data. Choose a folder that git ignores, or one outside the repository.`
      : `Git could not say whether it ignores ${path}: ${stderr.trim() || error?.message}`,
  );
}
