import { messagesFor } from '../../test/validation-messages';
import { SaveGoalDto } from './goal.dto';

const LOSE = {
  kind: 'LOSE',
  targetWeightKg: 75,
  speedKgPerWeek: 0.5,
  macroStyle: 'HIGH_CARB',
};
const CUSTOM = {
  ...LOSE,
  macroStyle: 'CUSTOM',
  proteinGPerKg: 1.8,
  fatPercent: 30,
};
const WEIGHT = 'A target weight is between 20 and 400 kg';
const WEIGHT_DECIMALS =
  'A target weight is a number with at most one decimal place';
const SPEED = 'Speed is between 0.01 and 5 kg a week';
const SPEED_DECIMALS =
  'Speed is a number of kg a week with at most two decimal places';
const PROTEIN = 'Protein is between 0 and 10 g per kg';
const PROTEIN_DECIMALS =
  'Protein is a number of g per kg with at most one decimal place';
const FAT = 'Fat is between 0 and 100% of calories';
const FAT_WHOLE = 'Fat is a whole percentage of calories';

const check = (goal: object) => messagesFor(SaveGoalDto, goal);

describe('SaveGoalDto', () => {
  it.each([
    LOSE,
    { ...LOSE, kind: 'GAIN' },
    { kind: 'MAINTAIN', macroStyle: 'HIGH_FAT' },
    { ...LOSE, targetWeightKg: 20, speedKgPerWeek: 0.01 },
    { ...LOSE, targetWeightKg: 400, speedKgPerWeek: 5 },
    CUSTOM,
    { ...CUSTOM, proteinGPerKg: 0, fatPercent: 0 },
    { ...CUSTOM, proteinGPerKg: 10, fatPercent: 100 },
  ])('accepts %p', async (goal) => {
    expect(await check(goal)).toEqual([]);
  });

  it.each([
    [{ kind: 'BULK' }, 'A goal is to gain, lose or maintain weight'],
    [
      { macroStyle: 'KETO' },
      'Macro style is high carb, high protein, high fat or custom',
    ],
    [{ targetWeightKg: 19.9 }, WEIGHT],
    [{ targetWeightKg: 400.1 }, WEIGHT],
    [{ targetWeightKg: 75.25 }, WEIGHT_DECIMALS],
    [{ targetWeightKg: '75' }, WEIGHT_DECIMALS],
    [{ targetWeightKg: undefined }, WEIGHT_DECIMALS],
    [{ speedKgPerWeek: 0 }, SPEED],
    [{ speedKgPerWeek: -0.5 }, SPEED],
    [{ speedKgPerWeek: 5.01 }, SPEED],
    [{ speedKgPerWeek: 0.125 }, SPEED_DECIMALS],
    [{ speedKgPerWeek: null }, SPEED_DECIMALS],
  ])('refuses %p with one message', async (changes, message) => {
    expect(await check({ ...LOSE, ...changes })).toEqual([message]);
  });

  it.each([
    [{ proteinGPerKg: -0.1 }, PROTEIN],
    [{ proteinGPerKg: 10.1 }, PROTEIN],
    [{ proteinGPerKg: 1.85 }, PROTEIN_DECIMALS],
    [{ proteinGPerKg: undefined }, PROTEIN_DECIMALS],
    [{ fatPercent: -1 }, FAT],
    [{ fatPercent: 101 }, FAT],
    [{ fatPercent: 30.5 }, FAT_WHOLE],
    [{ fatPercent: null }, FAT_WHOLE],
  ])('refuses the custom style with %p', async (changes, message) => {
    expect(await check({ ...CUSTOM, ...changes })).toEqual([message]);
  });

  it('checks no figure that the goal has no use for', async () => {
    expect(
      await check({ ...LOSE, kind: 'MAINTAIN', speedKgPerWeek: 0 }),
    ).toEqual([]);
    expect(
      await check({ ...LOSE, proteinGPerKg: null, fatPercent: 900 }),
    ).toEqual([]);
  });
});
