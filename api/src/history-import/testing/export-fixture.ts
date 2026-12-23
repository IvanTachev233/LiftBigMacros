import { strToU8, zipSync } from 'fflate';

/** The first 13 columns of `Quick Export`, then a few of its micronutrients. */
export const QUICK_EXPORT_COLUMNS: readonly string[] = [
  'Date',
  'Expenditure',
  'Trend Weight (kg)',
  'Weight (kg)',
  'Calories (kcal)',
  'Protein (g)',
  'Fat (g)',
  'Carbs (g)',
  'Target Calories (kcal)',
  'Target Protein (g)',
  'Target Fat (g)',
  'Target Carbs (g)',
  'Steps',
  'Alcohol (g)',
  'Fiber (g)',
  'Sodium (mg)',
];

/** A date as the export stores it: a day count with a date style. */
export interface DateCell {
  readonly serial: number;
}

/** A plain number, a text, a date, or `null` for a cell with no value. */
export type FixtureCell = number | string | DateCell | null;

/** Cells by column header. A column that isn't named gets an empty cell. */
export type FixtureRow = Readonly<Record<string, FixtureCell>>;

export interface ExportFixture {
  readonly rows: readonly FixtureRow[];
  /** The headers of `Quick Export`, in order. */
  readonly columns?: readonly string[];
  /** `false` leaves the `Quick Export` sheet out. */
  readonly quickExport?: boolean;
  /** Cuts this XML part off halfway. The zip around it stays whole. */
  readonly truncated?: XmlPart;
}

export type XmlPart = 'xl/workbook.xml' | 'xl/worksheets/sheet1.xml';

interface FixtureSheet {
  readonly name: string;
  readonly columns: readonly string[];
  readonly rows: readonly FixtureRow[];
}

const FOOD_LOG: FixtureSheet = {
  name: 'Food Log',
  columns: ['Date', 'Time', 'Food Name', 'Serving Size', 'Calories (kcal)'],
  rows: [
    {
      Date: '2026-01-01',
      Time: '08:00',
      'Food Name': 'Made-up porridge',
      'Serving Size': '1 bowl',
      'Calories (kcal)': 300,
    },
  ],
};

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const MAIN_NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const REL_NS =
  'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PACKAGE_REL_NS =
  'http://schemas.openxmlformats.org/package/2006/relationships';
const CONTENT_TYPE =
  'application/vnd.openxmlformats-officedocument.spreadsheetml';

/** Positions in the `cellXfs` list of `STYLES`. */
const HEADER_STYLE = 2;
const DATE_STYLE = 3;

const STYLES = `${XML}
<styleSheet xmlns="${MAIN_NS}">
  <fonts count="2">
    <font><sz val="11"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><name val="Calibri"/></font>
  </fonts>
  <fills count="1"><fill><patternFill patternType="none"/></fill></fills>
  <borders count="1"><border/></borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="4">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>
    <xf numFmtId="14" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
  </cellXfs>
</styleSheet>`;

/** A small made-up workbook in the layout of the export, as `.xlsx` bytes. */
export function buildExport({
  rows,
  columns = QUICK_EXPORT_COLUMNS,
  quickExport = true,
  truncated,
}: ExportFixture): Buffer {
  const sheets = quickExport
    ? [{ name: 'Quick Export', columns, rows }, FOOD_LOG]
    : [FOOD_LOG];
  const strings: string[] = [];
  const sheetFiles: Record<string, Uint8Array> = {};
  sheets.forEach((sheet, i) => {
    sheetFiles[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(
      sheetXml(sheet, strings),
    );
  });

  const parts: Record<string, Uint8Array> = {
    '[Content_Types].xml': strToU8(contentTypesXml(sheets)),
    '_rels/.rels': strToU8(`${XML}
<Relationships xmlns="${PACKAGE_REL_NS}">
  <Relationship Id="rId1" Type="${REL_NS}/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`),
    'xl/workbook.xml': strToU8(workbookXml(sheets)),
    'xl/_rels/workbook.xml.rels': strToU8(workbookRelsXml(sheets)),
    'xl/styles.xml': strToU8(STYLES),
    'xl/sharedStrings.xml': strToU8(sharedStringsXml(strings)),
    ...sheetFiles,
  };
  if (truncated) {
    parts[truncated] = parts[truncated].slice(0, parts[truncated].length / 2);
  }
  return Buffer.from(zipSync(parts));
}

function contentTypesXml(sheets: readonly FixtureSheet[]): string {
  return `${XML}
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="${CONTENT_TYPE}.sheet.main+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="${CONTENT_TYPE}.styles+xml"/>
  <Override PartName="/xl/sharedStrings.xml" ContentType="${CONTENT_TYPE}.sharedStrings+xml"/>
  ${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${CONTENT_TYPE}.worksheet+xml"/>`).join('')}
</Types>`;
}

function workbookXml(sheets: readonly FixtureSheet[]): string {
  return `${XML}
<workbook xmlns="${MAIN_NS}" xmlns:r="${REL_NS}">
  <sheets>${sheets.map(({ name }, i) => `<sheet name="${name}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets>
</workbook>`;
}

function workbookRelsXml(sheets: readonly FixtureSheet[]): string {
  const next = sheets.length + 1;
  return `${XML}
<Relationships xmlns="${PACKAGE_REL_NS}">
  ${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${REL_NS}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}
  <Relationship Id="rId${next}" Type="${REL_NS}/styles" Target="styles.xml"/>
  <Relationship Id="rId${next + 1}" Type="${REL_NS}/sharedStrings" Target="sharedStrings.xml"/>
</Relationships>`;
}

function sharedStringsXml(strings: readonly string[]): string {
  return `${XML}
<sst xmlns="${MAIN_NS}">${strings.map((text) => `<si><t>${escapeXml(text)}</t></si>`).join('')}</sst>`;
}

function sheetXml({ columns, rows }: FixtureSheet, strings: string[]): string {
  const header = columns.map(
    (name, i) =>
      `<c r="${columnLetters(i)}1" t="s" s="${HEADER_STYLE}"><v>${addString(strings, name)}</v></c>`,
  );
  const body = rows.map((row, r) => {
    const number = r + 2;
    const cells = columns.map((name, i) =>
      cellXml(`${columnLetters(i)}${number}`, row[name] ?? null, strings),
    );
    return `<row r="${number}">${cells.join('')}</row>`;
  });
  return `${XML}
<worksheet xmlns="${MAIN_NS}"><sheetData>
<row r="1">${header.join('')}</row>
${body.join('\n')}
</sheetData></worksheet>`;
}

function cellXml(ref: string, cell: FixtureCell, strings: string[]): string {
  if (cell === null) {
    return `<c r="${ref}" t="n"/>`;
  }
  if (typeof cell === 'number') {
    return `<c r="${ref}" t="n"><v>${cell}</v></c>`;
  }
  if (typeof cell === 'string') {
    return `<c r="${ref}" t="s"><v>${addString(strings, cell)}</v></c>`;
  }
  return `<c r="${ref}" t="n" s="${DATE_STYLE}"><v>${cell.serial.toFixed(1)}</v></c>`;
}

/** Adds a text to the shared strings and returns its position. */
function addString(strings: string[], text: string): number {
  return strings.push(text) - 1;
}

/** `A` for 0, `Z` for 25, `AA` for 26. */
function columnLetters(index: number): string {
  const last = String.fromCharCode(65 + (index % 26));
  return index < 26 ? last : columnLetters(Math.floor(index / 26) - 1) + last;
}

function escapeXml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}
