// The check of a food needs it, and there is no Nest here to load it
import 'reflect-metadata';
import dataSource from '../config/data-source';
import { importProducts } from './product-import';

// Fills the table of products from Open Food Facts' export, on the database of
// the settings, whose migrations have to have run. From api/:
//   npx ts-node src/products/run-product-import.ts <products.csv.gz>
// The export is https://static.openfoodfacts.org/data/en.openfoodfacts.org.products.csv.gz

async function main(): Promise<void> {
  const [path] = process.argv.slice(2);
  if (!path) {
    throw new Error('Usage: run-product-import.ts <products.csv.gz>');
  }
  await dataSource.initialize();
  try {
    const { counts, added, changed, removed, tableBytes } =
      await importProducts(dataSource, path);
    const lines = {
      'Rows in the export': counts.rows,
      'Sold in the UK': counts.uk,
      'Left out, unreadable row or no barcode': counts.unreadable,
      'Left out, no name': counts.withoutName,
      'Left out, no calories or macros': counts.incomplete,
      'Left out, over the limits of a food': counts.refused,
      'Left out, barcode there twice': counts.twice,
      Kept: counts.kept,
      Added: added,
      Changed: changed,
      Removed: removed,
      'Size of the table in MB': (tableBytes / 1024 / 1024).toFixed(1),
    };
    for (const [label, value] of Object.entries(lines)) {
      console.log(`${label}: ${value}`);
    }
  } finally {
    await dataSource.destroy();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
