import { DataSource } from 'typeorm';
import { type ExportCounts, readOffExport } from './off-export-reader';
import { Product } from './product.entity';

export interface ProductImportOutcome {
  counts: ExportCounts;
  added: number;
  changed: number;
  removed: number;
  /** With its indexes, as the database keeps it on disk */
  tableBytes: number;
}

// Products in one statement
const BATCH = 1000;
// Of the table, that one import may remove: an export that was cut short at its
// source would otherwise empty most of it (draft — Ivan to confirm)
const MOST_REMOVED = 0.5;

/**
 * Brings the table of products to what an export of Open Food Facts has, all or
 * nothing. Searches go on with the old products until it is done, and a product
 * that is the same as before isn't written again.
 */
export async function importProducts(
  dataSource: DataSource,
  path: string,
): Promise<ProductImportOutcome> {
  // All of it before the database is touched, as reading takes minutes
  const { products, counts } = await readOffExport(path);
  // Another file, or one whose values have moved to other columns
  if (products.length === 0) {
    throw new Error('The export has no UK product with complete values.');
  }

  const columns = dataSource
    .getMetadata(Product)
    .columns.map(({ databaseName }) => `"${databaseName}"`);
  const values = columns.filter((column) => column !== '"barcode"');
  const of = (table: string) =>
    values.map((column) => `${table}.${column}`).join(', ');

  const changes = await dataSource.transaction(async (manager) => {
    await manager.query(
      'CREATE TEMP TABLE "new_product" (LIKE "product") ON COMMIT DROP',
    );
    for (let i = 0; i < products.length; i += BATCH) {
      await manager.query(
        `INSERT INTO "new_product"
         SELECT * FROM jsonb_populate_recordset(NULL::"new_product", $1::jsonb)`,
        [JSON.stringify(products.slice(i, i + BATCH))],
      );
    }
    // Postgres knows nothing yet of how much is in it, and plans by that
    await manager.query('ANALYZE "new_product"');
    const count = async (sql: string) => {
      const [{ n }] = await manager.query<[{ n: number }]>(
        `WITH "done" AS (${sql}) SELECT count(*)::int AS "n" FROM "done"`,
      );
      return n;
    };
    const before = await manager.count(Product);
    const removed = await count(
      // Not NOT IN, which compares each of the products with all the others
      `DELETE FROM "product" WHERE NOT EXISTS
         (SELECT 1 FROM "new_product"
          WHERE "new_product"."barcode" = "product"."barcode") RETURNING 1`,
    );
    if (removed > before * MOST_REMOVED) {
      throw new Error(
        `The export lacks ${removed} of the ${before} products in the table, so it may be cut short. Nothing was changed.`,
      );
    }
    const changed = await count(
      `UPDATE "product" SET ${values.map((column) => `${column} = "new_product".${column}`).join(', ')}
       FROM "new_product"
       WHERE "product"."barcode" = "new_product"."barcode"
         AND (${of('"product"')}) IS DISTINCT FROM (${of('"new_product"')})
       RETURNING 1`,
    );
    const added = await count(
      `INSERT INTO "product" (${columns.join(', ')})
       SELECT ${columns.join(', ')} FROM "new_product"
       ON CONFLICT ("barcode") DO NOTHING RETURNING 1`,
    );
    return { added, changed, removed };
  });

  const [{ bytes }] = await dataSource.query<[{ bytes: string }]>(
    `SELECT pg_total_relation_size('"product"') AS "bytes"`,
  );
  return { counts, ...changes, tableBytes: Number(bytes) };
}
