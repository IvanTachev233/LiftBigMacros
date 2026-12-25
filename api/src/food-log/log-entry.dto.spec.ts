import { plainToInstance } from 'class-transformer';
import { messagesFor } from '../../test/validation-messages';
import {
  ChangeEntryDto,
  LogFoodDto,
  LogQuickAddDto,
  LogRecipeDto,
  PartlyLoggedDto,
} from './log-entry.dto';

const when = { date: '2026-03-01', time: '08:30' };
const foodId = 'b6f7c1de-0000-4000-8000-000000000001';
const servingId = 'b6f7c1de-0000-4000-8000-000000000002';
const recipeId = 'b6f7c1de-0000-4000-8000-000000000003';

const AMOUNT = 'Give either grams, or servingId with servingCount';
const DATE =
  'date must be a real date between 1900 and 2199, written as YYYY-MM-DD';
const TIME = 'time must be a time of day from 00:00 to 23:59, written as HH:MM';

describe('the day and time of an entry', () => {
  const check = (changes: object) =>
    messagesFor(LogQuickAddDto, { ...when, kcal: 250, ...changes });

  it.each(['00:00', '08:30', '23:59'])('accepts %s', async (time) => {
    expect(await check({ time })).toEqual([]);
  });

  it.each(['24:00', '12:60', '8:30', '08:30:00', '8.30 am', '', 830, null])(
    'refuses %p as a time',
    async (time) => {
      expect(await check({ time })).toEqual([TIME]);
    },
  );

  it('needs both', async () => {
    expect(await check({ time: undefined })).toEqual([TIME]);
    expect(await check({ date: undefined })).toEqual([DATE]);
    expect(await check({ date: '2026-02-30' })).toEqual([DATE]);
  });
});

describe('LogFoodDto', () => {
  const check = (amount: object) =>
    messagesFor(LogFoodDto, { ...when, foodId, ...amount });

  it('takes grams, or a serving and how many', async () => {
    expect(await check({ grams: 0.1 })).toEqual([]);
    expect(await check({ grams: 10_000 })).toEqual([]);
    expect(await check({ servingId, servingCount: 0.01 })).toEqual([]);
    expect(await check({ servingId, servingCount: 100 })).toEqual([]);
  });

  it('refuses no amount, half of one, and both', async () => {
    for (const amount of [
      {},
      { servingId },
      { servingCount: 2 },
      { grams: 30, servingId, servingCount: 1 },
      { grams: 30, servingCount: 1 },
    ]) {
      expect(await check(amount)).toEqual([AMOUNT]);
    }
  });

  it('refuses amounts outside the limits', async () => {
    for (const grams of [0, -5, 10_000.1]) {
      expect(await check({ grams })).toEqual([
        'grams must be between 0.1 and 10000',
      ]);
    }
    expect(await check({ grams: 1.25 })).toEqual([
      'grams must be a number with at most 1 decimal place',
    ]);
    for (const servingCount of [0, -1, 100.01]) {
      expect(await check({ servingId, servingCount })).toEqual([
        'servingCount must be between 0.01 and 100',
      ]);
    }
    expect(await check({ servingId, servingCount: 0.333 })).toEqual([
      'servingCount must be a number with at most 2 decimal places',
    ]);
  });

  it('refuses ids that are not ids', async () => {
    expect(await check({ foodId: 'oats', grams: 30 })).toEqual([
      'foodId must be an id',
    ]);
    expect(await check({ servingId: 7, servingCount: 1 })).toEqual([
      'servingId must be an id',
    ]);
  });
});

describe('LogRecipeDto', () => {
  const check = (changes: object) =>
    messagesFor(LogRecipeDto, { ...when, recipeId, ...changes });

  it('takes a number of servings, or grams', async () => {
    for (const amount of [
      { servingCount: 0.01 },
      { servingCount: 100 },
      { grams: 0.1 },
      { grams: 10_000, servingCount: null },
    ]) {
      expect(await check(amount)).toEqual([]);
    }
  });

  it('refuses no amount and both', async () => {
    for (const amount of [{}, { grams: 200, servingCount: 2 }]) {
      expect(await check(amount)).toEqual([
        'servingCount or grams must be given, not both',
      ]);
    }
  });

  it.each<[object, string]>([
    [{ servingCount: 0 }, 'servingCount must be between 0.01 and 100'],
    [{ servingCount: 100.01 }, 'servingCount must be between 0.01 and 100'],
    [
      { servingCount: 0.333 },
      'servingCount must be a number with at most 2 decimal places',
    ],
    [{ grams: 0 }, 'grams must be between 0.1 and 10000'],
    [{ grams: 10_000.1 }, 'grams must be between 0.1 and 10000'],
    [{ grams: 1.25 }, 'grams must be a number with at most 1 decimal place'],
    [{ grams: 5, recipeId: 'porridge' }, 'recipeId must be an id'],
    [{ grams: 5, date: '2026-02-30' }, DATE],
    [{ grams: 5, time: '24:00' }, TIME],
  ])('refuses %j', async (changes, message) => {
    expect(await check(changes)).toEqual([message]);
  });
});

