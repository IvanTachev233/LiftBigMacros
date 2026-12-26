import { plainToInstance } from 'class-transformer';
import { messagesFor } from '../../test/validation-messages';
import { SaveFoodDto } from './food.dto';
import { NUTRIENT_NAMES } from './nutrients';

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

describe('the nutrients of SaveFoodDto', () => {
  const macros = { grams: 100, kcal: 400, proteinG: 20, fatG: 10, carbsG: 50 };
  const checkNutrients = (nutrients: unknown, changes: object = {}) =>
    checkNutrition({ ...macros, ...changes, nutrients });
  const over = (name: string, value: number, of: string, most: number) =>
    `nutrition.nutrients.${name} is ${value} for ${of}; the most is ${most}`;

  it('are optional, all of them and each', async () => {
    for (const nutrients of [undefined, null, {}, { saltG: null }]) {
      expect(await checkNutrients(nutrients)).toEqual([]);
    }
    for (const name of NUTRIENT_NAMES) {
      expect(await checkNutrients({ [name]: 0 })).toEqual([]);
      expect(await checkNutrients({ [name]: 0.001 })).toEqual([]);
    }
  });

  it('must be an object', async () => {
    for (const nutrients of ['none', 5, true, [], [{ saltG: 1 }]]) {
      expect(await checkNutrients(nutrients)).toEqual([
        'nutrition.nutrients must be an object',
      ]);
    }
  });

  it('refuse a name that is not in the list', async () => {
    for (const name of ['sodiumMg', 'salt', 'SaltG', 'kcal']) {
      expect(await checkNutrients({ saltG: 1, [name]: 1 })).toEqual([
        `nutrition.nutrients.${name} is not one of the nutrients a food can have`,
      ]);
    }
  });

  it('refuse what is not a number with at most three decimal places', async () => {
    for (const value of ['1', 0.0001, 1e-7, true, {}, [1]]) {
      expect(await checkNutrients({ saltG: value })).toEqual([
        'nutrition.nutrients.saltG must be a number with at most 3 decimal places',
      ]);
    }
  });

  it('refuse values below 0', async () => {
    for (const name of NUTRIENT_NAMES) {
      expect(await checkNutrients({ [name]: -0.001 })).toEqual([
        `nutrition.nutrients.${name} must not be below 0`,
      ]);
    }
  });

  it('say everything that is wrong, next to the other values', async () => {
    expect(
      await checkNutrients({ saltG: -1, sodium: 1, ironMg: 'x' }, { kcal: -1 }),
    ).toEqual([
      'nutrition.kcal must not be below 0',
      'nutrition.nutrients.sodium is not one of the nutrients a food can have',
      'nutrition.nutrients.saltG must not be below 0',
      'nutrition.nutrients.ironMg must be a number with at most 3 decimal places',
    ]);
  });

  // The food's weight in the nutrient's own unit, and 0.5 g over it
  it.each([
    { name: 'saltG', grams: 100, most: 100.5 },
    { name: 'waterG', grams: 4.6, most: 5.1 },
    { name: 'fibreG', grams: 32.3, most: 32.8 },
    { name: 'calciumMg', grams: 100, most: 100_500 },
    { name: 'caffeineMg', grams: 0.1, most: 600 },
    { name: 'vitaminDMcg', grams: 100, most: 100_500_000 },
    { name: 'seleniumMcg', grams: 4.6, most: 5_100_000 },
  ])('$name is at most $most for $grams g', async ({ name, grams, most }) => {
    const none = { grams, kcal: 0, proteinG: 0, fatG: 0, carbsG: 0 };
    const more = Number((most + 0.001).toFixed(3));
    expect(await checkNutrients({ [name]: most }, none)).toEqual([]);
    expect(await checkNutrients({ [name]: more }, none)).toEqual([
      over(name, more, `${grams} g`, most),
    ]);
  });

  const PARTS = {
    fat: [
      ...['saturatedFatG', 'monounsaturatedFatG', 'polyunsaturatedFatG'],
      ...['transFatG', 'omega3G', 'omega3AlaG', 'omega3EpaG', 'omega3DhaG'],
      'omega6G',
    ],
    carbs: ['sugarsG', 'starchG'],
    protein: [
      ...['cysteineG', 'histidineG', 'isoleucineG', 'leucineG', 'lysineG'],
      ...['methionineG', 'phenylalanineG', 'threonineG', 'tryptophanG'],
      ...['tyrosineG', 'valineG'],
    ],
  };
  const parts = Object.entries(PARTS).flatMap(([whole, names]) =>
    names.map((name) => ({ name, whole })),
  );

  it.each(parts)(
    '$name is at most the $whole, and 0.5 g over it',
    async ({ name, whole }) => {
      const values = { [`${whole}G`]: 7.3 };
      expect(await checkNutrients({ [name]: 7.8 }, values)).toEqual([]);
      expect(await checkNutrients({ [name]: 7.801 }, values)).toEqual([
        over(name, 7.801, `7.3 g of ${whole}`, 7.8),
      ]);
    },
  );

  it('added sugars are at most the sugars, when those are known', async () => {
    const sugars = { sugarsG: 3.125, addedSugarsG: 3.625 };
    expect(await checkNutrients(sugars)).toEqual([]);
    expect(await checkNutrients({ ...sugars, addedSugarsG: 3.626 })).toEqual([
      over('addedSugarsG', 3.626, '3.125 g of sugars', 3.625),
    ]);
    expect(await checkNutrients({ addedSugarsG: 60 })).toEqual([]);
  });

  it('are the only ones held to a part: fibre can be more than the carbs', async () => {
    const free = NUTRIENT_NAMES.filter(
      (name) => !parts.some((part) => part.name === name),
    );
    expect(free).toHaveLength(51 - 22);
    const none = { proteinG: 0, fatG: 0, carbsG: 0 };
    for (const name of free) {
      expect(await checkNutrients({ [name]: 50 }, none)).toEqual([]);
    }
  });

  it('are not added up: the kinds of fat can come to more than the fat', async () => {
    const fats = {
      saturatedFatG: 6,
      monounsaturatedFatG: 6,
      polyunsaturatedFatG: 6,
    };
    expect(await checkNutrients(fats)).toEqual([]);
  });

  it('say nothing about a limit that is itself refused', async () => {
    const nutrients = { saturatedFatG: 50, sugarsG: 'x', addedSugarsG: 5 };
    expect(await checkNutrients(nutrients, { fatG: 'x' })).toEqual([
      'nutrition.fatG must be a number with at most 1 decimal place',
      'nutrition.nutrients.sugarsG must be a number with at most 3 decimal places',
    ]);
    for (const grams of [0, 5000.1]) {
      expect(await checkNutrients({ saltG: 6000 }, { grams })).toEqual([
        'nutrition.grams must be between 0.1 and 5000',
      ]);
    }
  });
});
