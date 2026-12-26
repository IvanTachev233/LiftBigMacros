// Nest loads it in the app; the DTO needs it
import 'reflect-metadata';
import { NUTRIENT_NAMES } from '../foods/nutrients';
import type { ExportFood } from './custom-foods-reader';
import {
  NO_VALUES,
  NO_WEIGHT,
  planFoodImport,
  TWICE,
} from './food-import-plan';

const SERVING = {
  name: 'slice',
  quantity: 1,
  grams: 62.35,
  kcal: 150,
  proteinG: 5,
  fatG: 2,
  carbsG: 28,
  nutrients: {},
  weightFromIngredients: false,
};

const food = (
  name: string,
  serving: Partial<ExportFood['serving']> = {},
): ExportFood => ({ name, serving: { ...SERVING, ...serving } });

const nameOnly = (name: string): ExportFood => ({ name, serving: null });

const plan = (foods: ExportFood[], ...ownNames: string[]) =>
  planFoodImport(foods, ownNames);

describe('planFoodImport', () => {
  it('types a food for the weight of its serving, its only one', () => {
    const { toAdd, alreadyThere, leftOut } = plan([food('corn bread')]);

    expect(toAdd).toEqual([
      {
        exportName: 'corn bread',
        food: {
          name: 'Corn bread',
          nutrition: {
            grams: 62.4,
            kcal: 150,
            proteinG: 5,
            fatG: 2,
            carbsG: 28,
            nutrients: {},
          },
          servings: [{ name: 'slice', grams: 62.4 }],
        },
        weightFromIngredients: false,
      },
    ]);
    expect(alreadyThere).toEqual([]);
    expect(leftOut).toEqual([]);
  });

  it('has the nutrients typed for the same weight, a 0 included', () => {
    const nutrients = { fibreG: 0, saltG: 1.234, vitaminDMcg: 2.5 };

    const [{ food: added }] = plan([food('Corn bread', { nutrients })]).toAdd;

    expect(added.nutrition).toMatchObject({ grams: 62.4, nutrients });
  });

  it('names a serving of several by how many the weight is for', () => {
    const [{ food: added }] = plan([
      food('Corn bread', { quantity: 2, grams: 124.7 }),
    ]).toAdd;

    expect(added.nutrition.grams).toBe(124.7);
    expect(added.servings).toEqual([{ name: '2 slice', grams: 124.7 }]);
  });

  it('says which weights came from the ingredients', () => {
    const { toAdd } = plan([
      food('Corn bread', { weightFromIngredients: true }),
      food('Lentil stew'),
    ]);

    expect(toAdd.map((added) => added.weightFromIngredients)).toEqual([
      true,
      false,
    ]);
  });

  it('leaves out a recipe without any weight', () => {
    const { toAdd, leftOut } = plan([
      food('Corn bread', { grams: null, weightFromIngredients: true }),
    ]);

    expect(toAdd).toEqual([]);
    expect(leftOut).toEqual([{ name: 'Corn bread', reason: NO_WEIGHT }]);
  });

  it('says so when a weight that breaks the limits came from the ingredients', () => {
    const { leftOut } = plan([
      food('Soup', { grams: 40, kcal: 480, weightFromIngredients: true }),
    ]);

    expect(leftOut).toEqual([
      {
        name: 'Soup',
        reason:
          'The number of calories is 480 for 40 g; the most is 405 (weighed by its ingredients)',
      },
    ]);
  });

  it('gives a name in any script a capital first letter', () => {
    const names = plan([food('élan bar'), food('ябълка'), food('7 seeds')]);

    expect(names.toAdd.map((added) => added.food.name)).toEqual([
      'Élan bar',
      'Ябълка',
      '7 seeds',
    ]);
  });

  it('leaves out a food without values', () => {
    const { toAdd, leftOut } = plan([
      nameOnly('oat milk'),
      food('Corn bread'),
      nameOnly('Rye crackers'),
    ]);

    expect(toAdd).toHaveLength(1);
    expect(leftOut).toEqual([
      { name: 'Oat milk', reason: NO_VALUES },
      { name: 'Rye crackers', reason: NO_VALUES },
    ]);
  });

  it.each([
    [
      'too long a name',
      'a'.repeat(101),
      {},
      'The name must be 1 to 100 characters long',
    ],
    [
      'too long a serving name',
      'Soup',
      { name: 'a'.repeat(51) },
      'The name of the serving must be 1 to 50 characters long',
    ],
    [
      'too heavy',
      'Soup',
      { grams: 5000.06 },
      'The weight in grams must be between 0.1 and 5000',
    ],
    [
      'too light',
      'Soup',
      { grams: 0.04 },
      'The weight in grams must be between 0.1 and 5000',
    ],
    [
      'too many calories',
      'Soup',
      { grams: 100, kcal: 1006 },
      'The number of calories is 1006 for 100 g; the most is 1005',
    ],
    [
      'too much of a macro',
      'Soup',
      { grams: 100, proteinG: 101 },
      'The amount of protein is 101 for 100 g; the most is 100.5',
    ],
    [
      'a negative value',
      'Soup',
      { fatG: -1 },
      'The amount of fat must not be below 0',
    ],
    [
      'too many decimals',
      'Soup',
      { carbsG: 1.25 },
      'The amount of carbs must be a number with at most 1 decimal place',
    ],
    [
      'more of a nutrient than it weighs',
      'Soup',
      { nutrients: { saltG: 70 } },
      'The amount of salt (2.5 times its sodium) is 70 for 62.4 g; the most is 62.9',
    ],
    [
      'more of a nutrient than of what it is a part of',
      'Soup',
      { nutrients: { sugarsG: 3, addedSugarsG: 4 } },
      'The amount of added sugars is 4 for 3 g of sugars; the most is 3.5',
    ],
    [
      'more mg of a nutrient than it weighs',
      'Soup',
      { nutrients: { ironMg: 70000 } },
      'The amount of iron in mg is 70000 for 62.4 g; the most is 62900',
    ],
    [
      'a negative nutrient',
      'Soup',
      { nutrients: { vitaminB12Mcg: -1 } },
      'The amount of vitamin B12 in mcg must not be below 0',
    ],
  ])('leaves out a food with %s, and goes on', (_, name, serving, reason) => {
    const { toAdd, leftOut } = plan([food(name, serving), food('Corn bread')]);

    expect(toAdd.map(({ exportName }) => exportName)).toEqual(['Corn bread']);
    expect(leftOut).toEqual([
      { name: name[0].toUpperCase() + name.slice(1), reason },
    ]);
  });

  it.each(NUTRIENT_NAMES)('has words for %s in a reason', (name) => {
    const { leftOut } = plan([food('Soup', { nutrients: { [name]: -1 } })]);

    expect(leftOut[0].reason).toMatch(
      /^The amount of [a-z][A-Za-z0-9 .()-]+ must not be below 0$/,
    );
    expect(leftOut[0].reason).not.toContain(name);
  });

  describe('a name twice in the file', () => {
    it('takes the first of two with values, whatever the capitals', () => {
      const { toAdd, leftOut } = plan([
        food('Corn bread'),
        food('corn Bread', { kcal: 99 }),
      ]);

      expect(toAdd).toHaveLength(1);
      expect(toAdd[0].food.nutrition.kcal).toBe(150);
      expect(leftOut).toEqual([{ name: 'Corn Bread', reason: TWICE }]);
    });

    it('says nothing of a row without values next to one with them', () => {
      const { toAdd, leftOut } = plan([
        nameOnly('Corn bread'),
        food('Corn bread'),
        nameOnly('Corn bread'),
      ]);

      expect(toAdd).toHaveLength(1);
      expect(leftOut).toEqual([]);
    });

    it('lists two rows without values once', () => {
      const { leftOut } = plan([nameOnly('Oat milk'), nameOnly('Oat milk')]);

      expect(leftOut).toEqual([{ name: 'Oat milk', reason: NO_VALUES }]);
    });
  });

  it('takes a letter with its accent apart as the same letter', () => {
    const { alreadyThere } = plan([food('E\u0301lan bar')], '\u00c9lan bar');

    expect(alreadyThere).toHaveLength(1);
  });

  it('adds none that the user has, whatever the capitals and outer spaces', () => {
    const { toAdd, alreadyThere, leftOut } = plan(
      [food('corn bread'), nameOnly('Oat milk'), food('Lentil stew')],
      ' Corn Bread',
      'oat milk ',
    );

    expect(toAdd.map(({ exportName }) => exportName)).toEqual(['Lentil stew']);
    expect(alreadyThere).toEqual(['Corn bread', 'Oat milk']);
    expect(leftOut).toEqual([]);
  });
});
