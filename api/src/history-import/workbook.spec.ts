import { readCustomFoods } from './custom-foods-reader';
import { readExport } from './export-reader';
import { ExportLayoutError } from './export-sheet';
import {
  asStream,
  withDeclaredSize,
  withParts,
  withRows,
  withXml,
} from './testing/crafted-workbook';
import { buildCustomFoods, buildFullExport } from './testing/export-fixture';

const TOO_BIG = 'The file is too big once unpacked: the most is 10 MB.';
const TOO_MANY_PARTS = 'The file has too many parts: the most is 1,000.';
const SHEET_TOO_BIG =
  'A sheet in the file is too big: the most is 100,000 rows and 1,000,000 cells, with the empty ones between them.';
const NOT_READABLE = 'The file is not a readable .xlsx workbook.';

const MB = 1024 * 1024;
const FOODS_PART = 'xl/worksheets/sheet2.xml';
const BREAD = {
  'Food Name': 'Corn bread',
  'Serving Size': 'slice',
  'Serving Qty': 1,
  'Serving Weight (g)': 60,
  'Calories (kcal)': 150,
  'Fat (g)': 2,
  'Carbs (g)': 28,
  'Protein (g)': 5,
};

const cell = (address: string) => `<c r="${address}"><v>1</v></c>`;

