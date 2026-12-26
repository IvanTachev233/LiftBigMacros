import { SheetNotFoundError, type SheetData } from 'read-excel-file/node';
import {
  NUTRIENT_NAMES,
  NUTRIENT_PLACES,
  type NutrientName,
  type Nutrients,
} from '../foods/nutrients';
import { roundTo } from '../foods/nutrition';
import {
  cellError,
  findColumns,
  found,
  missingSheetError,
  NOT_A_WORKBOOK,
  readNumber,
  readSheetData,
  type Cell,
  unreadableSheet,
} from './export-sheet';
import { openWorkbook, type Workbook } from './workbook';

/** What is equal for two names that differ in capitals or outer spaces only. */
export const sameName = (name: string) =>
  name.normalize('NFC').trim().toLowerCase();

/** A food or a recipe of the user's own in the export. */
export interface ExportFood {
  readonly name: string;
  /**
   * `null` when the row lacks any of it: most rows have only a name. (draft —
   * Ivan to confirm)
   */
  readonly serving: ExportServing | null;
}

/** The one serving the export gives a food's values for. */
export interface ExportServing {
  /** A word such as "slice". */
  readonly name: string;
  /** How many of them the weight and the values are for. */
  readonly quantity: number;
  /** `null` for a recipe whose weight the export doesn't tell. */
  readonly grams: number | null;
  /** The recipe was never weighed, so this is the weight before cooking. */
  readonly weightFromIngredients: boolean;
  readonly kcal: number;
  readonly proteinG: number;
  readonly fatG: number;
  readonly carbsG: number;
  /** Only those with a value: an empty cell is unknown, and a 0 is a 0. */
  readonly nutrients: Nutrients;
}

const FOODS_SHEET = 'Custom Foods';
const FOOD_COLUMNS = {
  name: 'Food Name',
  serving: 'Serving Size',
  quantity: 'Serving Qty',
  grams: 'Serving Weight (g)',
  kcal: 'Calories (kcal)',
  proteinG: 'Protein (g)',
  fatG: 'Fat (g)',
  carbsG: 'Carbs (g)',
} as const;

/** Where `Custom Foods` has each nutrient. A file may lack any of them. */
export const NUTRIENT_HEADERS: Readonly<Record<NutrientName, string>> = {
  saturatedFatG: 'Saturated Fat (g)',
  sugarsG: 'Sugars (g)',
  fibreG: 'Fiber (g)',
  // The export has no salt
  saltG: 'Sodium (mg)',
  starchG: 'Starch (g)',
  addedSugarsG: 'Sugars Added (g)',
  monounsaturatedFatG: 'Monounsaturated Fat (g)',
  polyunsaturatedFatG: 'Polyunsaturated Fat (g)',
  transFatG: 'Trans Fat (g)',
  omega3G: 'Omega-3 (g)',
  omega3AlaG: 'Omega-3 ALA (g)',
  omega3EpaG: 'Omega-3 EPA (g)',
  omega3DhaG: 'Omega-3 DHA (g)',
  omega6G: 'Omega-6 (g)',
  cysteineG: 'Cysteine (g)',
  histidineG: 'Histidine (g)',
  isoleucineG: 'Isoleucine (g)',
  leucineG: 'Leucine (g)',
  lysineG: 'Lysine (g)',
  methionineG: 'Methionine (g)',
  phenylalanineG: 'Phenylalanine (g)',
  threonineG: 'Threonine (g)',
  tryptophanG: 'Tryptophan (g)',
  tyrosineG: 'Tyrosine (g)',
  valineG: 'Valine (g)',
  vitaminAMcg: 'Vitamin A (mcg)',
  vitaminDMcg: 'Vitamin D (mcg)',
  vitaminKMcg: 'Vitamin K (mcg)',
  vitaminB12Mcg: 'B12, Cobalamin (mcg)',
  folateMcg: 'Folate (mcg)',
  vitaminB1Mg: 'B1, Thiamine (mg)',
  vitaminB2Mg: 'B2, Riboflavin (mg)',
  vitaminB3Mg: 'B3, Niacin (mg)',
  vitaminB5Mg: 'B5, Pantothenic Acid (mg)',
  vitaminB6Mg: 'B6, Pyridoxine (mg)',
  vitaminCMg: 'Vitamin C (mg)',
  vitaminEMg: 'Vitamin E (mg)',
  calciumMg: 'Calcium (mg)',
  copperMg: 'Copper (mg)',
  ironMg: 'Iron (mg)',
  magnesiumMg: 'Magnesium (mg)',
  manganeseMg: 'Manganese (mg)',
  phosphorusMg: 'Phosphorus (mg)',
  potassiumMg: 'Potassium (mg)',
  zincMg: 'Zinc (mg)',
  seleniumMcg: 'Selenium (mcg)',
  alcoholG: 'Alcohol (g)',
  waterG: 'Water (g)',
  caffeineMg: 'Caffeine (mg)',
  cholesterolMg: 'Cholesterol (mg)',
  cholineMg: 'Choline (mg)',
};

// Rounded as a food takes it, so that no food is left out for its salt: less
// than 0.2 mg of sodium becomes 0 (draft — Ivan to confirm)
const saltG = (sodiumMg: number) =>
  roundTo((sodiumMg * 2.5) / 1000, NUTRIENT_PLACES);

const RECIPES_SHEET = 'Recipes';
const RECIPE_COLUMNS = {
  name: 'Recipe Name',
  totalGrams: 'Total Weight (g)',
  servings: 'Serving Qty',
  ingredients: 'Ingredients',
} as const;

