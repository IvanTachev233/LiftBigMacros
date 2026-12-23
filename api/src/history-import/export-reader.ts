import {
  readSheet,
  SheetNotFoundError,
  type CellValue,
  type Row,
  type SheetData,
} from 'read-excel-file/node';
import type { CalendarDate } from '../expenditure/day';

/** One day of the export. `null` means the file has no value for it. */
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
  /**
   * The other app's mark for a day that was only partly logged. `null` means the
   * file says nothing for the day, as the quick export always does. (draft —
   * Ivan to confirm)
   */
  readonly partlyLogged: boolean | null;
}

/** The file isn't laid out like the export. The message can be shown to the user. */
export class ExportLayoutError extends Error {
  override readonly name = 'ExportLayoutError';
}

/** How much of a text from the file a message repeats. */
const MAX_SHOWN_CHARACTERS = 40;

/** How many of the file's sheets a message names. */
const MAX_SHOWN_SHEETS = 10;

const DATE_HEADER = 'Date';

type DayValues = Omit<ExportDay, 'date'>;

const NO_VALUES: DayValues = {
  scaleWeightKg: null,
  intakeKcal: null,
  proteinG: null,
  fatG: null,
  carbsG: null,
  otherAppExpenditureKcal: null,
  otherAppTrendWeightKg: null,
  partlyLogged: null,
};

/** How one sheet is laid out. */
interface SheetLayout {
  readonly name: string;
  /** The header of the column each value is read from, next to `Date`. */
  readonly headers: Readonly<Partial<Record<keyof DayValues, string>>>;
  /** The date in a text cell, or `null` when it isn't one. */
  readonly parseDate: (text: string) => CalendarDate | null;
  /** How a message names a row. */
  readonly rowName: (rowNumber: number) => string;
}

/** The app's quick export: one sheet with a column for every value. */
const QUICK_EXPORT: SheetLayout = {
  name: 'Quick Export',
  headers: {
    scaleWeightKg: 'Weight (kg)',
    intakeKcal: 'Calories (kcal)',
    proteinG: 'Protein (g)',
    fatG: 'Fat (g)',
    carbsG: 'Carbs (g)',
    otherAppExpenditureKcal: 'Expenditure',
    otherAppTrendWeightKg: 'Trend Weight (kg)',
  },
  parseDate: parseIsoDate,
  rowName: (rowNumber) => `Row ${rowNumber}`,
};

/** The app's full export: a sheet per series, among others that aren't read. */
const FULL_EXPORT: readonly SheetLayout[] = [
  fullExportSheet('Calories & Macros', {
    intakeKcal: 'Calories (kcal)',
    fatG: 'Fat (g)',
    carbsG: 'Carbs (g)',
    proteinG: 'Protein (g)',
  }),
  fullExportSheet('Scale Weight', { scaleWeightKg: 'Weight (kg)' }),
  fullExportSheet('Weight Trend', {
    otherAppTrendWeightKg: 'Trend Weight (kg)',
  }),
  fullExportSheet('Expenditure', { otherAppExpenditureKcal: 'Expenditure' }),
  fullExportSheet('Partial Logging', { partlyLogged: 'Partial Logging' }),
];

/**
 * A text date must be exactly `DD/MM/YYYY`, and a message about a cell starts
 * with its sheet. (draft — Ivan to confirm)
 */
function fullExportSheet(
  name: string,
  headers: SheetLayout['headers'],
): SheetLayout {
  return {
    name,
    headers,
    parseDate: parseDayFirstDate,
    rowName: (rowNumber) => `Sheet "${name}", row ${rowNumber}`,
  };
}

/**
 * Reads the days of the current app's export, quick or full. The days of a quick
 * export are in the file's own order, so a caller handing them to the engine
 * sorts them by date first. The days of a full export are in date order. (draft —
 * Ivan to confirm)
 *
 * A date that is twice on one sheet fails the whole read, so two weigh-ins on one
 * day of a full export would stop an import. (draft — Ivan to confirm)
 *
 * The sheets decide which of the two a file is: quick when it has "Quick Export",
 * even with the full export's sheets next to it, and full when it has any of
 * those. (draft — Ivan to confirm)
 *
 * @param input the path of the `.xlsx` file, or its bytes
 * @throws {ExportLayoutError} when the file isn't laid out like either export
 */
