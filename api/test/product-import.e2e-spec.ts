// Nest loads it in the app; the check of a food needs it
import 'reflect-metadata';
import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { DataSource } from 'typeorm';
import { importProducts } from '../src/products/product-import';
import { Product } from '../src/products/product.entity';
import {
  buildOffExport,
  OAT_BARS,
  type OffRow,
} from '../src/products/testing/off-export-fixture';
import { connectE2eDatabase, E2E_DATABASE } from './e2e-database';

const SOUP: OffRow = {
  ...OAT_BARS,
  code: '0000000000024',
  product_name: 'Made-up Lentil Soup',
  brands: '',
  'energy-kcal_100g': '52',
  proteins_100g: '3',
  fat_100g: '1.2',
  carbohydrates_100g: '7',
  salt_100g: '0.55',
  'vitamin-c_100g': '0.012',
};

// The UK products of a made-up export, on the real database
describe('Import of products (e2e)', () => {
  let folder: string;
  let path: string;
  let dataSource: DataSource;

  const importRows = async (...rows: OffRow[]) => {
    await writeFile(path, buildOffExport(rows));
    return importProducts(dataSource, path);
  };
  const products = () =>
    dataSource.getRepository(Product).find({ order: { barcode: 'ASC' } });
  // Changes with every write to a row, also with one that changes nothing
  const versions = () =>
    dataSource.query<object[]>(
      'SELECT "barcode", "xmin"::text FROM "product" ORDER BY "barcode"',
    );

  beforeAll(async () => {
    folder = await mkdtemp(join(tmpdir(), 'products-'));
    path = join(folder, 'export.csv.gz');
    dataSource = await connectE2eDatabase();
  });

  beforeEach(async () => {
    await dataSource.query('DELETE FROM "product"');
  });

  afterAll(async () => {
    await dataSource?.destroy();
    await rm(folder, { recursive: true });
  });

  it('saves the products, and says what it did', async () => {
    const french = { ...OAT_BARS, code: '3', countries_tags: 'en:france' };

    const outcome = await importRows(OAT_BARS, french, SOUP);

    expect(outcome).toMatchObject({
      counts: { rows: 3, uk: 2, kept: 2 },
      added: 2,
      changed: 0,
      removed: 0,
    });
    expect(outcome.tableBytes).toBeGreaterThan(0);
    expect(await products()).toEqual([
      {
        barcode: '0000000000017',
        name: 'Made-up Oat Bars',
        brand: 'Hilltop',
        kcalPer100g: 412,
        proteinPer100g: 8.1,
        fatPer100g: 14.5,
        carbsPer100g: 60.2,
        nutrientsPer100g: null,
      },
      {
        barcode: '0000000000024',
        name: 'Made-up Lentil Soup',
        brand: null,
        kcalPer100g: 52,
        proteinPer100g: 3,
        fatPer100g: 1.2,
        carbsPer100g: 7,
        nutrientsPer100g: { saltG: 0.55, vitaminCMg: 12 },
      },
    ]);
  });

  it('writes nothing for the same file again', async () => {
    await importRows(OAT_BARS, SOUP);
    const before = await versions();

    expect(await importRows(SOUP, OAT_BARS)).toMatchObject({
      added: 0,
      changed: 0,
      removed: 0,
    });
    expect(await versions()).toEqual(before);
  });

  it('brings the table to what a newer file has', async () => {
    await importRows(OAT_BARS, SOUP);

    const outcome = await importRows(
      { ...SOUP, salt_100g: '0.5', brands: 'Valley' },
      { ...OAT_BARS, code: '9' },
    );

    expect(outcome).toMatchObject({ added: 1, changed: 1, removed: 1 });
    expect(await products()).toMatchObject([
      {
        barcode: '0000000000024',
        brand: 'Valley',
        nutrientsPer100g: { saltG: 0.5, vitaminCMg: 12 },
      },
      { barcode: '9' },
    ]);
  });

  it('saves more products than go in one statement', async () => {
    const many = Array.from({ length: 2500 }, (_, i) => ({
      ...OAT_BARS,
      code: `${i}`,
    }));

    expect(await importRows(...many)).toMatchObject({ added: 2500 });
    expect(await dataSource.getRepository(Product).count()).toBe(2500);
  });

  it('leaves the table as it is when the file has no products', async () => {
    await importRows(OAT_BARS);

    await expect(importRows()).rejects.toThrow(
      'The export has no UK product with complete values',
    );
    expect(await products()).toHaveLength(1);
  });

  it('leaves the table as it is when the file lacks more than half of it', async () => {
    const third = { ...OAT_BARS, code: '3' };
    await importRows(OAT_BARS, SOUP, third);

    await expect(importRows(third)).rejects.toThrow(
      'The export lacks 2 of the 3 products in the table, so it may be cut short',
    );
    expect(await products()).toHaveLength(3);
  });

  it('leaves the table as it is when a product fails to save', async () => {
    await importRows(OAT_BARS);
    await dataSource.query(
      `ALTER TABLE "product" ADD CONSTRAINT "no_soup"
       CHECK ("name" NOT LIKE '%Soup') NOT VALID`,
    );
    try {
      await expect(importRows(OAT_BARS, SOUP)).rejects.toThrow('no_soup');
    } finally {
      await dataSource.query('ALTER TABLE "product" DROP CONSTRAINT "no_soup"');
    }
    expect(await products()).toMatchObject([{ barcode: '0000000000017' }]);
  });

  it('runs as a command, on the database of the settings', async () => {
    await writeFile(path, buildOffExport([OAT_BARS]));
    const run = (...args: string[]) =>
      promisify(execFile)(
        'npx',
        ['ts-node', 'src/products/run-product-import.ts', ...args],
        {
          cwd: join(__dirname, '..'),
          env: { ...process.env, DB_NAME: E2E_DATABASE },
        },
      );

    const { stdout } = await run(path);

    expect(stdout).toMatch(/Rows in the export: 1\n/);
    expect(stdout).toMatch(/Added: 1\n/);
    expect(await products()).toHaveLength(1);
    await expect(run()).rejects.toMatchObject({
      code: 1,
      stderr: 'Usage: run-product-import.ts <products.csv.gz>\n',
    });
  }, 60_000);
});
