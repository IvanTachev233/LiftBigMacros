import { plainToInstance } from 'class-transformer';
import { validateSync, type ValidationError } from 'class-validator';
import { createReadStream } from 'node:fs';
import { createGunzip } from 'node:zlib';
import { SaveFoodDto, TYPED_PLACES } from '../foods/food.dto';
import {
  NUTRIENT_PLACES,
  NUTRIENTS,
  PER_GRAM,
  type NutrientName,
  type Nutrients,
} from '../foods/nutrients';
import { roundTo } from '../foods/nutrition';
import { quoted } from '../history-import/export-sheet';
import type { Product } from './product.entity';

// Reads the CSV export of Open Food Facts: cells between tabs without quotes,
// and nutrients in grams per 100 g or 100 ml, whatever the label's unit
// (https://world.openfoodfacts.org/data/data-fields.txt)

const UK = 'en:united-kingdom';

const VALUE_COLUMNS = {
  kcal: 'energy-kcal_100g',
  proteinG: 'proteins_100g',
  fatG: 'fat_100g',
  carbsG: 'carbohydrates_100g',
} as const;

/**
 * The nutrients of ADR 0008 that the export has a column for: all but the amino
 * acids
 */
export const NUTRIENT_COLUMNS = {
  saturatedFatG: 'saturated-fat_100g',
  sugarsG: 'sugars_100g',
  fibreG: 'fiber_100g',
  saltG: 'salt_100g',
  starchG: 'starch_100g',
  addedSugarsG: 'added-sugars_100g',
  monounsaturatedFatG: 'monounsaturated-fat_100g',
  polyunsaturatedFatG: 'polyunsaturated-fat_100g',
  transFatG: 'trans-fat_100g',
  omega3G: 'omega-3-fat_100g',
  omega3AlaG: 'alpha-linolenic-acid_100g',
  omega3EpaG: 'eicosapentaenoic-acid_100g',
  omega3DhaG: 'docosahexaenoic-acid_100g',
  omega6G: 'omega-6-fat_100g',
  vitaminAMcg: 'vitamin-a_100g',
  vitaminDMcg: 'vitamin-d_100g',
  vitaminKMcg: 'vitamin-k_100g',
  vitaminB12Mcg: 'vitamin-b12_100g',
  folateMcg: 'vitamin-b9_100g',
  vitaminB1Mg: 'vitamin-b1_100g',
  vitaminB2Mg: 'vitamin-b2_100g',
  vitaminB3Mg: 'vitamin-pp_100g',
  vitaminB5Mg: 'pantothenic-acid_100g',
  vitaminB6Mg: 'vitamin-b6_100g',
  vitaminCMg: 'vitamin-c_100g',
  vitaminEMg: 'vitamin-e_100g',
  calciumMg: 'calcium_100g',
  copperMg: 'copper_100g',
  ironMg: 'iron_100g',
  magnesiumMg: 'magnesium_100g',
  manganeseMg: 'manganese_100g',
  phosphorusMg: 'phosphorus_100g',
  potassiumMg: 'potassium_100g',
  zincMg: 'zinc_100g',
  seleniumMcg: 'selenium_100g',
  alcoholG: 'alcohol_100g',
  waterG: 'water_100g',
  caffeineMg: 'caffeine_100g',
  cholesterolMg: 'cholesterol_100g',
  cholineMg: 'choline_100g',
} as const satisfies Partial<Record<NutrientName, string>>;

// The one nutrient that isn't in grams but in % by volume, as on a label, and a
// millilitre of it weighs less than a gram (draft — Ivan to confirm)
const ALCOHOL_GRAMS = 0.789;

const READ_NUTRIENTS = Object.entries(NUTRIENT_COLUMNS) as [
  keyof typeof NUTRIENT_COLUMNS,
  string,
][];

/** Every column that is read. One that is missing refuses the file. */
export const COLUMNS: readonly string[] = [
  'code',
  'product_name',
  'brands',
  'countries_tags',
  ...Object.values(VALUE_COLUMNS),
  ...Object.values(NUTRIENT_COLUMNS),
];

/** What became of the rows. Those from `unreadable` on add up to `uk`. */
export interface ExportCounts {
  rows: number;
  uk: number;
  /**
   * Without a barcode, with more or fewer cells than the headers, or with a zero
   * byte, which Postgres can't save
   */
  unreadable: number;
  withoutName: number;
  /** Without calories, protein, fat or carbs */
  incomplete: number;
  /**
   * Over the limits of an own food: values that can't be right, or too long a
   * name (draft — Ivan to confirm)
   */
  refused: number;
  twice: number;
  kept: number;
}

/**
 * The UK products of the export that have a name, calories and macros.
 *
 * @param path the zipped export, `en.openfoodfacts.org.products.csv.gz`
 */
