import { NUTRIENT_NAMES, NUTRIENTS } from '../foods/nutrients';
import { NUTRIENT_HEADERS, readCustomFoods } from './custom-foods-reader';
import { ExportLayoutError } from './export-reader';
import {
  buildCustomFoods,
  buildExport,
  buildFullExport,
  CUSTOM_FOODS_COLUMNS,
  RECIPES_COLUMNS,
} from './testing/export-fixture';

/** A made-up food with a different number in every column. */
const STEW = {
  'Food Name': 'Lentil stew',
  'Serving Size': 'portion',
  'Serving Qty': 1,
  'Serving Weight (g)': 412.35,
  'Calories (kcal)': 480,
  'Fat (g)': 11,
  'Carbs (g)': 62,
  'Protein (g)': 27,
  'Fiber (g)': 14.5,
};

const STEW_SERVING = {
  name: 'portion',
  quantity: 1,
  grams: 412.35,
  kcal: 480,
  fatG: 11,
  carbsG: 62,
  proteinG: 27,
  nutrients: { fibreG: 14.5 },
  weightFromIngredients: false,
};

/** The stew as a recipe of 8 servings that was never weighed. */
const STEW_RECIPE = {
  'Recipe Name': 'Lentil stew',
  'Total Weight (g)': null,
  'Serving Qty': 8,
  Ingredients: [
    'Red lentils | 200 g | 200 g',
    'Carrots | 2 medium | 122.5 g',
    'Stock | 500 ml',
    'Bay leaf | 1 portion |',
  ].join('\n'),
  Notes: 'Freezes well | 999 g',
};

const RECIPE_COLUMNS = RECIPES_COLUMNS.slice(0, 4);

const NEEDED_COLUMNS = CUSTOM_FOODS_COLUMNS.slice(0, 8);
const NUTRIENT_COLUMNS = CUSTOM_FOODS_COLUMNS.slice(8);

/** The message for a file that must not read. */
async function refused(file: Buffer): Promise<string> {
  const outcome: unknown = await readCustomFoods(file).catch(
    (error: unknown) => error,
  );
  expect(outcome).toBeInstanceOf(ExportLayoutError);
  return (outcome as ExportLayoutError).message;
}

