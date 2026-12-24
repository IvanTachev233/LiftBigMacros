import {
  ActivityLevel,
  ageInYearOf,
  Sex,
  startingExpenditure,
  type StartingInput,
} from './starting-expenditure';

// Made up. At rest: 1,000 + 1,125 − 130 + 5 = 2,000 kcal
const MAN: StartingInput = {
  sex: Sex.MALE,
  age: 26,
  heightCm: 180,
  activityLevel: ActivityLevel.MOSTLY_SITTING,
  weightKg: 100,
};

describe('startingExpenditure', () => {
  it("gives the spec's example: 1,780 kcal at rest × 1.55", () => {
    expect(
      startingExpenditure({
        sex: Sex.MALE,
        age: 30,
        heightCm: 180,
        activityLevel: ActivityLevel.MODERATELY_ACTIVE,
        weightKg: 80,
      }),
    ).toBe(2759);
  });

  it('gives a woman her figure, to a whole kcal: 1,270.25 × 1.375', () => {
    expect(
      startingExpenditure({
        sex: Sex.FEMALE,
        age: 40,
        heightCm: 165,
        activityLevel: ActivityLevel.LIGHTLY_ACTIVE,
        weightKg: 60,
      }),
    ).toBe(1747);
  });

  it.each([
    [ActivityLevel.MOSTLY_SITTING, 2400],
    [ActivityLevel.LIGHTLY_ACTIVE, 2750],
    [ActivityLevel.MODERATELY_ACTIVE, 3100],
    [ActivityLevel.VERY_ACTIVE, 3450],
    [ActivityLevel.EXTREMELY_ACTIVE, 3800],
  ])('%s takes 2,000 kcal at rest to %d', (activityLevel, kcal) => {
    expect(startingExpenditure({ ...MAN, activityLevel })).toBe(kcal);
  });

  it('rounds a half up', () => {
    // The spec's example, very active: 1,780 × 1.725 = 3,070.5
    expect(
      startingExpenditure({
        sex: Sex.MALE,
        age: 30,
        heightCm: 180,
        activityLevel: ActivityLevel.VERY_ACTIVE,
        weightKg: 80,
      }),
    ).toBe(3071);
  });

  it('is 166 kcal at rest lower for a woman than for a man', () => {
    // 1,834 × 1.2 = 2,200.8
    expect(startingExpenditure({ ...MAN, sex: Sex.FEMALE })).toBe(2201);
  });

  it('counts a height to one decimal place', () => {
    // 2,003.125 × 1.2 = 2,403.75
    expect(startingExpenditure({ ...MAN, heightCm: 180.5 })).toBe(2404);
  });

  it('takes an age under 18, as a history can start that far back', () => {
    // (350 + 875 − 50 + 5) × 1.2 = 1,416
    expect(
      startingExpenditure({ ...MAN, age: 10, heightCm: 140, weightKg: 35 }),
    ).toBe(1416);
  });

  describe.each(['age', 'heightCm', 'weightKg'] as const)('%s', (name) => {
    // Text would otherwise be multiplied as if it were a number
    it.each([Number.NaN, Infinity, -Infinity, '30', null, undefined])(
      'is refused when it is %p',
      (value) => {
        const input = { ...MAN, [name]: value };
        expect(() => startingExpenditure(input)).toThrow(
          new RangeError(`The ${name} is not a finite number`),
        );
      },
    );
  });

  it.each([
    // (10 + 625 − 500 − 161) × 1.2 is below 0
    ['below 0', 1],
    // 36 + 625 − 500 − 161 = 0
    ['0', 3.6],
    // 0.1 × 1.2 = 0.12
    ['0 once rounded', 3.61],
    ['too large to be a number', Number.MAX_VALUE],
  ])('refuses a result that is %s', (_, weightKg) => {
    const input = { ...MAN, sex: Sex.FEMALE, age: 100, heightCm: 100 };
    expect(() => startingExpenditure({ ...input, weightKg })).toThrow(
      new RangeError('The formula gives no figure above 0 for this body data'),
    );
  });

  it('refuses a sex or an activity level it has no figure for', () => {
    for (const unknown of [{ sex: 'OTHER' }, { activityLevel: 'ASLEEP' }]) {
      const input = { ...MAN, ...unknown } as StartingInput;
      expect(() => startingExpenditure(input)).toThrow(RangeError);
    }
  });
});

describe('ageInYearOf', () => {
  it.each([
    ['2026-12-24', 30],
    // The same age all year, as only the year of birth is known
    ['2026-01-01', 30],
    ['2027-01-01', 31],
    ['2010-06-15', 14],
  ])('on %s is %d for someone born in 1996', (date, age) => {
    expect(ageInYearOf(date, 1996)).toBe(age);
  });
});