export async function readOffExport(
  path: string,
): Promise<{ products: Product[]; counts: ExportCounts }> {
  const products = new Map<string, Product>();
  const counts: ExportCounts = {
    rows: 0,
    uk: 0,
    unreadable: 0,
    withoutName: 0,
    incomplete: 0,
    refused: 0,
    twice: 0,
    kept: 0,
  };
  let width = 0;
  let positions: Record<string, number> | undefined;

  for await (const line of linesOf(path)) {
    if (!positions) {
      const headers = line.split('\t');
      width = headers.length;
      positions = positionsOf(headers);
      continue;
    }
    counts.rows += 1;
    // Most rows are not from the UK, and splitting them all takes far longer
    if (!line.includes(UK)) continue;
    const cells = line.split('\t');
    const at = positions;
    const cell = (column: string) => cells[at[column]]?.trim() ?? '';
    if (cells.length !== width || line.includes('\0')) {
      counts.uk += 1;
      counts.unreadable += 1;
      continue;
    }
    if (!cell('countries_tags').split(',').includes(UK)) continue;
    counts.uk += 1;

    const product = toProduct(cell);
    if (typeof product === 'string') counts[product] += 1;
    // The first one stays (draft — Ivan to confirm)
    else if (products.has(product.barcode)) counts.twice += 1;
    else products.set(product.barcode, product);
  }
  counts.kept = products.size;
  return { products: [...products.values()], counts };
}

async function* linesOf(path: string): AsyncGenerator<string> {
  const file = createReadStream(path);
  const unzipped = file.pipe(createGunzip());
  // pipe doesn't pass an error on, and the loop would wait for ever
  file.on('error', (error) => unzipped.destroy(error));
  try {
    let rest = '';
    for await (const chunk of unzipped.setEncoding('utf8')) {
      const lines = (rest + (chunk as string)).split('\n');
      rest = lines.pop()!;
      yield* lines;
    }
    if (rest) yield rest;
  } finally {
    // Nor does it close the file when reading stops early
    file.destroy();
  }
}

function positionsOf(headers: readonly string[]): Record<string, number> {
  const missing = COLUMNS.filter((column) => !headers.includes(column));
  if (missing.length > 0) {
    throw new Error(`The export has no column ${quoted(missing)}.`);
  }
  return Object.fromEntries(
    COLUMNS.map((column) => [column, headers.indexOf(column)]),
  );
}

function toProduct(
  cell: (column: string) => string,
): Product | 'unreadable' | 'withoutName' | 'incomplete' | 'refused' {
  const barcode = cell('code');
  if (!barcode) return 'unreadable';
  const name = cell('product_name');
  if (!name) return 'withoutName';

  const value = (column: string, places: number, times = 1) => {
    const text = cell(column);
    const number = text === '' ? NaN : Number(text);
    return Number.isFinite(number) ? roundTo(number * times, places) : null;
  };
  const kcal = value(VALUE_COLUMNS.kcal, TYPED_PLACES);
  const proteinG = value(VALUE_COLUMNS.proteinG, TYPED_PLACES);
  const fatG = value(VALUE_COLUMNS.fatG, TYPED_PLACES);
  const carbsG = value(VALUE_COLUMNS.carbsG, TYPED_PLACES);
  if (kcal === null || proteinG === null || fatG === null || carbsG === null) {
    return 'incomplete';
  }

  const nutrients: Nutrients = {};
  for (const [nutrient, column] of READ_NUTRIENTS) {
    const times =
      nutrient === 'alcoholG'
        ? ALCOHOL_GRAMS
        : PER_GRAM[NUTRIENTS[nutrient].unit];
    const amount = value(column, NUTRIENT_PLACES, times);
    if (amount !== null) nutrients[nutrient] = amount;
  }

  // By the limits of an own food, so that every product can be copied into one
  // (draft — Ivan to confirm)
  const food = plainToInstance(SaveFoodDto, {
    name,
    nutrition: { grams: 100, kcal, proteinG, fatG, carbsG, nutrients },
  });
  const wrong = wrongNutrients(validateSync(food));
  if (!wrong) return 'refused';
  // Such as mg typed as g: the product is right without it
  // (draft — Ivan to confirm)
  for (const nutrient of wrong) delete nutrients[nutrient];

  // The first of several (draft — Ivan to confirm)
  const [brand] = cell('brands').split(',');
  return {
    barcode: copyOf(barcode),
    name: copyOf(name),
    brand: copyOf(brand.trim()) || null,
    kcalPer100g: kcal,
    proteinPer100g: proteinG,
    fatPer100g: fatG,
    carbsPer100g: carbsG,
    nutrientsPer100g: Object.keys(nutrients).length > 0 ? nutrients : null,
  };
}

// A text cut out of a longer one keeps all of that in memory, which here is a
// piece of the file for every product: together more than Node may use
const copyOf = (text: string) => Buffer.from(text).toString();

// The nutrients that break a limit, or null when something else does
function wrongNutrients(
  errors: readonly ValidationError[],
): NutrientName[] | null {
  const wrong: string[] = [];
  for (const { property, children = [] } of errors) {
    if (property !== 'nutrition') return null;
    for (const { property: field, constraints = {} } of children) {
      if (field !== 'nutrients') return null;
      wrong.push(...Object.keys(constraints));
    }
  }
  return wrong as NutrientName[];
}
