import { EXPENDITURE_ALGORITHM_VERSION } from '../expenditure/expenditure-filter';
import { terminalMessage } from './terminal-message';
import { writeHistoryReport } from './write-history-report';

// Writes the report of task M1f. It prints the paths and the algorithm version, and
// no value from the history, also when it fails. From api/:
//   npx ts-node src/history-report/run-history-report.ts <export.xlsx> [output folder]

async function main(): Promise<void> {
  const [exportPath, outputFolder] = process.argv.slice(2);
  if (!exportPath) {
    throw new Error(
      'Usage: run-history-report.ts <export.xlsx> [output folder]',
    );
  }
  const paths = await writeHistoryReport(exportPath, outputFolder);
  console.log([...paths, EXPENDITURE_ALGORITHM_VERSION].join('\n'));
}

main().catch((error: unknown) => {
  console.error(terminalMessage(error));
  process.exitCode = 1;
});
