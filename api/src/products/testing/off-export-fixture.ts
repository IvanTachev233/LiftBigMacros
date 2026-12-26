import { gzipSync } from 'node:zlib';
import { COLUMNS } from '../off-export-reader';

/** Cells by column header. A column that isn't named gets an empty cell. */
export type OffRow = Readonly<Record<string, string>>;

/** A made-up UK product with the four values every product needs. */
export const OAT_BARS: OffRow = {
  code: '0000000000017',
  product_name: 'Made-up Oat Bars',
  brands: 'Hilltop',
  countries_tags: 'en:united-kingdom',
  'energy-kcal_100g': '412',
  proteins_100g: '8.1',
  fat_100g: '14.5',
  carbohydrates_100g: '60.2',
};

/** The columns that are read, among others the real file has too. */
export const OFF_COLUMNS: readonly string[] = [
  'code',
  'url',
  ...COLUMNS.filter((column) => column !== 'code'),
  'nutrition-score-fr_100g',
];

/** A small made-up export in the layout of Open Food Facts', zipped. */
export function buildOffExport(
  rows: readonly OffRow[],
  columns: readonly string[] = OFF_COLUMNS,
): Buffer {
  const lines = [
    columns.join('\t'),
    ...rows.map((row) => columns.map((column) => row[column] ?? '').join('\t')),
  ];
  return gzipSync(`${lines.join('\n')}\n`);
}
