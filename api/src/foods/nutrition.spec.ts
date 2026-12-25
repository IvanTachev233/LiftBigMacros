import {
  sumOf,
  valuesForGrams,
  valuesOfPart,
  valuesPer100g,
} from './nutrition';

describe('valuesPer100g and valuesForGrams', () => {
  it('keep what was typed per 100 g as it is', () => {
    const typed = { kcal: 389, proteinG: 16.9, fatG: 6.9, carbsG: 66.3 };
    expect(valuesPer100g(typed, 100)).toEqual(typed);
    expect(valuesForGrams(typed, 100)).toEqual(typed);
  });

  it('turn a serving into 100 g, to six decimal places', () => {
    const typed = { kcal: 113, proteinG: 9.3, fatG: 0, carbsG: 12.1 };
    expect(valuesPer100g(typed, 30)).toEqual({
      kcal: 376.666667,
      proteinG: 31,
      fatG: 0,
      carbsG: 40.333333,
    });
  });

  // The largest serving is the hardest: it multiplies the rounding of the
  // stored value the most
  it.each([0.1, 0.7, 3, 7, 28, 30, 33.3, 112.5, 333, 4999.9, 5000])(
    'give back every value typed for a serving of %d g',
    (grams) => {
      const changed: number[] = [];
      for (let tenths = 0; tenths <= 10_000; tenths++) {
        const typed = tenths / 10;
        const all = {
          kcal: typed,
          proteinG: typed,
          fatG: typed,
          carbsG: typed,
        };
        const back = valuesForGrams(valuesPer100g(all, grams), grams);
        if (Object.values(back).some((value) => value !== typed)) {
          changed.push(typed);
        }
      }
      expect(changed).toEqual([]);
    },
  );

  it('round an amount to one decimal place, a half upwards', () => {
    const per100g = { kcal: 50, proteinG: 1.15, fatG: 2.24, carbsG: 0.05 };
    expect(valuesForGrams(per100g, 100)).toEqual({
      kcal: 50,
      proteinG: 1.2,
      fatG: 2.2,
      carbsG: 0.1,
    });
  });
});

describe('valuesOfPart', () => {
  const whole = { kcal: 497.8, proteinG: 27, fatG: 11.1, carbsG: 68.9 };

  it('takes a part of the whole, rounded once', () => {
    // Twice a third rounded first would be 331.8 and 46
    expect(valuesOfPart(whole, 2, 3)).toEqual({
      kcal: 331.9,
      proteinG: 18,
      fatG: 7.4,
      carbsG: 45.9,
    });
    // 5.55 and 34.45: halves upwards
    expect(valuesOfPart(whole, 1.5, 3)).toEqual({
      kcal: 248.9,
      proteinG: 13.5,
      fatG: 5.6,
      carbsG: 34.5,
    });
  });

  it.each([1, 3, 7, 99.9, 350, 49_999.9])(
    'gives back the whole for %d of as many',
    (all) => {
      expect(valuesOfPart(whole, all, all)).toEqual(whole);
    },
  );
});

describe('sumOf', () => {
  it('adds without the noise of adding decimals', () => {
    const entry = { kcal: 0.1, proteinG: 0.1, fatG: 0.2, carbsG: 1.1 };
    expect(sumOf([entry, entry, entry])).toEqual({
      kcal: 0.3,
      proteinG: 0.3,
      fatG: 0.6,
      carbsG: 3.3,
    });
  });

  it('counts a value that was not given as nothing', () => {
    expect(
      sumOf([
        { kcal: 250, proteinG: null, fatG: null, carbsG: null },
        { kcal: 100, proteinG: 20, fatG: null, carbsG: 5 },
      ]),
    ).toEqual({ kcal: 350, proteinG: 20, fatG: 0, carbsG: 5 });
  });

  it('is zero without entries', () => {
    expect(sumOf([])).toEqual({ kcal: 0, proteinG: 0, fatG: 0, carbsG: 0 });
  });
});
