import {
  averagesOf,
  counts,
  valueOfDay,
  type EatenDay,
  type EatenLine,
} from './nutrition-sums';

// Made-up food
const line = (kcal: number, more: Partial<EatenLine> = {}): EatenLine => ({
  kcal,
  proteinG: 10,
  fatG: 5,
  carbsG: 20,
  ...more,
});
const day = (lines: EatenLine[], partlyLogged = false): EatenDay => ({
  date: '2026-03-01',
  partlyLogged,
  lines,
});

describe('The nutrition of a day', () => {
  it('sums what is known, and says of how many foods', () => {
    const eaten = day([
      line(100, { nutrients: { ironMg: 2.1, fibreG: 0 } }),
      line(200, { nutrients: { ironMg: 0.3 } }),
      line(300),
    ]);

    expect(valueOfDay(eaten, 'ironMg')).toEqual({
      amount: 2.4,
      known: 2,
      of: 3,
    });
    // A 0 is known
    expect(valueOfDay(eaten, 'fibreG')).toEqual({ amount: 0, known: 1, of: 3 });
    expect(valueOfDay(eaten, 'kcal')).toEqual({ amount: 600, known: 3, of: 3 });
  });

  it('is short of a macro that a quick add lacks', () => {
    const eaten = day([line(100), line(500, { proteinG: null })]);
    expect(valueOfDay(eaten, 'proteinG')).toEqual({
      amount: 10,
      known: 1,
      of: 2,
    });
  });

  it('adds what a recipe has of a value, but not as all of it', () => {
    const recipe = line(400, {
      nutrients: { ironMg: 3, fibreG: 4 },
      incompleteNutrients: ['ironMg'],
    });
    expect(valueOfDay(day([recipe]), 'ironMg')).toEqual({
      amount: 3,
      known: 0,
      of: 1,
    });
    expect(valueOfDay(day([recipe]), 'fibreG')).toEqual({
      amount: 4,
      known: 1,
      of: 1,
    });
  });
});

describe('The average of several days', () => {
  it('is over the days, and leaves out a value that no food has', () => {
    const values = averagesOf([
      day([line(1000, { nutrients: { ironMg: 5 } }), line(1000)]),
      day([line(3000, { nutrients: { ironMg: 10 } })]),
    ]);

    expect(values.kcal).toEqual({ amount: 2500, known: 3, of: 3 });
    expect(values.ironMg).toEqual({ amount: 7.5, known: 2, of: 3 });
    expect(values).not.toHaveProperty('zincMg');
  });

  it('asks an imported total for calories and macros only', () => {
    const imported = line(2000, { imported: true, carbsG: null });
    const values = averagesOf([
      day([imported]),
      day([line(1000, { nutrients: { ironMg: 8 } })]),
    ]);

    expect(values.kcal).toEqual({ amount: 1500, known: 2, of: 2 });
    // Unknown on one of the two days
    expect(values.carbsG).toEqual({ amount: 10, known: 1, of: 2 });
    // Not halved by a day that can't say
    expect(values.ironMg).toEqual({ amount: 8, known: 1, of: 1 });
  });

  it('is of nothing without a day', () => {
    expect(averagesOf([])).toEqual({});
  });
});

describe('A day that counts', () => {
  it.each([
    [day([line(100)]), true],
    [day([line(100)], true), false],
    [day([line(0)]), false],
    [day([]), false],
  ])('has calories and no mark: %j', (eaten, expected) => {
    expect(counts(eaten)).toBe(expected);
  });
});