describe('LogQuickAddDto', () => {
  const check = (values: object) =>
    messagesFor(LogQuickAddDto, { ...when, ...values });

  it('needs only calories', async () => {
    expect(await check({ kcal: 250 })).toEqual([]);
    expect(await check({ kcal: 0 })).toEqual([]);
    expect(await check({ kcal: 250, name: null, proteinG: null })).toEqual([]);
    expect(await check({ proteinG: 20 })).toEqual([
      'kcal must be a number with at most 1 decimal place',
    ]);
  });

  it('takes up to 10,000 kcal and 1,000 g of a macro', async () => {
    const most = { kcal: 10_000, proteinG: 1000, fatG: 1000, carbsG: 1000 };
    expect(await check(most)).toEqual([]);
    for (const kcal of [-1, 10_000.1]) {
      expect(await check({ kcal })).toEqual([
        'kcal must be between 0 and 10000',
      ]);
    }
    for (const field of ['proteinG', 'fatG', 'carbsG']) {
      expect(await check({ kcal: 1, [field]: 1000.1 })).toEqual([
        `${field} must be between 0 and 1000`,
      ]);
      expect(await check({ kcal: 1, [field]: '5' })).toEqual([
        `${field} must be a number with at most 1 decimal place`,
      ]);
    }
  });

  it('takes a name of up to 100 characters, an empty one being none', async () => {
    expect(await check({ kcal: 1, name: 'a'.repeat(100) })).toEqual([]);
    expect(await check({ kcal: 1, name: 'a'.repeat(101) })).toEqual([
      'name must be 1 to 100 characters long',
    ]);
    const nameOf = (name: string) =>
      plainToInstance(LogQuickAddDto, { ...when, kcal: 1, name }).name;
    expect(nameOf(' Pub lunch ')).toBe('Pub lunch');
    expect(nameOf('  ')).toBeNull();
  });

  it.each([0, false, 42, ['Shake']])('refuses %j as a name', async (name) => {
    expect(await check({ kcal: 1, name })).toEqual([
      'name must be 1 to 100 characters long',
    ]);
  });
});

describe('ChangeEntryDto', () => {
  it('takes a time, one kind of amount, or both together', async () => {
    for (const change of [
      {},
      { time: '09:00' },
      { grams: 45 },
      { time: '09:00', servingCount: 2 },
      { quickAdd: { kcal: 300 } },
    ]) {
      expect(await messagesFor(ChangeEntryDto, change)).toEqual([]);
    }
  });

  it('refuses two kinds of amount at once', async () => {
    for (const change of [
      { grams: 45, servingCount: 2 },
      { grams: 45, quickAdd: { kcal: 300 } },
      { servingCount: 2, quickAdd: { kcal: 300 } },
    ]) {
      expect(await messagesFor(ChangeEntryDto, change)).toEqual([
        'Change only one of grams, servingCount and quickAdd',
      ]);
    }
  });

  it.each<[object, string]>([
    [{ time: null }, TIME],
    [{ time: '25:00' }, TIME],
    [{ grams: null }, 'grams must be a number with at most 1 decimal place'],
    [{ grams: 0 }, 'grams must be between 0.1 and 10000'],
    [{ servingCount: 0 }, 'servingCount must be between 0.01 and 100'],
    [{ quickAdd: null }, 'quickAdd must be an object'],
    [{ quickAdd: 'Shake' }, 'quickAdd must be an object'],
    [{ quickAdd: [{ kcal: 300 }] }, 'quickAdd must be an object'],
    [{ quickAdd: [5] }, 'quickAdd must be an object'],
    [{ quickAdd: { kcal: -1 } }, 'quickAdd.kcal must be between 0 and 10000'],
    [
      { quickAdd: {} },
      'quickAdd.kcal must be a number with at most 1 decimal place',
    ],
  ])('refuses %j', async (change, message) => {
    expect(await messagesFor(ChangeEntryDto, change)).toEqual([message]);
  });
});

describe('PartlyLoggedDto', () => {
  it('takes true or false only', async () => {
    const check = (partlyLogged: unknown) =>
      messagesFor(PartlyLoggedDto, { partlyLogged });
    expect(await check(true)).toEqual([]);
    expect(await check(false)).toEqual([]);
    for (const value of ['true', 1, null, undefined]) {
      expect(await check(value)).toEqual([
        'partlyLogged must be true or false',
      ]);
    }
  });
});
