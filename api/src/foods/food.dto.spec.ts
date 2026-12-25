import { plainToInstance } from 'class-transformer';
import { messagesFor } from '../../test/validation-messages';
import { SaveFoodDto } from './food.dto';

const nutrition = {
  grams: 30,
  kcal: 113,
  proteinG: 9.3,
  fatG: 0.4,
  carbsG: 12,
};
const food = {
  name: 'Oat bar',
  nutrition,
  servings: [{ name: 'Bar', grams: 30 }],
};

const check = (changes: object) =>
  messagesFor(SaveFoodDto, { ...food, ...changes });
const checkNutrition = (changes: object) =>
  check({ nutrition: { ...nutrition, ...changes } });
const checkServing = (changes: object) =>
  check({ servings: [{ name: 'Bar', grams: 30, ...changes }] });

describe('SaveFoodDto', () => {
  it('accepts a food, with servings or without', async () => {
    expect(await check({})).toEqual([]);
    expect(await check({ servings: [] })).toEqual([]);
    expect(await check({ servings: undefined })).toEqual([]);
  });

  it('trims names', () => {
    const { name, servings } = plainToInstance(SaveFoodDto, {
      ...food,
      name: '  Oat bar ',
      servings: [{ name: ' Bar ', grams: 30 }],
    });
    expect([name, servings?.[0].name]).toEqual(['Oat bar', 'Bar']);
  });

  it('needs a name of 1 to 100 characters', async () => {
    const message = ['name must be 1 to 100 characters long'];
    expect(await check({ name: 'a'.repeat(100) })).toEqual([]);
    for (const name of ['', '   ', 'a'.repeat(101), 42, null, undefined]) {
      expect(await check({ name })).toEqual(message);
    }
  });

  it('needs the values, all four and the grams they are for', async () => {
    for (const value of [undefined, null, 'none', [nutrition], [5], [[]]]) {
      expect(await check({ nutrition: value })).toEqual([
        'nutrition must be an object',
      ]);
    }
    for (const field of ['grams', 'kcal', 'proteinG', 'fatG', 'carbsG']) {
      for (const value of [undefined, null, '12', 1.25]) {
        expect(await checkNutrition({ [field]: value })).toEqual([
          `nutrition.${field} must be a number with at most 1 decimal place`,
        ]);
      }
    }
  });

  it('takes values for 0.1 to 5,000 g', async () => {
    const zeros = { kcal: 0, proteinG: 0, fatG: 0, carbsG: 0 };
    expect(await checkNutrition({ ...zeros, grams: 0.1 })).toEqual([]);
    expect(await checkNutrition({ grams: 5000 })).toEqual([]);
    for (const grams of [0, -30, 5000.1]) {
      expect(await checkNutrition({ ...zeros, grams })).toEqual([
        'nutrition.grams must be between 0.1 and 5000',
      ]);
    }
    // Nothing about the values, as the weight they are for is refused
    expect(await checkNutrition({ grams: 5000.1, kcal: 60_000 })).toEqual([
      'nutrition.grams must be between 0.1 and 5000',
    ]);
  });

  // 1,000 kcal and 100 g of a macro per 100 g, and 5 kcal or 0.5 g over that
  it.each([
    { grams: 0.1, mostKcal: 6, mostMacro: 0.6 },
    { grams: 4.6, mostKcal: 51, mostMacro: 5.1 },
    // Where 1000 * 32.3 / 100 + 5 is not quite 328
    { grams: 32.3, mostKcal: 328, mostMacro: 32.8 },
    { grams: 100, mostKcal: 1005, mostMacro: 100.5 },
    { grams: 5000, mostKcal: 50_005, mostMacro: 5000.5 },
  ])(
    'takes up to $mostKcal kcal and $mostMacro g of each macro for $grams g',
    async ({ grams, mostKcal, mostMacro }) => {
      const most = {
        kcal: mostKcal,
        proteinG: mostMacro,
        fatG: mostMacro,
        carbsG: mostMacro,
      };
      expect(await checkNutrition({ grams, ...most })).toEqual([]);
      for (const [field, value] of Object.entries(most)) {
        const over = Number((value + 0.1).toFixed(1));
        expect(await checkNutrition({ grams, ...most, [field]: over })).toEqual(
          [
            `nutrition.${field} is ${over} for ${grams} g; the most is ${value}`,
          ],
        );
      }
    },
  );

  it('refuses values below 0', async () => {
    for (const field of ['kcal', 'proteinG', 'fatG', 'carbsG']) {
      expect(await checkNutrition({ [field]: -0.1 })).toEqual([
        `nutrition.${field} must not be below 0`,
      ]);
    }
  });

  // These would break the check or the database, not fail it
  it('refuses a tiny number and a zero byte', async () => {
    expect(await checkNutrition({ kcal: 1e-7 })).toEqual([
      'nutrition.kcal must be a number with at most 1 decimal place',
    ]);
    expect(await check({ name: 'Oat\0bar' })).toEqual([
      'name must be 1 to 100 characters long',
    ]);
  });

  it.each([
    ['null', null],
    ['text', 'Bar'],
    ['a number', 30],
    ['an empty list', []],
    ['a list with a serving in it', [{ name: 'Bar', grams: 30 }]],
  ])('refuses %s in place of a serving', async (_, serving) => {
    const servings = [{ name: 'Box', grams: 180 }, serving];
    expect(await check({ servings })).toEqual([
      'servings.1.name must be 1 to 50 characters long',
      'servings.1.grams must be a number with at most 1 decimal place',
    ]);
  });

  it('refuses servings that are not a list', async () => {
    for (const servings of ['Bar', 5, { name: 'Bar', grams: 30 }]) {
      expect(await check({ servings })).toEqual([
        'servings must be a list of at most 20',
      ]);
    }
  });

  it('needs each serving to have a name and a weight', async () => {
    expect(await checkServing({ name: 'a'.repeat(50), grams: 5000 })).toEqual(
      [],
    );
    for (const name of ['', ' ', 'a'.repeat(51), null]) {
      expect(await checkServing({ name })).toEqual([
        'servings.0.name must be 1 to 50 characters long',
      ]);
    }
    expect(await checkServing({ grams: 0 })).toEqual([
      'servings.0.grams must be between 0.1 and 5000',
    ]);
    expect(await checkServing({ grams: '30' })).toEqual([
      'servings.0.grams must be a number with at most 1 decimal place',
    ]);
  });

  it('takes up to 20 servings, each with its own name', async () => {
    const servings = Array.from({ length: 21 }, (_, i) => ({
      name: `Size ${i}`,
      grams: 10,
    }));
    expect(await check({ servings: servings.slice(1) })).toEqual([]);
    expect(await check({ servings })).toEqual([
      'servings must be a list of at most 20',
    ]);
    const twice = [
      { name: 'Slice', grams: 30 },
      { name: ' slice', grams: 40 },
    ];
    expect(await check({ servings: twice })).toEqual([
      'servings must each have their own name',
    ]);
  });
});
