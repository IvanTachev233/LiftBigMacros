// Nest loads it in the app; the check of a food needs it
import 'reflect-metadata';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { NUTRIENTS, PER_GRAM } from '../foods/nutrients';
import { NUTRIENT_COLUMNS, readOffExport } from './off-export-reader';
import {
  buildOffExport,
  OAT_BARS,
  OFF_COLUMNS,
  type OffRow,
} from './testing/off-export-fixture';

const OAT_BARS_READ = {
  barcode: '0000000000017',
  name: 'Made-up Oat Bars',
  brand: 'Hilltop',
  kcalPer100g: 412,
  proteinPer100g: 8.1,
  fatPer100g: 14.5,
  carbsPer100g: 60.2,
  nutrientsPer100g: null,
};

describe('readOffExport', () => {
  let folder: string;

  const readFile = async (file: Buffer) => {
    const path = join(folder, 'export.csv.gz');
    await writeFile(path, file);
    return readOffExport(path);
  };
  const read = (...rows: OffRow[]) => readFile(buildOffExport(rows));
  const readOne = async (cells: OffRow) => {
    const { products } = await read({ ...OAT_BARS, ...cells });
    return products[0];
  };

  beforeAll(async () => {
    folder = await mkdtemp(join(tmpdir(), 'off-export-'));
  });

  afterAll(async () => {
    await rm(folder, { recursive: true });
  });

  it('reads a UK product with its four values', async () => {
    expect(await read(OAT_BARS)).toEqual({
      products: [OAT_BARS_READ],
      counts: {
        rows: 1,
        uk: 1,
        unreadable: 0,
        withoutName: 0,
        incomplete: 0,
        refused: 0,
        twice: 0,
        kept: 1,
      },
    });
  });

  it.each([
    'energy-kcal_100g',
    'proteins_100g',
    'fat_100g',
    'carbohydrates_100g',
  ])('drops a product without its %s, and goes on', async (column) => {
    const { products, counts } = await read(
      { ...OAT_BARS, code: '1', [column]: '' },
      { ...OAT_BARS, code: '2', [column]: 'unknown' },
      OAT_BARS,
    );

    expect(products).toEqual([OAT_BARS_READ]);
    expect(counts).toMatchObject({ rows: 3, incomplete: 2, kept: 1 });
  });

  it('keeps a 0 as a value', async () => {
    expect(await readOne({ fat_100g: '0' })).toMatchObject({ fatPer100g: 0 });
  });

  it('drops a product that is not sold in the UK', async () => {
    const { products, counts } = await read(
      { ...OAT_BARS, code: '1', countries_tags: 'en:france' },
      { ...OAT_BARS, code: '2', countries_tags: '' },
      // The name of the country in another column is not enough
      {
        ...OAT_BARS,
        code: '3',
        countries_tags: 'en:france',
        product_name: 'Bars en:united-kingdom',
      },
      {
        ...OAT_BARS,
        countries_tags: 'en:ireland,en:united-kingdom',
      },
    );

    expect(products).toEqual([OAT_BARS_READ]);
    expect(counts).toMatchObject({ rows: 4, uk: 1, kept: 1 });
  });

  it('drops a product without a name or a barcode', async () => {
    const { products, counts } = await read(
      { ...OAT_BARS, code: '1', product_name: ' ' },
      { ...OAT_BARS, code: '' },
    );

    expect(products).toEqual([]);
    expect(counts).toMatchObject({ uk: 2, withoutName: 1, unreadable: 1 });
  });

  it.each([
    ['too many calories', { 'energy-kcal_100g': '1724' }],
    ['more protein than it weighs', { proteins_100g: '101' }],
    ['a value below 0', { fat_100g: '-1' }],
    ['too long a name', { product_name: 'a'.repeat(101) }],
  ])('drops a product that no own food could be: %s', async (_, cells) => {
    const { products, counts } = await read({ ...OAT_BARS, ...cells });

    expect(products).toEqual([]);
    expect(counts).toMatchObject({ refused: 1, kept: 0 });
  });

  it('skips and counts a row that the database could not save', async () => {
    const { products, counts } = await read(OAT_BARS, {
      ...OAT_BARS,
      code: '1',
      brands: 'Hill\0top',
    });

    expect(products).toEqual([OAT_BARS_READ]);
    expect(counts).toMatchObject({ uk: 2, unreadable: 1 });
  });

  it('takes the first of two rows with one barcode', async () => {
    const { products, counts } = await read(OAT_BARS, {
      ...OAT_BARS,
      product_name: 'Other bars',
    });

    expect(products).toEqual([OAT_BARS_READ]);
    expect(counts).toMatchObject({ twice: 1, kept: 1 });
  });

  it('rounds the four values as a food takes them', async () => {
    const product = await readOne({
      'energy-kcal_100g': '411.96',
      proteins_100g: '8.05',
      fat_100g: '14.4400001',
      carbohydrates_100g: '6.02e1',
    });

    expect(product).toMatchObject({
      kcalPer100g: 412,
      proteinPer100g: 8.1,
      fatPer100g: 14.4,
      carbsPer100g: 60.2,
    });
  });

  it('takes the first brand, or none', async () => {
    expect((await readOne({ brands: 'Hilltop, Valley' })).brand).toBe(
      'Hilltop',
    );
    expect((await readOne({ brands: '' })).brand).toBeNull();
  });

  describe('the other nutrients', () => {
    it('are kept where the product has them, a 0 included', async () => {
      const { products } = await read({
        ...OAT_BARS,
        fiber_100g: '7.25',
        salt_100g: '0',
        sugars_100g: 'unknown',
      });

      expect(products).toEqual([
        { ...OAT_BARS_READ, nutrientsPer100g: { fibreG: 7.25, saltG: 0 } },
      ]);
    });

    it('are turned from grams into their own unit', async () => {
      const { nutrientsPer100g } = await readOne({
        calcium_100g: '0.12',
        'vitamin-d_100g': '0.0000025',
        'vitamin-b12_100g': '3.8e-07',
        salt_100g: '0.4567',
      });

      expect(nutrientsPer100g).toEqual({
        calciumMg: 120,
        vitaminDMcg: 2.5,
        vitaminB12Mcg: 0.38,
        saltG: 0.457,
      });
    });

    it('have alcohol in grams, not in % by volume', async () => {
      const { nutrientsPer100g } = await readOne({ alcohol_100g: '4.5' });

      expect(nutrientsPer100g).toEqual({ alcoholG: 3.551 });
    });

    it('are each read from their own column', async () => {
      const names = (
        Object.keys(NUTRIENT_COLUMNS) as (keyof typeof NUTRIENT_COLUMNS)[]
      ).filter((name) => name !== 'alcoholG');
      expect(names).toHaveLength(39);
      // 0.001 g of the first, 0.002 g of the second and so on
      const cells = names.map((name, i) => [
        NUTRIENT_COLUMNS[name],
        String((i + 1) / 1000),
      ]);

      const { nutrientsPer100g } = await readOne(
        Object.fromEntries(cells) as OffRow,
      );

      expect(nutrientsPer100g).toEqual(
        Object.fromEntries(
          names.map((name, i) => [
            name,
            ((i + 1) * PER_GRAM[NUTRIENTS[name].unit]) / 1000,
          ]),
        ),
      );
    });

    it('are unknown when they can not be right, and the product stays', async () => {
      const { products, counts } = await read({
        ...OAT_BARS,
        'saturated-fat_100g': '15.1',
        sugars_100g: '-2',
        // More than the product weighs, typed in the wrong unit
        calcium_100g: '120',
        fiber_100g: '7',
      });

      expect(products).toEqual([
        { ...OAT_BARS_READ, nutrientsPer100g: { fibreG: 7 } },
      ]);
      expect(counts).toMatchObject({ refused: 0, kept: 1 });
    });
  });

  describe('a file it cannot use', () => {
    it('is refused without a column that is read', async () => {
      const columns = OFF_COLUMNS.filter(
        (column) => !['fat_100g', 'salt_100g'].includes(column),
      );

      await expect(
        readFile(buildOffExport([OAT_BARS], columns)),
      ).rejects.toThrow('The export has no column "fat_100g", "salt_100g"');
    });

    it('is refused when it ends too early', async () => {
      const file = buildOffExport([OAT_BARS]);

      await expect(
        readFile(file.subarray(0, file.length - 20)),
      ).rejects.toThrow('unexpected end of file');
    });

    it('is refused when it is not zipped, or not there', async () => {
      await expect(readFile(Buffer.from('code\turl\n'))).rejects.toThrow(
        'incorrect header check',
      );
      await expect(readOffExport(join(folder, 'none.gz'))).rejects.toThrow(
        'ENOENT',
      );
    });

    it('has a row with too few cells skipped and counted', async () => {
      const file = buildOffExport([
        OAT_BARS,
        { code: '1', url: 'en:united-kingdom' },
      ]);
      const short = gunzipSync(file).toString().trimEnd();

      const { products, counts } = await readFile(gzipSync(short));

      expect(products).toEqual([OAT_BARS_READ]);
      expect(counts).toMatchObject({ rows: 2, unreadable: 1 });
    });
  });
});