// Files made to use up the API's memory, or to keep it busy
describe('A workbook made to do harm', () => {
  const file = buildCustomFoods([BREAD]);

  const refused = async (input: Buffer) => {
    const error: unknown = await readCustomFoods(input).then(
      () => null,
      (reason: unknown) => reason,
    );
    expect(error).toBeInstanceOf(ExportLayoutError);
    return (error as ExportLayoutError).message;
  };
  const names = async (input: Buffer) =>
    (await readCustomFoods(input)).map(({ name }) => name);

  describe('by its size', () => {
    it('is refused when a part unpacks to too much', async () => {
      const crafted = withParts(file, {
        'xl/theme/theme1.xml': new Uint8Array(30 * MB),
      });

      expect(crafted.length).toBeLessThan(MB);
      expect(await refused(crafted)).toBe(TOO_BIG);
    });

    it('is refused when its parts unpack to too much together', async () => {
      const parts = Array.from({ length: 30 }, (_, i) => [
        `xl/theme/theme${i}.xml`,
        new Uint8Array(MB),
      ]);

      expect(
        await refused(
          withParts(
            file,
            Object.fromEntries(parts) as Record<string, Uint8Array>,
          ),
        ),
      ).toBe(TOO_BIG);
    });

    it('is refused when a part unpacks to more than it says', async () => {
      const part = 'xl/theme/theme1.xml';
      const crafted = withParts(file, { [part]: new Uint8Array(30 * MB) });

      expect(await refused(withDeclaredSize(crafted, part, 10))).toBe(TOO_BIG);
    });

    it('gets no memory for a size that it only says it has', async () => {
      const crafted = withDeclaredSize(file, FOODS_PART, 400 * MB);

      expect(await names(crafted)).toEqual(['Corn bread']);
    });

    it('is refused with too many parts', async () => {
      const parts = Array.from({ length: 1001 }, (_, i) => [
        `xl/theme/theme${i}.xml`,
        new Uint8Array(1),
      ]);

      expect(
        await refused(
          withParts(
            file,
            Object.fromEntries(parts) as Record<string, Uint8Array>,
          ),
        ),
      ).toBe(TOO_MANY_PARTS);
    });

    it('is not charged for parts that are never unpacked', async () => {
      const crafted = withParts(file, {
        'xl/media/image1.png': new Uint8Array(30 * MB),
      });

      expect(await names(crafted)).toEqual(['Corn bread']);
    });
  });

  describe('by its cell addresses', () => {
    it.each([
      ['a far row', `<row r="3000000">${cell('A3000000')}</row>`],
      ['a far row without cells', '<row r="3000000"/>'],
      ['a far row that only its cell names', `<row>${cell('A3000000')}</row>`],
      ['a row that never comes', `<row r="Infinity">${cell('A1')}</row>`],
      ['a row written as a power', `<row r="3e6">${cell('A1')}</row>`],
      ['one row more than the most', '<row r="100001"/>'],
      [
        'one column more than the most cells have',
        `<row r="100000">${cell('K100000')}</row>`,
      ],
      ['a far column', `<row r="1">${cell('ZZZZZ1')}</row>`],
      [
        'one wide row over many short ones',
        `<row r="1">${cell('XFD1')}</row><row r="600">${cell('A600')}</row>`,
      ],
      [
        'more cells without an address than fit',
        `<row>${'<c><v>1</v></c>'.repeat(1100)}</row>${'<row/>'.repeat(1000)}`,
      ],
      [
        'more cells without an address, in rows that never end',
        `${`<row>${'<c><v>1</v></c>'.repeat(550)}`.repeat(2)}</row>${'<row/>'.repeat(1000)}`,
      ],
      ['more rows without a number than fit', '<row/>'.repeat(100_001)],
      [
        'an address in single quotes',
        `<row r='3000000'>${cell('A3000000')}</row>`,
      ],
      [
        'an address with a prefix',
        `<x:row x:r="3000000">${cell('A3000000')}</x:row>`,
      ],
      [
        'an address behind a quoted end of a tag',
        `<row spans=">" r="3000000">${cell('A3000000')}</row>`,
      ],
      [
        'an address written with character codes',
        '<row><c r="&#65;3000000"><v>1</v></c></row>',
      ],
    ])('is refused with %s', async (_, rows) => {
      expect(await refused(withRows(file, 2, rows))).toBe(SHEET_TOO_BIG);
    });

    it('is refused when the sheet is not one that is read', async () => {
      const crafted = withRows(file, 1, `<row r="3000000"/>`);

      expect(await refused(crafted)).toBe(SHEET_TOO_BIG);
    });

    it('is refused when a sheet has its rows more than once', async () => {
      const block = `</sheetData><sheetData><row r="90000">${cell('A90000')}</row>`;

      expect(await refused(withRows(file, 2, block.repeat(20)))).toBe(
        NOT_READABLE,
      );
    });

    it.each([
      ['a comment', '<!-- <row a=" -->'],
      ['a comment that ends at once', '<!--><row r="3000000"/><!-- -->'],
      ['text that is not read as XML', '<![CDATA[ <row a=" ]]>'],
      ['a tag without its end', '<row a="'],
    ])('is refused when %s could hide an address', async (_, hiding) => {
      const rows = `${hiding}<row r="3000000">${cell('A3000000')}</row>`;

      expect([NOT_READABLE, SHEET_TOO_BIG]).toContain(
        await refused(withRows(file, 2, rows)),
      );
    });

    it('is refused when a tag has far too many attributes', async () => {
      const rows = `<row ${'a="b" '.repeat(1_500_000)}/>`;

      expect(await refused(withRows(file, 2, rows))).toBe(NOT_READABLE);
    });

    it('is refused as an export of days too', async () => {
      const days = withRows(buildFullExport({}), 2, '<row r="3000000"/>');

      await expect(readExport(days)).rejects.toThrow(SHEET_TOO_BIG);
    });
  });

  describe('is not mistaken for', () => {
    it('one written as a stream, without its sizes', async () => {
      expect(await names(asStream(file))).toEqual(['Corn bread']);
    });

    it('one with a note next to its rows', async () => {
      const noted = withXml(file, FOODS_PART, (xml) =>
        xml.replace('<sheetData>', '<!-- made up --><sheetData>'),
      );

      expect(await names(noted)).toEqual(['Corn bread']);
    });

    it.each([
      ['the most rows', '<row r="100000"/>'],
      ['the most cells', `<row r="100000">${cell('J100000')}</row>`],
    ])('one with %s', async (_, rows) => {
      expect(await names(withRows(file, 1, rows))).toEqual(['Corn bread']);
    });
  });
});
