import { SheetNotFoundError, type SheetData } from 'read-excel-file/node';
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

/** The cells of each row below the headers, by the names given to the columns. */
async function readRows<Column extends string>(
  workbook: Workbook,
  sheet: string,
  headers: Readonly<Record<Column, string>>,
  unreadable: string,
): Promise<Record<Column, Cell>[]> {
  let data: SheetData;
  try {
    data = await readSheetData(workbook, sheet, unreadable);
  } catch (error) {
    throw error instanceof SheetNotFoundError
      ? missingSheetError(sheet, error)
      : error;
  }

  const [headerRow = [], ...rows] = data;
  const named = Object.entries<string>(headers);
  const columns = findColumns(sheet, Object.values(headers), headerRow);
  return rows.map((row, index) => {
    const cells = named.map(([name, header]): [string, Cell] => [
      name,
      {
        value: row[columns[header]],
        // As the spreadsheet counts: from 1, and the headers are row 1.
        place: `Sheet "${sheet}", row ${index + 2}, column "${header}"`,
      },
    ]);
    return Object.fromEntries(cells) as Record<Column, Cell>;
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