describe('readCustomFoods', () => {
  it('reads every row in the order of the file, with values or only a name', async () => {
    const foods = await readCustomFoods(
      buildCustomFoods([
        { 'Food Name': 'Rye crackers' },
        STEW,
        { 'Food Name': 'Oat milk' },
      ]),
    );

    expect(foods).toEqual([
      { name: 'Rye crackers', serving: null },
      { name: 'Lentil stew', serving: STEW_SERVING },
      { name: 'Oat milk', serving: null },
    ]);
  });

  it('finds the columns by header when they are reordered', async () => {
    const foods = await readCustomFoods(
      buildCustomFoods([STEW], {
        columns: CUSTOM_FOODS_COLUMNS.toReversed(),
      }),
    );

    expect(foods).toEqual([{ name: 'Lentil stew', serving: STEW_SERVING }]);
  });

  it('keeps a 0 as a value', async () => {
    const [food] = await readCustomFoods(
      buildCustomFoods([{ ...STEW, 'Fat (g)': 0 }]),
    );

    expect(food.serving).toEqual({ ...STEW_SERVING, fatG: 0 });
  });

  it.each(NEEDED_COLUMNS.slice(1))(
    'reads a food without its %s as one without values',
    async (column) => {
      const foods = await readCustomFoods(
        buildCustomFoods([{ ...STEW, [column]: null }]),
      );

      expect(foods).toEqual([{ name: 'Lentil stew', serving: null }]);
    },
  );

  it('reads a sheet with headers and no foods as no foods', async () => {
    expect(await readCustomFoods(buildCustomFoods([]))).toEqual([]);
  });

  describe('the nutrients', () => {
    const nutrientsOf = async (
      cells: object,
      columns: readonly string[] = CUSTOM_FOODS_COLUMNS,
    ) => {
      const [{ serving }] = await readCustomFoods(
        buildCustomFoods([{ ...STEW, 'Fiber (g)': null, ...cells }], {
          columns,
        }),
      );
      return serving?.nutrients;
    };

    it('are each read from their own column', async () => {
      // 1, 2, 3 and so on, in the order of the columns
      const cells = Object.fromEntries(
        NUTRIENT_COLUMNS.map((column, i) => [column, i + 1]),
      );

      expect(await nutrientsOf(cells)).toEqual({
        alcoholG: 1,
        vitaminB12Mcg: 2,
        vitaminB1Mg: 3,
        vitaminB2Mg: 4,
        vitaminB3Mg: 5,
        vitaminB5Mg: 6,
        vitaminB6Mg: 7,
        caffeineMg: 8,
        calciumMg: 9,
        cholesterolMg: 10,
        cholineMg: 11,
        copperMg: 12,
        cysteineG: 13,
        monounsaturatedFatG: 14,
        polyunsaturatedFatG: 15,
        saturatedFatG: 16,
        transFatG: 17,
        fibreG: 18,
        folateMcg: 19,
        histidineG: 20,
        ironMg: 21,
        isoleucineG: 22,
        leucineG: 23,
        lysineG: 24,
        magnesiumMg: 25,
        manganeseMg: 26,
        methionineG: 27,
        omega3AlaG: 28,
        omega3DhaG: 29,
        omega3EpaG: 30,
        omega3G: 31,
        omega6G: 32,
        phenylalanineG: 33,
        phosphorusMg: 34,
        potassiumMg: 35,
        seleniumMcg: 36,
        // 37 mg of sodium
        saltG: 0.093,
        starchG: 38,
        sugarsG: 39,
        addedSugarsG: 40,
        threonineG: 41,
        tryptophanG: 42,
        tyrosineG: 43,
        valineG: 44,
        vitaminAMcg: 45,
        vitaminCMg: 46,
        vitaminDMcg: 47,
        vitaminEMg: 48,
        vitaminKMcg: 49,
        waterG: 50,
        zincMg: 51,
      });
    });

    it.each(NUTRIENT_NAMES)('have %s in the unit of its column', (name) => {
      const unit = /\((\w+)\)$/.exec(NUTRIENT_HEADERS[name])?.[1];

      expect(unit).toBe(name === 'saltG' ? 'mg' : NUTRIENTS[name].unit);
    });

    it('leave out an empty cell and keep a 0', async () => {
      expect(
        await nutrientsOf({ 'Fiber (g)': 0, 'Sodium (mg)': 0, 'Iron (mg)': 1 }),
      ).toEqual({ fibreG: 0, saltG: 0, ironMg: 1 });
      expect(await nutrientsOf({})).toEqual({});
    });

    it.each([
      [400, 1],
      [1234.5, 3.086],
      [0.2, 0.001],
    ])('have %d mg of sodium as %d g of salt', async (sodium, saltG) => {
      expect(await nutrientsOf({ 'Sodium (mg)': sodium })).toEqual({ saltG });
    });

    it('are unknown where the file has no column for them', async () => {
      const cells = { 'Fiber (g)': 3, 'Iron (mg)': 1 };

      expect(await nutrientsOf(cells, NEEDED_COLUMNS)).toEqual({});
      expect(
        await nutrientsOf(cells, [...NEEDED_COLUMNS, 'Iron (mg)']),
      ).toEqual({ ironMg: 1 });
    });

    it('have a wrong cell and a column that is there twice named', async () => {
      expect(
        await refused(buildCustomFoods([{ ...STEW, 'Iron (mg)': 'some' }])),
      ).toBe(
        'Sheet "Custom Foods", row 2, column "Iron (mg)": expected a number, found "some".',
      );
      expect(
        await refused(
          buildCustomFoods([STEW], {
            columns: [...CUSTOM_FOODS_COLUMNS, 'Iron (mg)'],
          }),
        ),
      ).toBe('More than once in the "Custom Foods" sheet: column "Iron (mg)".');
    });
  });

  describe('the weight of a recipe', () => {
    const servingOf = async (recipe: object, food: object = {}) => {
      const [{ serving }] = await readCustomFoods(
        buildCustomFoods([{ ...STEW, 'Serving Weight (g)': 12.5, ...food }], {
          recipes: [
            { ...STEW_RECIPE, 'Recipe Name': 'Rice pudding' },
            { ...STEW_RECIPE, ...recipe },
          ],
        }),
      );
      return serving;
    };

    it('is that of its ingredients by serving when it was never weighed', async () => {
      // 322.5 g of ingredients for 8; the 12.5 g only stand in for a weight
      expect(await servingOf({})).toEqual({
        ...STEW_SERVING,
        grams: 40.3125,
        weightFromIngredients: true,
      });
    });

    it('is found whatever the capitals of its name', async () => {
      const serving = await servingOf({ 'Recipe Name': 'LENTIL stew' });

      expect(serving?.grams).toBe(40.3125);
    });

    it('is for as many servings as the values are', async () => {
      const serving = await servingOf({}, { 'Serving Qty': 2 });

      expect(serving).toMatchObject({ quantity: 2, grams: 80.625 });
    });

    it('is as the export has it when the recipe was weighed', async () => {
      expect(await servingOf({ 'Total Weight (g)': 100 })).toEqual({
        ...STEW_SERVING,
        grams: 12.5,
      });
    });

    it('is as the export has it for a food that is no recipe', async () => {
      expect(await servingOf({ 'Recipe Name': 'Bean stew' })).toEqual({
        ...STEW_SERVING,
        grams: 12.5,
      });
    });

    it.each([
      ['Rice | 1,200.5 g | 1,200.5 g', 1200.5],
      ['Rice | 1 | cup | 80 g', 80],
      ['Rice | 80 g\r\nMilk | 0.5 l | 515 g ', 595],
      ['Cream 30 g | 1 large egg\nRice | 80 g | 80 g', 80],
    ])('reads the grams of %j', async (ingredients, grams) => {
      const serving = await servingOf({
        Ingredients: ingredients,
        'Serving Qty': 1,
      });

      expect(serving?.grams).toBe(grams);
    });

    it.each([
      { Ingredients: 'Stock | 500 ml\nBay leaf | 1 portion' },
      { Ingredients: 'Bay leaf | 1 portion | 0 g' },
      { Ingredients: null },
      { 'Serving Qty': null },
      { 'Serving Qty': 0 },
    ])('is missing with %j', async (cells) => {
      expect(await servingOf(cells)).toEqual({
        ...STEW_SERVING,
        grams: null,
        weightFromIngredients: true,
      });
    });
  });

  describe('a wrong layout', () => {
    it('names the missing sheet and the sheets found', async () => {
      expect(await refused(buildExport({ rows: [] }))).toBe(
        'The file has no "Custom Foods" sheet. Sheets found: "Quick Export", "Food Log".',
      );
      expect(await refused(buildFullExport({}))).toContain(
        'The file has no "Custom Foods" sheet. Sheets found: "Steps", ',
      );
    });

    it.each(NEEDED_COLUMNS)('names the missing column %s', async (column) => {
      const columns = CUSTOM_FOODS_COLUMNS.filter((name) => name !== column);

      expect(await refused(buildCustomFoods([STEW], { columns }))).toBe(
        `Missing from the "Custom Foods" sheet: column "${column}".`,
      );
    });

    it('names the missing sheet of recipes', async () => {
      const file = buildCustomFoods([STEW], { recipesSheet: false });

      expect(await refused(file)).toBe(
        'The file has no "Recipes" sheet. Sheets found: "Steps", "Custom Foods".',
      );
    });

    it.each(RECIPE_COLUMNS)(
      'names the missing column %s of the recipes',
      async (column) => {
        const recipeColumns = RECIPES_COLUMNS.filter((name) => name !== column);

        expect(await refused(buildCustomFoods([], { recipeColumns }))).toBe(
          `Missing from the "Recipes" sheet: column "${column}".`,
        );
      },
    );

    it('names the row and column of a wrong cell of the recipes', async () => {
      const recipes = [{ ...STEW_RECIPE, 'Total Weight (g)': 'heavy' }];

      expect(await refused(buildCustomFoods([STEW], { recipes }))).toBe(
        'Sheet "Recipes", row 2, column "Total Weight (g)": expected a number, found "heavy".',
      );
    });

    it('names a column that is there twice', async () => {
      const columns = [...CUSTOM_FOODS_COLUMNS, 'Fat (g)'];

      expect(await refused(buildCustomFoods([STEW], { columns }))).toBe(
        'More than once in the "Custom Foods" sheet: column "Fat (g)".',
      );
    });

    it('names the row and column of a cell with the wrong kind of value', async () => {
      const place = 'Sheet "Custom Foods", row 3, column';
      const message = (cells: object) =>
        refused(buildCustomFoods([STEW, { ...STEW, ...cells }]));

      expect(await message({ 'Calories (kcal)': 'many' })).toBe(
        `${place} "Calories (kcal)": expected a number, found "many".`,
      );
      expect(await message({ 'Serving Size': 3 })).toBe(
        `${place} "Serving Size": expected a text, found 3.`,
      );
      expect(await message({ 'Food Name': null })).toBe(
        `${place} "Food Name": the name is missing.`,
      );
    });

    it('says when the file is not a workbook, or a broken one', async () => {
      expect(await refused(Buffer.from('not a workbook'))).toBe(
        'The file is not a readable .xlsx workbook.',
      );
      const broken = buildCustomFoods([STEW], {
        truncated: 'xl/worksheets/sheet2.xml',
      });
      expect(await refused(broken)).toBe(
        'The file is not a readable .xlsx workbook.',
      );
      const brokenRecipes = buildCustomFoods([STEW], {
        truncated: 'xl/worksheets/sheet3.xml',
      });
      expect(await refused(brokenRecipes)).toBe(
        'The file\'s "Recipes" sheet is not readable.',
      );
    });
  });
});