/**
 * Reads the user's own foods from the app's full export, in the file's order. A
 * cell with the wrong kind of value fails the whole read. (draft — Ivan to
 * confirm)
 *
 * @param input the path of the `.xlsx` file, or its bytes
 * @throws {ExportLayoutError} when the file has no such lists of foods and recipes
 */
export async function readCustomFoods(
  input: string | Buffer,
): Promise<ExportFood[]> {
  const workbook = await openWorkbook(input);
  const rows = await readRows(
    workbook,
    FOODS_SHEET,
    FOOD_COLUMNS,
    NOT_A_WORKBOOK,
    NUTRIENT_HEADERS,
  );
  const unweighed = await readUnweighedRecipes(workbook);

  return rows.map((row) => {
    const name = readName(row.name);
    const serving = {
      name: readText(row.serving),
      quantity: readNumber(row.quantity),
      grams: readNumber(row.grams),
      kcal: readNumber(row.kcal),
      proteinG: readNumber(row.proteinG),
      fatG: readNumber(row.fatG),
      carbsG: readNumber(row.carbsG),
      nutrients: readNutrients(row),
    };
    if (!isComplete(serving)) {
      return { name, serving: null };
    }
    const servingGrams = unweighed.get(sameName(name));
    if (servingGrams === undefined) {
      return { name, serving: { ...serving, weightFromIngredients: false } };
    }
    const grams = servingGrams && servingGrams * serving.quantity;
    return {
      name,
      serving: { ...serving, grams, weightFromIngredients: true },
    };
  });
}

function readNutrients(
  row: Readonly<Partial<Record<NutrientName, Cell>>>,
): Nutrients {
  const nutrients: Nutrients = {};
  for (const name of NUTRIENT_NAMES) {
    const cell = row[name];
    const value = cell ? readNumber(cell) : null;
    if (value === null) continue;
    nutrients[name] = name === 'saltG' ? saltG(value) : value;
  }
  return nutrients;
}

/**
 * The weight of one serving of each recipe that has no total weight, by name:
 * that of its ingredients, divided by its servings. (draft — Ivan to confirm)
 * The list of foods has 100 g divided by the servings for such a recipe, which
 * only stands in for a weight. `null` when no ingredient has grams either.
 */
async function readUnweighedRecipes(
  workbook: Workbook,
): Promise<Map<string, number | null>> {
  const rows = await readRows(
    workbook,
    RECIPES_SHEET,
    RECIPE_COLUMNS,
    unreadableSheet(RECIPES_SHEET),
  );
  const recipes = new Map<string, number | null>();
  for (const row of rows) {
    const name = readName(row.name);
    const totalGrams = readNumber(row.totalGrams);
    const servings = readNumber(row.servings);
    const ingredientGrams = gramsOf(readText(row.ingredients) ?? '');
    if (totalGrams === null) {
      recipes.set(
        sameName(name),
        servings && ingredientGrams ? ingredientGrams / servings : null,
      );
    }
  }
  return recipes;
}

/**
 * The grams of a recipe's ingredients, each on a line such as
 * `Red lentils | 200 g | 200 g`. One that ends without grams counts as nothing.
 */
function gramsOf(ingredients: string): number {
  return ingredients.split('\n').reduce((sum, line) => {
    const grams = /\|\s*([\d,]+(?:\.\d+)?)\s*g\s*$/.exec(line)?.[1];
    return sum + Number(grams?.replaceAll(',', '') ?? 0);
  }, 0);
}

/**
 * The cells of each row below the headers, by the names given to the columns.
 *
 * @param optional columns that the sheet may lack; their cells are then left out
 */
async function readRows<Column extends string, Optional extends string = never>(
  workbook: Workbook,
  sheet: string,
  headers: Readonly<Record<Column, string>>,
  unreadable: string,
  optional?: Readonly<Record<Optional, string>>,
): Promise<(Record<Column, Cell> & Partial<Record<Optional, Cell>>)[]> {
  let data: SheetData;
  try {
    data = await readSheetData(workbook, sheet, unreadable);
  } catch (error) {
    throw error instanceof SheetNotFoundError
      ? missingSheetError(sheet, error)
      : error;
  }

  const [headerRow = [], ...rows] = data;
  const named = [
    ...Object.entries<string>(headers),
    ...Object.entries<string>(optional ?? {}).filter(([, header]) =>
      headerRow.includes(header),
    ),
  ];
  const columns = findColumns(
    sheet,
    named.map(([, header]) => header),
    headerRow,
  );
  return rows.map((row, index) => {
    const cells = named.map(([name, header]): [string, Cell] => [
      name,
      {
        value: row[columns[header]],
        // As the spreadsheet counts: from 1, and the headers are row 1.
        place: `Sheet "${sheet}", row ${index + 2}, column "${header}"`,
      },
    ]);
    return Object.fromEntries(cells) as Record<Column, Cell> &
      Partial<Record<Optional, Cell>>;
  });
}

function readName(cell: Cell): string {
  const name = readText(cell);
  if (name === null) {
    throw cellError(cell, 'the name is missing');
  }
  return name;
}

function readText(cell: Cell): string | null {
  const { value } = cell;
  if (value === null || typeof value === 'string') {
    return value;
  }
  throw cellError(cell, `expected a text, found ${found(value)}`);
}

function isComplete<Row extends object>(
  row: Row,
): row is { [Field in keyof Row]: NonNullable<Row[Field]> } {
  return !Object.values(row).includes(null);
}
