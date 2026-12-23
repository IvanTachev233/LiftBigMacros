import {
  readSheet,
  SheetNotFoundError,
  type CellValue,
  type Row,
  type SheetData,
} from 'read-excel-file/node';
import type { CalendarDate } from '../expenditure/day';

/** One day of the export. `null` means the cell was empty. */
export interface ExportDay {
  readonly date: CalendarDate;
  readonly scaleWeightKg: number | null;
  readonly intakeKcal: number | null;
  readonly proteinG: number | null;
  readonly fatG: number | null;
  readonly carbsG: number | null;
  /** The other app's own estimate, only to compare with ours. Never stored. */
  readonly otherAppExpenditureKcal: number | null;
  /** The other app's own trend, only to compare with ours. Never stored. */
  readonly otherAppTrendWeightKg: number | null;
}

/** The file isn't laid out like the export. The message can be shown to the user. */
export class ExportLayoutError extends Error {
  override readonly name = 'ExportLayoutError';
}

const SHEET = 'Quick Export';

/** How much of a wrong cell's text a message repeats. */
const MAX_SHOWN_CHARACTERS = 40;

/** The header of the column each field is read from. */
const HEADERS = {
  date: 'Date',
  scaleWeightKg: 'Weight (kg)',
  intakeKcal: 'Calories (kcal)',
  proteinG: 'Protein (g)',
  fatG: 'Fat (g)',
  carbsG: 'Carbs (g)',
  otherAppExpenditureKcal: 'Expenditure',
  otherAppTrendWeightKg: 'Trend Weight (kg)',
} as const satisfies Record<keyof ExportDay, string>;

type Header = (typeof HEADERS)[keyof typeof HEADERS];

/**
 * Reads the days of the current app's export. The order is the file's own, so a
 * caller handing the days to the engine sorts them by date first.
 *
 * @param input the path of the `.xlsx` file, or its bytes
 * @throws {ExportLayoutError} when the file isn't laid out like the export
 */
export async function readExport(input: string | Buffer): Promise<ExportDay[]> {
  const [headerRow = [], ...rows] = await readQuickExport(input);
  const columns = findColumns(headerRow);
  const rowByDate = new Map<CalendarDate, number>();

  return rows.map((row, index) => {
    // As the spreadsheet counts: from 1, and the headers are row 1.
    const rowNumber = index + 2;
    const cell = (header: Header) => row[columns[header]];
    const number = (header: Header) =>
      readNumber(cell(header), header, rowNumber);

    const date = readDate(cell(HEADERS.date), rowNumber);
    const earlierRow = rowByDate.get(date);
    if (earlierRow !== undefined) {
      throw cellError(
        rowNumber,
        HEADERS.date,
        `${date} is already on row ${earlierRow}`,
      );
    }
    rowByDate.set(date, rowNumber);

    return {
      date,
      scaleWeightKg: number(HEADERS.scaleWeightKg),
      intakeKcal: number(HEADERS.intakeKcal),
      proteinG: number(HEADERS.proteinG),
      fatG: number(HEADERS.fatG),
      carbsG: number(HEADERS.carbsG),
      otherAppExpenditureKcal: number(HEADERS.otherAppExpenditureKcal),
      otherAppTrendWeightKg: number(HEADERS.otherAppTrendWeightKg),
    };
  });
}

/** The rows of the sheet, headers first. Blank rows at the end are left out. */
async function readQuickExport(input: string | Buffer): Promise<SheetData> {
  try {
    return await readSheet(input, SHEET);
  } catch (error) {
    if (error instanceof SheetNotFoundError) {
      // The library sets `sheets` but leaves it out of its types.
      const { sheets } = error as SheetNotFoundError & { sheets: string[] };
      throw new ExportLayoutError(
        `The file has no "${SHEET}" sheet. Sheets found: ${quoted(sheets)}.`,
        { cause: error },
      );
    }
    if (typeof input === 'string' && isSystemError(error)) {
      throw error;
    }
    // The library throws a plain Error for broken XML, so its own error classes
    // don't cover every unreadable file.
    throw new ExportLayoutError('The file is not a readable .xlsx workbook.', {
      cause: error,
    });
  }
}

/** Node's own error for a file that isn't there or can't be read. */
function isSystemError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'syscall' in error;
}

/** The position of each needed column in a row. */
function findColumns(headerRow: Row): Record<Header, number> {
  const needed = Object.values(HEADERS);

  const missing = needed.filter((header) => !headerRow.includes(header));
  if (missing.length > 0) {
    throw new ExportLayoutError(
      `Missing from the "${SHEET}" sheet: ${columnNames(missing)}.`,
    );
  }

  const repeated = needed.filter(
    (header) => headerRow.indexOf(header) !== headerRow.lastIndexOf(header),
  );
  if (repeated.length > 0) {
    throw new ExportLayoutError(
      `More than once in the "${SHEET}" sheet: ${columnNames(repeated)}.`,
    );
  }

  return Object.fromEntries(
    needed.map((header) => [header, headerRow.indexOf(header)]),
  ) as Record<Header, number>;
}

function readNumber(
  value: CellValue | null,
  header: Header,
  rowNumber: number,
): number | null {
  if (value === null || typeof value === 'number') {
    return value;
  }
  const found = value instanceof Date ? 'a date' : shown(value);
  throw cellError(rowNumber, header, `expected a number, found ${found}`);
}

/** Takes a date cell, or the same date as `YYYY-MM-DD` text. */
function readDate(value: CellValue | null, rowNumber: number): CalendarDate {
  if (value === null) {
    throw cellError(rowNumber, HEADERS.date, 'the date is missing');
  }
  // The library gives a date cell as midnight UTC, whatever the time zone here.
  const date = value instanceof Date ? utcDate(value) : value;
  if (typeof date === 'string' && isCalendarDate(date)) {
    return date;
  }
  const found = value instanceof Date ? 'an impossible date' : shown(value);
  throw cellError(rowNumber, HEADERS.date, `expected a date, found ${found}`);
}

function isCalendarDate(text: string): boolean {
  // The round trip also catches days that don't exist, such as 30 February.
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(text) &&
    utcDate(new Date(`${text}T00:00:00Z`)) === text
  );
}

/** The UTC date of a moment, or `null` when it is out of range. */
function utcDate(moment: Date): string | null {
  return Number.isNaN(moment.getTime())
    ? null
    : moment.toISOString().split('T')[0];
}

/** A wrong cell value for a message, with long text cut. */
function shown(value: string | number | boolean): string {
  const characters = [...String(value)];
  return JSON.stringify(
    characters.length > MAX_SHOWN_CHARACTERS
      ? `${characters.slice(0, MAX_SHOWN_CHARACTERS).join('')}…`
      : value,
  );
}

function cellError(
  rowNumber: number,
  header: Header,
  problem: string,
): ExportLayoutError {
  return new ExportLayoutError(
    `Row ${rowNumber}, column "${header}": ${problem}.`,
  );
}

function columnNames(headers: readonly Header[]): string {
  return `${headers.length === 1 ? 'column' : 'columns'} ${quoted(headers)}`;
}

function quoted(names: readonly string[]): string {
  return names.map((name) => `"${name}"`).join(', ');
}
