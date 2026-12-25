import {
  readSheet,
  SheetNotFoundError,
  type CellValue,
  type Row,
  type SheetData,
} from 'read-excel-file/node';

// What the readers of the export's sheets share

/** The file isn't laid out like the export. The message can be shown to the user. */
export class ExportLayoutError extends Error {
  override readonly name = 'ExportLayoutError';
}

/** How much of a text from the file a message repeats. */
const MAX_SHOWN_CHARACTERS = 40;

/** How many of the file's sheets a message names. */
const MAX_SHOWN_SHEETS = 10;

/** The message for a file that is not an `.xlsx` workbook, or a broken one. */
export const NOT_A_WORKBOOK = 'The file is not a readable .xlsx workbook.';

/** The message for a broken sheet in a workbook that reads otherwise. */
export const unreadableSheet = (sheet: string) =>
  `The file's "${sheet}" sheet is not readable.`;

/**
 * The rows of a sheet, headers first. Blank rows at the end are left out.
 *
 * @param unreadable the message for a file the library can't read
 * @throws {SheetNotFoundError} when the workbook has no such sheet
 */
export async function readSheetData(
  input: string | Buffer,
  sheet: string,
  unreadable: string,
): Promise<SheetData> {
  try {
    return await readSheet(input, sheet);
  } catch (error) {
    if (
      error instanceof SheetNotFoundError ||
      (typeof input === 'string' && isSystemError(error))
    ) {
      throw error;
    }
    // The library throws a plain Error for broken XML, so its own error classes
    // don't cover every unreadable file.
    throw new ExportLayoutError(unreadable, { cause: error });
  }
}

/** Node's own error for a file that isn't there or can't be read. */
function isSystemError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'syscall' in error;
}

/** The names of the workbook's sheets, or `null` when the library gives none. */
export function sheetsFound(error: SheetNotFoundError): string[] | null {
  // The library sets `sheets` but leaves it out of its types, so an update could
  // drop it unnoticed.
  const { sheets } = error as SheetNotFoundError & { sheets?: unknown };
  return Array.isArray(sheets) ? sheets.map(String) : null;
}

/** Names the missing sheet, and the ones the file has. */
export function missingSheetError(
  sheet: string,
  error: SheetNotFoundError,
): ExportLayoutError {
  const sheets = sheetsFound(error);
  return new ExportLayoutError(
    `The file has no "${sheet}" sheet${
      sheets
        ? `. Sheets found: ${shownSheets(sheets)}`
        : ', and its other sheets could not be listed'
    }.`,
    { cause: error },
  );
}

/** The position in a row of each needed column, by header. */
export function findColumns(
  sheet: string,
  needed: readonly string[],
  headerRow: Row,
): Record<string, number> {
  const missing = needed.filter((header) => !headerRow.includes(header));
  if (missing.length > 0) {
    throw new ExportLayoutError(
      `Missing from the "${sheet}" sheet: ${columnNames(missing)}.`,
    );
  }

  const repeated = needed.filter(
    (header) => headerRow.indexOf(header) !== headerRow.lastIndexOf(header),
  );
  if (repeated.length > 0) {
    throw new ExportLayoutError(
      `More than once in the "${sheet}" sheet: ${columnNames(repeated)}.`,
    );
  }

  return Object.fromEntries(
    needed.map((header) => [header, headerRow.indexOf(header)]),
  );
}

export interface Cell {
  readonly value: CellValue | null;
  /** Where the cell is, as a message says it. */
  readonly place: string;
}

/**
 * An Excel error such as `#DIV/0!` comes from the library as an empty cell, so it
 * reads as missing. (draft — Ivan to confirm)
 */
export function readNumber(cell: Cell): number | null {
  const { value } = cell;
  if (value === null || typeof value === 'number') {
    return value;
  }
  throw cellError(cell, `expected a number, found ${found(value)}`);
}

/** A wrong cell value for a message, with long text cut. */
export function found(value: CellValue): string {
  if (value instanceof Date) {
    return 'a date';
  }
  return JSON.stringify(typeof value === 'string' ? cut(value) : value);
}

/** The first sheets of the file for a message, with long names cut. */
function shownSheets(sheets: readonly string[]): string {
  const names = quoted(sheets.slice(0, MAX_SHOWN_SHEETS).map(cut));
  const more = sheets.length - MAX_SHOWN_SHEETS;
  return more > 0 ? `${names} and ${more} more` : names;
}

function cut(text: string): string {
  const characters = [...text];
  return characters.length > MAX_SHOWN_CHARACTERS
    ? `${characters.slice(0, MAX_SHOWN_CHARACTERS).join('')}…`
    : text;
}

export function cellError({ place }: Cell, problem: string): ExportLayoutError {
  return new ExportLayoutError(`${place}: ${problem}.`);
}

function columnNames(headers: readonly string[]): string {
  return `${headers.length === 1 ? 'column' : 'columns'} ${quoted(headers)}`;
}

export function quoted(names: readonly string[]): string {
  return names.map((name) => `"${name}"`).join(', ');
}
