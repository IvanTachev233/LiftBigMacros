import { plainToInstance } from 'class-transformer';
import { messagesFor } from '../../test/validation-messages';
import { SaveRecipeDto } from './recipe.dto';

const foodId = 'b6f7c1de-0000-4000-8000-000000000001';
const ingredientId = 'b6f7c1de-0000-4000-8000-000000000002';
const recipe = {
  name: 'Porridge',
  servings: 3,
  cookedGrams: 350,
  ingredients: [
    { foodId, grams: 80 },
    { ingredientId, grams: 50 },
  ],
};

const check = (changes: object) =>
  messagesFor(SaveRecipeDto, { ...recipe, ...changes });
const checkIngredient = (ingredient: unknown) =>
  check({ ingredients: [ingredient] });

const ONE_SOURCE =
  'ingredients.0.foodId or ingredientId must be given, not both';

describe('SaveRecipeDto', () => {
  it('accepts a recipe, with a cooked weight or without', async () => {
    expect(await check({})).toEqual([]);
    expect(await check({ cookedGrams: null })).toEqual([]);
    expect(await check({ cookedGrams: undefined })).toEqual([]);
  });

  it('needs a name of 1 to 100 characters, and trims it', async () => {
    expect(await check({ name: 'a'.repeat(100) })).toEqual([]);
    for (const name of ['', '   ', 'a'.repeat(101), 42, null, undefined]) {
      expect(await check({ name })).toEqual([
        'name must be 1 to 100 characters long',
      ]);
    }
    const { name } = plainToInstance(SaveRecipeDto, {
      ...recipe,
      name: ' Porridge ',
    });
    expect(name).toBe('Porridge');
  });

  it('makes 1 to 100 servings', async () => {
    for (const servings of [1, 2.5, 100]) {
      expect(await check({ servings })).toEqual([]);
    }
    for (const servings of [0, 0.9, -3, 100.1]) {
      expect(await check({ servings })).toEqual([
        'servings must be between 1 and 100',
      ]);
    }
    for (const servings of [undefined, null, '3', 2.25]) {
      expect(await check({ servings })).toEqual([
        'servings must be a number with at most 1 decimal place',
      ]);
    }
  });

  it('weighs 0.1 to 50,000 g cooked', async () => {
    for (const cookedGrams of [0.1, 50_000]) {
      expect(await check({ cookedGrams })).toEqual([]);
    }
    for (const cookedGrams of [0, -1, 50_000.1]) {
      expect(await check({ cookedGrams })).toEqual([
        'cookedGrams must be between 0.1 and 50000',
      ]);
    }
    for (const cookedGrams of ['350', 350.25]) {
      expect(await check({ cookedGrams })).toEqual([
        'cookedGrams must be a number with at most 1 decimal place',
      ]);
    }
  });

  it('has 1 to 100 ingredients', async () => {
    const list = (length: number) =>
      Array.from({ length }, () => ({ foodId, grams: 10 }));
    expect(await check({ ingredients: list(1) })).toEqual([]);
    expect(await check({ ingredients: list(100) })).toEqual([]);
    for (const ingredients of [
      [],
      list(101),
      undefined,
      null,
      'Oats',
      5,
      { foodId, grams: 10 },
    ]) {
      expect(await check({ ingredients })).toEqual([
        'ingredients must be a list of 1 to 100',
      ]);
    }
  });

  it('has 0.1 to 10,000 g of each', async () => {
    for (const grams of [0.1, 10_000]) {
      expect(await checkIngredient({ foodId, grams })).toEqual([]);
    }
    for (const grams of [0, -1, 10_000.1]) {
      expect(await checkIngredient({ foodId, grams })).toEqual([
        'ingredients.0.grams must be between 0.1 and 10000',
      ]);
    }
    for (const grams of [undefined, null, '80', 80.25]) {
      expect(await checkIngredient({ foodId, grams })).toEqual([
        'ingredients.0.grams must be a number with at most 1 decimal place',
      ]);
    }
  });

  it('takes each from a food or from the recipe itself, not both', async () => {
    expect(
      await checkIngredient({ foodId, ingredientId: null, grams: 1 }),
    ).toEqual([]);
    for (const source of [{}, { foodId: null }, { foodId, ingredientId }]) {
      expect(await checkIngredient({ ...source, grams: 1 })).toEqual([
        ONE_SOURCE,
      ]);
    }
    for (const field of ['foodId', 'ingredientId']) {
      for (const id of ['oats', 7]) {
        expect(await checkIngredient({ [field]: id, grams: 1 })).toEqual([
          `ingredients.0.${field} must be an id`,
        ]);
      }
    }
  });

  it.each([[null], ['Oats'], [30], [[]], [[{ foodId, grams: 80 }]]])(
    'refuses %j in place of an ingredient',
    async (ingredient) => {
      const messages = await checkIngredient(ingredient);
      expect(messages).toHaveLength(2);
      expect(messages).toEqual(
        expect.arrayContaining([
          ONE_SOURCE,
          'ingredients.0.grams must be a number with at most 1 decimal place',
        ]),
      );
    },
  );
});
