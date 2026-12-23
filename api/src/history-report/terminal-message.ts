import { ExportLayoutError } from '../history-import/export-reader';

/** Where the reader found a wrong cell: all of its message up to the problem. */
const CELL_PLACE = /^((?:Sheet "[^"]*", row|Row) \d+, column "[^"]*"): /;

/**
 * What the command says about an error, without any value from the history. The
 * reader's message can repeat a cell's text, so only the cell's place is kept.
 * The engine's `RangeError` can repeat a figure, so none of it is.
 */
export function terminalMessage(error: unknown): string {
  if (error instanceof RangeError) {
    return 'The export has a value that the engine does not take.';
  }
  if (error instanceof ExportLayoutError) {
    const [, place] = CELL_PLACE.exec(error.message) ?? [];
    return place ? `${place}: the cell can't be read.` : error.message;
  }
  return error instanceof Error ? error.message : String(error);
}