export async function readExport(input: string | Buffer): Promise<ExportDay[]> {
  let data: SheetData;
  try {
    data = await readSheetData(
      input,
      QUICK_EXPORT.name,
      'The file is not a readable .xlsx workbook.',
    );
  } catch (error) {
    if (!(error instanceof SheetNotFoundError)) {
      throw error;
    }
    const sheets = sheetsFound(error);
    if (sheets && FULL_EXPORT.some(({ name }) => sheets.includes(name))) {
      return readFullExport(input, sheets);
    }
    throw new ExportLayoutError(
      `The file has no "${QUICK_EXPORT.name}" sheet${
        sheets
          ? `. Sheets found: ${shownSheets(sheets)}`
          : ', and its other sheets could not be listed'
      }.`,
      { cause: error },
    );
  }
  return [...readRows(QUICK_EXPORT, data)].map(([date, values]) => ({
    date,
    ...NO_VALUES,
    ...values,
  }));
}

/** The names of the workbook's sheets, or `null` when the library gives none. */
function sheetsFound(error: SheetNotFoundError): string[] | null {
  // The library sets `sheets` but leaves it out of its types, so an update could
  // drop it unnoticed.
  const { sheets } = error as SheetNotFoundError & { sheets?: unknown };
  return Array.isArray(sheets) ? sheets.map(String) : null;
}

/** One day for each date on any of the sheets, in date order. */
async function readFullExport(
  input: string | Buffer,
  sheets: readonly string[],
): Promise<ExportDay[]> {
  const needed = FULL_EXPORT.map(({ name }) => name);
  const missing = needed.filter((name) => !sheets.includes(name));
  if (missing.length > 0) {
    const present = needed.filter((name) => sheets.includes(name));
    throw new ExportLayoutError(
      `The file has no ${quoted(missing)} ${missing.length === 1 ? 'sheet' : 'sheets'}. Full export sheets found: ${quoted(present)}.`,
    );
  }

  const days = new Map<CalendarDate, ExportDay>();
  // Sheet by sheet, so that damage in a sheet that isn't needed does no harm.
  for (const layout of FULL_EXPORT) {
    // The parts that all sheets share were read to get here, so what fails now is
    // the sheet's own.
    const data = await readSheetData(
      input,
      layout.name,
      `The file's "${layout.name}" sheet is not readable.`,
    );
    for (const [date, values] of readRows(layout, data)) {
      const day = days.get(date) ?? { date, ...NO_VALUES };
      days.set(date, { ...day, ...values });
    }
  }
  return [...days.values()].sort((a, b) => (a.date < b.date ? -1 : 1));
}

/**
 * The rows of a sheet, headers first. Blank rows at the end are left out.
 *
 * @param unreadable the message for a file the library can't read
 * @throws {SheetNotFoundError} when the workbook has no such sheet
 */
