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

/** The columns of the sheets the reader uses in the app's full export. */
export const FULL_EXPORT_COLUMNS = {
  'Calories & Macros': [
    'Date',
    'Calories (kcal)',
    'Fat (g)',
    'Carbs (g)',
    'Protein (g)',
  ],
  'Scale Weight': ['Date', 'Weight (kg)', 'Fat Percent'],
  'Weight Trend': ['Date', 'Trend Weight (kg)'],
  Expenditure: ['Date', 'Expenditure'],
  'Partial Logging': ['Date', 'Partial Logging'],
} as const satisfies Record<string, readonly string[]>;

export type FullExportSheet = keyof typeof FULL_EXPORT_COLUMNS;

/** The columns of `Custom Foods`: those a food needs, then its nutrients. */
export const CUSTOM_FOODS_COLUMNS: readonly string[] = [
  'Food Name',
  'Serving Size',
  'Serving Qty',
  'Serving Weight (g)',
  'Calories (kcal)',
  'Fat (g)',
  'Carbs (g)',
  'Protein (g)',
  'Alcohol (g)',
  'B12, Cobalamin (mcg)',
  'B1, Thiamine (mg)',
  'B2, Riboflavin (mg)',
  'B3, Niacin (mg)',
  'B5, Pantothenic Acid (mg)',
  'B6, Pyridoxine (mg)',
  'Caffeine (mg)',
  'Calcium (mg)',
  'Cholesterol (mg)',
  'Choline (mg)',
  'Copper (mg)',
  'Cysteine (g)',
  'Monounsaturated Fat (g)',
  'Polyunsaturated Fat (g)',
  'Saturated Fat (g)',
  'Trans Fat (g)',
  'Fiber (g)',
  'Folate (mcg)',
  'Histidine (g)',
  'Iron (mg)',
  'Isoleucine (g)',
  'Leucine (g)',
  'Lysine (g)',
  'Magnesium (mg)',
  'Manganese (mg)',
  'Methionine (g)',
  'Omega-3 ALA (g)',
  'Omega-3 DHA (g)',
  'Omega-3 EPA (g)',
  'Omega-3 (g)',
  'Omega-6 (g)',
  'Phenylalanine (g)',
  'Phosphorus (mg)',
  'Potassium (mg)',
  'Selenium (mcg)',
  'Sodium (mg)',
  'Starch (g)',
  'Sugars (g)',
  'Sugars Added (g)',
  'Threonine (g)',
  'Tryptophan (g)',
  'Tyrosine (g)',
  'Valine (g)',
  'Vitamin A (mcg)',
  'Vitamin C (mg)',
  'Vitamin D (mcg)',
  'Vitamin E (mg)',
  'Vitamin K (mcg)',
  'Water (g)',
  'Zinc (mg)',
];

/** The columns of `Recipes` that are read, among a few others. */
export const RECIPES_COLUMNS: readonly string[] = [
  'Recipe Name',
  'Total Weight (g)',
  'Serving Qty',
  'Ingredients',
  'Notes',
];

/** A date as the export stores it: a day count with a date style. */
export interface DateCell {
  readonly serial: number;
}

/** A cell whose formula failed, with Excel's code for it such as `#DIV/0!`. */
export interface ErrorCell {
  readonly error: string;
}

/** A plain number, a text, a date, an error, or `null` for a cell with no value. */
export type FixtureCell = number | string | DateCell | ErrorCell | null;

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

export interface FullExportFixture {
  /** Rows by sheet. A sheet that isn't named has its headers and no rows. */
  readonly rows?: Readonly<
    Partial<Record<FullExportSheet, readonly FixtureRow[]>>
  >;
  /** Headers by sheet, in order, where they differ from the export's own. */
  readonly columns?: Readonly<
    Partial<Record<FullExportSheet, readonly string[]>>
  >;
  /** Leaves these sheets out. */
  readonly without?: readonly FullExportSheet[];
  /** Adds sheets with these names and nothing on them, at the end. */
  readonly otherSheets?: readonly string[];
  /** Adds a `Quick Export` sheet with these rows. */
  readonly quickExportRows?: readonly FixtureRow[];
  /** Cuts this XML part off halfway. The zip around it stays whole. */
  readonly truncated?: XmlPart;
}

export type XmlPart = 'xl/workbook.xml' | `xl/worksheets/sheet${number}.xml`;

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

/** A sheet of the full export that the reader has no use for. */
const STEPS: FixtureSheet = {
  name: 'Steps',
  columns: ['Date', 'Steps'],
  rows: [{ Date: 'not a date', Steps: 'not a number' }],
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

/** A small made-up workbook in the layout of the quick export, as `.xlsx` bytes. */
export function buildExport({
  rows,
  columns = QUICK_EXPORT_COLUMNS,
  quickExport = true,
  truncated,
}: ExportFixture): Buffer {
  const sheets = quickExport
    ? [{ name: 'Quick Export', columns, rows }, FOOD_LOG]
    : [FOOD_LOG];
  return buildWorkbook(sheets, truncated);
}

/** A small made-up workbook in the layout of the full export, as `.xlsx` bytes. */
export function buildFullExport({
  rows = {},
  columns = {},
  without = [],
  otherSheets = [],
  quickExportRows,
  truncated,
}: FullExportFixture): Buffer {
  const names = Object.keys(FULL_EXPORT_COLUMNS) as FullExportSheet[];
  const sheets: FixtureSheet[] = [
    STEPS,
    ...names
      .filter((name) => !without.includes(name))
      .map((name) => ({
        name,
        columns: columns[name] ?? FULL_EXPORT_COLUMNS[name],
        rows: rows[name] ?? [],
      })),
    ...otherSheets.map((name) => ({ name, columns: [], rows: [] })),
  ];
  if (quickExportRows) {
    sheets.push({
      name: 'Quick Export',
      columns: QUICK_EXPORT_COLUMNS,
      rows: quickExportRows,
    });
  }
  return buildWorkbook(sheets, truncated);
}

export interface CustomFoodsFixture {
  /** The headers of `Custom Foods`, in order. */
  readonly columns?: readonly string[];
  readonly recipes?: readonly FixtureRow[];
  /** The headers of `Recipes`, in order. */
  readonly recipeColumns?: readonly string[];
  /** `false` leaves the `Recipes` sheet out. */
  readonly recipesSheet?: boolean;
  /** Cuts this XML part off halfway. The zip around it stays whole. */
  readonly truncated?: XmlPart;
}

/**
 * A small made-up workbook with the full export's lists of own foods and of
 * recipes, as `.xlsx` bytes.
 */
export function buildCustomFoods(
  rows: readonly FixtureRow[],
  {
    columns = CUSTOM_FOODS_COLUMNS,
    recipes = [],
    recipeColumns = RECIPES_COLUMNS,
    recipesSheet = true,
    truncated,
  }: CustomFoodsFixture = {},
): Buffer {
  const sheets = [STEPS, { name: 'Custom Foods', columns, rows }];
  if (recipesSheet) {
    sheets.push({ name: 'Recipes', columns: recipeColumns, rows: recipes });
  }
  return buildWorkbook(sheets, truncated);
}

function buildWorkbook(
  sheets: readonly FixtureSheet[],
  truncated?: XmlPart,
): Buffer {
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
  <sheets>${sheets.map(({ name }, i) => `<sheet name="${escapeXml(name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets>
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
  if ('error' in cell) {
    return `<c r="${ref}" t="e"><v>${escapeXml(cell.error)}</v></c>`;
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