async function readSheetData(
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

/** The values of each row by its date, in the sheet's order. */
function readRows(
  layout: SheetLayout,
  [headerRow = [], ...rows]: SheetData,
): Map<CalendarDate, Partial<DayValues>> {
  const columns = findColumns(layout, headerRow);
  const headers = Object.entries(layout.headers);
  const rowByDate = new Map<CalendarDate, number>();
  const valuesByDate = new Map<CalendarDate, Partial<DayValues>>();

  rows.forEach((row, index) => {
    // As the spreadsheet counts: from 1, and the headers are row 1.
    const rowNumber = index + 2;
    const cell = (header: string): Cell => ({
      value: row[columns[header]],
      place: `${layout.rowName(rowNumber)}, column "${header}"`,
    });

    const dateCell = cell(DATE_HEADER);
    const date = readDate(dateCell, layout.parseDate);
    const earlierRow = rowByDate.get(date);
    if (earlierRow !== undefined) {
      throw cellError(dateCell, `${date} is already on row ${earlierRow}`);
    }
    rowByDate.set(date, rowNumber);

    const values = headers.map(([field, header]) => [
      field,
      field === 'partlyLogged'
        ? readYesNo(cell(header))
        : readNumber(cell(header)),
    ]);
    valuesByDate.set(date, Object.fromEntries(values) as Partial<DayValues>);
  });
  return valuesByDate;
}

/** The position in a row of each needed column, by header. */
function findColumns(
  { name, headers }: SheetLayout,
  headerRow: Row,
): Record<string, number> {
  const needed = [DATE_HEADER, ...Object.values(headers)];

  const missing = needed.filter((header) => !headerRow.includes(header));
  if (missing.length > 0) {
    throw new ExportLayoutError(
      `Missing from the "${name}" sheet: ${columnNames(missing)}.`,
    );
  }

  const repeated = needed.filter(
    (header) => headerRow.indexOf(header) !== headerRow.lastIndexOf(header),
  );
  if (repeated.length > 0) {
    throw new ExportLayoutError(
      `More than once in the "${name}" sheet: ${columnNames(repeated)}.`,
    );
  }

  return Object.fromEntries(
    needed.map((header) => [header, headerRow.indexOf(header)]),
  );
}

interface Cell {
  readonly value: CellValue | null;
  /** Where the cell is, as a message says it. */
  readonly place: string;
}

/**
 * An Excel error such as `#DIV/0!` comes from the library as an empty cell, so it
 * reads as missing. (draft — Ivan to confirm)
 */
function readNumber(cell: Cell): number | null {
  const { value } = cell;
  if (value === null || typeof value === 'number') {
    return value;
  }
  throw cellError(cell, `expected a number, found ${found(value)}`);
}

/**
 * Takes `Yes` or `No` in exactly that case. An empty cell says nothing for the
 * day. (draft — Ivan to confirm)
 */
function readYesNo(cell: Cell): boolean | null {
  const { value } = cell;
  if (value === null) {
    return null;
  }
  if (value === 'Yes' || value === 'No') {
    return value === 'Yes';
  }
  throw cellError(cell, `expected "Yes" or "No", found ${found(value)}`);
}

/** Takes a date cell, or the same date as text in the sheet's own form. */
function readDate(
  cell: Cell,
  parseDate: SheetLayout['parseDate'],
): CalendarDate {
  const { value } = cell;
  if (value === null) {
    throw cellError(cell, 'the date is missing');
  }
  if (value instanceof Date) {
    // The library gives a date cell as midnight UTC, whatever the time zone here.
    const date = utcDate(value);
    if (date !== null && isCalendarDate(date)) {
      return date;
    }
    throw cellError(cell, 'expected a date, found an impossible date');
  }
  const date = typeof value === 'string' ? parseDate(value) : null;
  if (date === null) {
    throw cellError(cell, `expected a date, found ${found(value)}`);
  }
  return date;
}

/** Reads `YYYY-MM-DD`. */
function parseIsoDate(text: string): CalendarDate | null {
  return isCalendarDate(text) ? text : null;
}

/** Reads `DD/MM/YYYY`. */
function parseDayFirstDate(text: string): CalendarDate | null {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text);
  if (!match) {
    return null;
  }
  const [, day, month, year] = match;
  return parseIsoDate(`${year}-${month}-${day}`);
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
function found(value: CellValue): string {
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

function cellError({ place }: Cell, problem: string): ExportLayoutError {
  return new ExportLayoutError(`${place}: ${problem}.`);
}

function columnNames(headers: readonly string[]): string {
  return `${headers.length === 1 ? 'column' : 'columns'} ${quoted(headers)}`;
}

function quoted(names: readonly string[]): string {
  return names.map((name) => `"${name}"`).join(', ');
}
